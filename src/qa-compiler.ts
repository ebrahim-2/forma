// Fixed compiler subprocess. Project files are virtual inputs. Never import project
// modules here, run package scripts, evaluate a config or resolve from a user's cwd.
import * as esbuild from 'esbuild'
import { posix as path } from 'node:path'
import { Buffer } from 'node:buffer'

type Request = { files: Record<string, string>; entries: string[] }
const loaders: Record<string, esbuild.Loader> = {
  '.ts': 'ts',
  '.tsx': 'tsx',
  '.js': 'jsx',
  '.jsx': 'jsx',
  '.mjs': 'js',
  '.json': 'json',
  '.css': 'css',
  '.png': 'dataurl',
  '.jpg': 'dataurl',
  '.jpeg': 'dataurl',
  '.svg': 'dataurl',
  '.webp': 'dataurl',
  '.avif': 'dataurl',
  '.woff2': 'dataurl',
  '.woff': 'dataurl',
  '.ttf': 'dataurl',
  '.riv': 'dataurl',
  '.gif': 'dataurl',
  '.otf': 'dataurl',
}
const vendors = new Set(['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', 'lucide-react'])

async function compile({ files, entries }: Request) {
  const root = process.cwd()
  const virtual: esbuild.Plugin = {
    name: 'forma-inputs',
    setup(build) {
      build.onResolve({ filter: /^__forma_entry_\d+$/ }, (args) => {
        if (args.kind === 'entry-point') return { path: args.path.slice(14), namespace: 'bridge' }
      })
      build.onLoad({ filter: /.*/, namespace: 'bridge' }, (args) => ({
        contents: `
          import React from 'react'
          import { createRoot } from 'react-dom/client'
          import { flushSync } from 'react-dom'
          import App from 'design'
          let root
          export function draw(props) {
            root ||= createRoot(document.getElementById('forma-root'), {
              onUncaughtError: error => window.reportError(error)
            })
            flushSync(() => root.render(React.createElement(App, props)))
          }
          export function unmount() { root?.unmount() }
        `,
        loader: 'js',
      }))
      for (const namespace of ['bridge', 'design']) {
        build.onResolve({ filter: /.*/, namespace }, async (args) => {
          if (vendors.has(args.path)) {
            // Only exact names can reach the host's own dependency resolver.
            return build.resolve(args.path, { kind: args.kind, resolveDir: root })
          }
          if (args.namespace === 'bridge' && args.path === 'design') {
            return { path: entries[Number(args.importer)], namespace: 'design' }
          }
          if (args.kind === 'url-token' && /^(?:#|data:(?:image|font)\/)/.test(args.path))
            return { path: args.path, external: true }
          const relative = args.path
          const asset = args.kind === 'url-token' || args.kind === 'import-rule'
          if ((!asset && !/^\.{1,2}\//.test(relative)) || /^\/|[:\\\0]/.test(relative))
            throw new Error('Only project files and approved packages may be imported: ' + relative)
          const name = path.join(path.dirname(args.importer), relative)
          if (name === '..' || name.startsWith('../'))
            throw new Error('Import leaves the project: ' + relative)
          for (const suffix of [
            '',
            '.tsx',
            '.ts',
            '.jsx',
            '.js',
            '.json',
            '/index.tsx',
            '/index.ts',
            '/index.jsx',
            '/index.js',
          ]) {
            if (Object.hasOwn(files, name + suffix)) return { path: name + suffix, namespace: 'design' }
          }
          throw new Error('Unknown project import: ' + relative)
        })
      }
      build.onLoad({ filter: /.*/, namespace: 'design' }, (args) => {
        const loader = loaders[path.extname(args.path).toLowerCase()]
        if (!loader || !Object.hasOwn(files, args.path))
          throw new Error('Unsupported or missing project file: ' + args.path)
        return { contents: Buffer.from(files[args.path], 'base64'), loader }
      })
    },
  }
  const result = await esbuild.build({
    entryPoints: entries.map((_, i) => ({ in: '__forma_entry_' + i, out: 'design-' + i })),
    plugins: [virtual],
    bundle: true,
    write: false,
    metafile: true,
    outdir: 'dist',
    target: 'es2022',
    format: 'iife',
    globalName: '__FormaDesign',
    platform: 'browser',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    tsconfigRaw: {},
    treeShaking: true,
    minify: true,
    legalComments: 'none',
    logLevel: 'silent',
    supported: { 'inline-script': true, 'inline-style': true },
  })
  const outputs = new Map(result.outputFiles.map((f) => [path.basename(f.path), f.text]))
  const compiled = entries.map((entry, i) => {
    const deps = new Set<string>()
    const seen = new Set<string>()
    function visit(file: string) {
      if (seen.has(file)) return
      seen.add(file)
      if (file.startsWith('design:')) deps.add(file.slice(7))
      for (const item of result.metafile.inputs[file]?.imports ?? []) if (!item.external) visit(item.path)
    }
    visit('bridge:' + i)
    if (!deps.has(entry)) throw new Error('Incomplete build trace for ' + entry)
    const js = outputs.get('design-' + i + '.js')
    if (!js) throw new Error('Missing output: ' + entry)
    return { entry, js, css: outputs.get('design-' + i + '.css') ?? '', deps: [...deps].sort() }
  })
  return compiled
}

try {
  const input: Buffer[] = []
  for await (const chunk of process.stdin) input.push(chunk)
  const result = await compile(JSON.parse(Buffer.concat(input).toString('utf8')))
  process.stdout.write(JSON.stringify(result))
} catch (error) {
  process.stderr.write((error instanceof Error ? error.message : String(error)).slice(0, 3000))
  process.exitCode = 1
}
