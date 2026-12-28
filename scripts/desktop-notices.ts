// Rebuild the bundled dependency index after a lockfile or sample asset change.
import { families } from '../src/icon-catalog.ts'
import { iconCredit } from '../src/icon-packs.ts'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'

const root = join(import.meta.dirname, '..')
const text = (file: string) => readFileSync(file, 'utf8').trim()
const inventory: string[] = []
const licenses = new Map<string, Set<string>>()
function collect(name: string, path: string, pattern = /^(license|copying|notice|copyright|ofl|unlicense)/i) {
  for (const file of readdirSync(path, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    if (!file.isFile() || !pattern.test(file.name)) continue
    const content = text(join(path, file.name))
    const projects = licenses.get(content) ?? new Set<string>()
    projects.add(name)
    licenses.set(content, projects)
  }
}
const meta = JSON.parse(
  execFileSync(
    'cargo',
    ['metadata', '--locked', '--format-version', '1', '--filter-platform', 'aarch64-apple-darwin'],
    { encoding: 'utf8', cwd: join(root, 'src-tauri'), maxBuffer: 32 * 1024 * 1024 },
  ),
)
for (const pkg of meta.packages) {
  if (!pkg.source) continue
  const id = pkg.name + ' ' + pkg.version
  inventory.push([id, pkg.license, 'https://crates.io/crates/' + pkg.name + '/' + pkg.version].join('    '))
  collect(id, dirname(pkg.manifest_path))
}
for (const pkg of [
  '@tauri-apps/api',
  '@rive-app/canvas-advanced',
  'opentype.js',
  'string.prototype.codepointat',
  'tiny-inflate',
  '@fontsource-variable/geist',
  '@fontsource-variable/manrope',
  '@fontsource-variable/outfit',
  'lucide-react',
  'mediabunny',
  'react',
  'react-dom',
  'scheduler',
]) {
  const dir = join(root, 'node_modules', pkg)
  const { version, license } = JSON.parse(text(join(dir, 'package.json')))
  inventory.push(
    [pkg + ' ' + version, license, 'https://www.npmjs.com/package/' + pkg + '/v/' + version].join('    '),
  )
  collect(pkg, dir)
}
for (const family of families) {
  const { source, license, notice } = iconCredit(family)
  inventory.push(source + '    ' + license)
  const projects = licenses.get(notice) ?? new Set<string>()
  projects.add(source)
  licenses.set(notice, projects)
}
for (const [face, name] of [
  ['sans', 'Noto Sans Arabic'],
  ['kufi', 'Noto Kufi Arabic'],
]) {
  const license = text(join(root, 'fonts', face + '-OFL.txt'))
  inventory.push(
    name +
      '    OFL-1.1    https://github.com/google/fonts/tree/main/ofl/' +
      name.toLowerCase().replaceAll(' ', ''),
  )
  const list = licenses.get(license) ?? new Set<string>()
  list.add(name)
  licenses.set(license, list)
}
for (const pkg of ['wayfare', 'roster', 'service', 'field-notes', 'motion', 'relay', 'meridian'])
  collect(pkg, join(root, 'examples', pkg), /CREDITS.md$|-OFL.txt$/)
const texts = Array.from(licenses, ([body, names]) => [Array.from(names).join(', '), body].join('\n\n'))
const result = [
  'Forma for macOS · Third-party materials',
  'Includes the macOS build dependency graph. Refer to the source packages linked below for full terms and source files.',
  inventory.sort().join('\n'),
  ...texts,
].join('\n\n------------------------------------\n\n')
writeFileSync(
  join(root, 'src-tauri', 'Third-Party.txt'),
  result
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n') + '\n',
)
