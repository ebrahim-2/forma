import { families } from './icon-catalog.ts'
import { iconPackDocument } from './icon-packs.ts'
import { actions, studioAction } from './studio-api.ts'
import { mediaBodyLimit, mediaRequest } from './media-store.ts'
import { nextFocus } from './bridge-store.ts'
import { regular } from './store-history.ts'
import { inbox, queueBrief, focusRequest } from './desktop.ts'
import { createServer, type Server, type ServerResponse, type IncomingMessage } from 'node:http'
import { randomBytes, createHmac } from 'node:crypto'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { build } from 'esbuild'
import { anchorSchema, revision, slug, targetSchema } from './validate.ts'
import type { Source, Target } from './types.ts'
import type { Store } from './store.ts'
import { render } from './render.ts'
import { base, reportFor, reportDir, describe } from './core.ts'

function send(res: ServerResponse, code: number, mime: string, body: string | Buffer) {
  res.writeHead(code, {
    'Content-Type': mime,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  })
  res.end(body)
}
const json = (res: ServerResponse, value: any, status = 200) =>
  send(res, status, 'application/json', JSON.stringify(value))
async function body(req: IncomingMessage, limit = 20_000) {
  let text = ''
  req.setEncoding('utf-8')
  for await (const chunk of req) {
    text += chunk
    if (text.length > limit) throw Error('Message too long')
  }
  return JSON.parse(text)
}
async function listen(server: Server, port: number) {
  return new Promise<string>((ok, no) => {
    server.once('error', no)
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address()
      if (addr && typeof addr !== 'string') ok('http://127.0.0.1:' + addr.port)
    })
  })
}
const note = z.string().trim().min(1).max(6000)
async function bundle() {
  const result = await build({
    entryPoints: [join(base, 'ui/main.tsx'), join(base, 'src/media-video.ts')],
    entryNames: '[name]',
    format: 'esm',
    bundle: true,
    write: false,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    minify: true,
    loader: { '.woff2': 'dataurl' },
    outdir: 'dist',
    target: 'es2022',
  })
  return Object.fromEntries(result.outputFiles.map((f) => [f.path.split('/').pop()!, f.contents]))
}
export async function serve(store: Store, port = 4318) {
  const assets = await bundle()
  const systemProbe = readFileSync(new URL('./system-probe.js', import.meta.url), 'utf8')
  const closing = '</script></body></html>'
  const secret = randomBytes(32).toString('hex')
  const sign = (id: string, rev: string) =>
    createHmac('sha256', secret)
      .update(id + '/' + rev)
      .digest('hex')
  let origin = '',
    previewOrigin = ''
  const sources = new Map<string, Source>()
  const source = (id: string, rev: string) => {
    const key = id + '/' + rev
    if (!sources.has(key)) {
      sources.set(key, store.source(id, rev))
      if (sources.size > 4) sources.delete(sources.keys().next().value!)
    }
    return sources.get(key)!
  }
  const viewer = createServer(async (req, res) => {
    try {
      if (
        !previewOrigin ||
        req.headers.host !== previewOrigin.slice(7) ||
        req.method !== 'GET' ||
        req.headers['sec-fetch-dest'] !== 'iframe'
      )
        return json(res, { error: 'Use the review window.' }, 403)
      const url = new URL(req.url!, previewOrigin)
      const [, sig, id, rev, draft, direction] = url.pathname.split('/')
      if (!sig || sig !== sign(slug.parse(id), revision.parse(rev) + (draft === 'draft' ? '/draft' : '')))
        return json(res, { error: 'Unknown preview.' }, 403)
      const measure =
        url.searchParams.get('measure') === '1' && url.searchParams.getAll('measure').length === 1
      if (measure) url.searchParams.delete('measure')
      const target = targetSchema.parse(
        Object.fromEntries(
          [...url.searchParams].map(([k, v]) => [
            k,
            ['width', 'height', 'fontScale'].includes(k) ? Number(v) : v,
          ]),
        ),
      )
      let doc: string
      if (draft === 'draft') {
        const path = join(store.root, 'previews', id, rev, slug.parse(direction) + '.html')
        regular(path)
        doc = readFileSync(path, 'utf8')
      } else doc = await render(source(id, rev), target)
      if (measure) {
        if (!doc.endsWith(closing)) throw Error('Missing preview runtime')
        doc = doc.slice(0, -closing.length) + systemProbe + closing
      }
      res.setHeader(
        'Content-Security-Policy',
        'sandbox allow-scripts; frame-ancestors ' +
          origin +
          "; connect-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'",
      )
      send(res, 200, 'text/html; charset=utf-8', doc)
    } catch (e) {
      json(res, { error: 'The preview could not be rendered.' }, 400)
    }
  })
  previewOrigin = await listen(viewer, 0)
  const site = createServer(async (req, res) => {
    try {
      if (!origin || req.headers.host !== origin.slice(7)) return json(res, { error: 'Not local' }, 403)
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src data:; img-src 'self' blob: data:; connect-src 'self'; frame-src " +
          previewOrigin +
          "; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'none'",
      )
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      res.setHeader('X-Frame-Options', 'DENY')
      const url = new URL(req.url!, origin),
        get = req.method === 'GET',
        path = url.pathname
      if (get && path === '/')
        return send(
          res,
          200,
          'text/html; charset=utf-8',
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="forma" content="' +
            secret +
            '"><title>Forma · Design review</title><link rel="icon" href="/mark.svg"><link rel="stylesheet" href="/main.css"></head><body><div id="root"></div><script src="/main.js" defer></script></body></html>',
        )
      if (get && path === '/google-fonts.json')
        return json(res, (await import('./google-font-catalog.ts')).googleFonts)
      if (get && (path === '/type-sans.ttf' || path === '/type-kufi.ttf'))
        return send(res, 200, 'font/ttf', readFileSync(join(base, 'fonts', path.slice(6))))
      if (get && path.startsWith('/icons-')) {
        const family = families.find((name) => path === '/icons-' + name + '.json')
        if (family) return send(res, 200, 'application/json', iconPackDocument(family))
      }
      if (get && path === '/mark.svg')
        return send(res, 200, 'image/svg+xml', readFileSync(join(base, 'ui/mark.svg')))
      if (get && ['/main.css', '/main.js', '/media-video.js'].includes(path))
        return send(
          res,
          200,
          path.endsWith('js') ? 'application/javascript' : 'text/css',
          Buffer.from(assets[path.slice(1)]),
        )
      if (
        req.headers.authorization !== 'Bearer ' + secret ||
        (!get &&
          (req.headers.origin !== origin ||
            req.method !== 'POST' ||
            req.headers['content-type'] !== 'application/json'))
      )
        return json(res, { error: 'Refresh this local session.' }, 403)
      if (!get && path === '/api/media')
        return json(res, mediaRequest(store.root, await body(req, mediaBodyLimit)))
      if (get && path === '/api/focus') return json(res, focusRequest(store))
      if (!get && path === '/api/next-focus')
        return json(
          res,
          nextFocus(
            store,
            z
              .string()
              .uuid()
              .parse((await body(req)).window),
          ),
        )
      if (get && path === '/api/home') return json(res, store.home())
      if (get && path === '/api/projects') return json(res, store.list())
      if (get && path === '/api/briefs') return json(res, inbox(store))
      if (!get && path === '/api/intake') return json(res, queueBrief(store, await body(req)))
      const id = slug.parse(url.searchParams.get('id'))
      const rev = revision.optional().parse(url.searchParams.get('revision') || undefined)
      if (get && path === '/api/project') {
        const s = store.summary(id, rev)
        const report = reportFor(store, id, s.revision)
        const payload = JSON.stringify({
          ...s,
          preview: previewOrigin + '/' + sign(id, s.revision) + '/' + id + '/' + s.revision,
          report,
        })
        const etag = '"' + createHmac('sha256', secret).update(payload).digest('hex') + '"'
        if (req.headers['if-none-match'] === etag) {
          res.writeHead(304)
          return res.end()
        }
        res.setHeader('ETag', etag)
        return send(res, 200, 'application/json', payload)
      }
      if (get && path === '/api/png' && rev) {
        const file = z
          .string()
          .regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.png$/)
          .parse(url.searchParams.get('file'))
        return send(res, 200, 'image/png', readFileSync(join(reportDir(store, id, rev), file)))
      }
      if (get && path === '/api/evidence') {
        const hash = z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .parse(url.searchParams.get('hash'))
        return send(res, 200, 'image/png', store.asset(id, hash))
      }
      if (!get && rev) {
        const action = actions.find((a) => path === '/api/' + a)
        if (action) {
          const data = await studioAction(store, action, id, rev, await body(req, 2000000))
          if (action === 'draft') {
            const hash = (data as { checksum: string }).checksum.slice(0, 40)
            return json(res, {
              ...(data as object),
              preview: previewOrigin + '/' + sign(id, hash + '/draft') + '/' + id + '/' + hash + '/draft',
            })
          }
          return json(res, data)
        }
        if (path === '/api/layout') return json(res, store.layout(id, rev, await body(req, 4_000_000)))
        const a = await body(req)
        if (path === '/api/comment') {
          const anchor = anchorSchema.parse(a.anchor)
          // A reference is a saved render of this named state, never a path supplied by a preview.
          delete anchor.reference
          const report = reportFor(store, id, rev)
          const reference = report?.cases.find(
            ({ target: t }: { target: Target }) =>
              t.key === anchor.key &&
              t.width === anchor.width &&
              t.height === anchor.height &&
              t.theme === anchor.theme &&
              t.locale === anchor.locale &&
              (t.fontScale ?? 1) === (anchor.fontScale ?? 1),
          )?.screenshot
          if (reference) anchor.reference = reference
          describe(source(id, rev).project, anchor.key)
          return json(res, store.comment(id, rev, anchor, note.parse(a.body)))
        }
        if (path === '/api/approve') {
          const scope = z
            .string()
            .regex(/^(handoff|direction:[a-z0-9-]+)$/)
            .parse(a.scope)
          return json(
            res,
            store.approve(
              id,
              rev,
              scope,
              z
                .string()
                .max(6000)
                .parse(a.note ?? ''),
            ),
          )
        }
        if (path === '/api/reply')
          return json(
            res,
            store.reply(id, z.string().parse(a.id), rev, note.parse(a.body), a.resolve === true),
          )
      }
      json(res, { error: 'Not found' }, 404)
    } catch (e) {
      json(res, { error: e instanceof Error ? e.message : 'Invalid input' }, 400)
    }
  })
  try {
    origin = await listen(site, port)
  } catch (e) {
    viewer.close()
    throw e
  }
  return {
    origin,
    previewOrigin,
    close() {
      for (const s of [site, viewer]) {
        s.close()
        s.closeAllConnections()
      }
    },
  }
}
