import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { resolve, join, relative } from 'node:path'
import { existsSync, readFileSync, realpathSync, lstatSync, mkdirSync } from 'node:fs'
import { z } from 'zod'
import type { ReviewImage } from './design-review.ts'
import type { Store } from './store.ts'
import { execute, ops, type Operation } from './core.ts'
export function workspace(store: Store) {
  const root = resolve(process.env.FORMA_WORKSPACE || join(store.root, 'workspace'))
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const real = realpathSync(root)
  return function file(input: string) {
    const path = resolve(real, input),
      rel = relative(real, path)
    if (!rel || rel.startsWith('..') || rel.startsWith('/'))
      throw Error('Use a directory inside the Forma workspace')
    let cursor = real
    for (const item of rel.split('/')) {
      cursor = join(cursor, item)
      if (existsSync(cursor) && lstatSync(cursor).isSymbolicLink()) throw Error('Symlink in workspace path')
    }
    return path
  }
}
export async function mcp(store: Store) {
  const server = new McpServer({ name: 'forma', version: '2.5.0' })
  const access = workspace(store)
  for (const [op, [description, inputSchema]] of Object.entries(ops)) {
    const schema =
      op === 'design-review'
        ? {
            ...inputSchema,
            images: z
              .boolean()
              .optional()
              .describe(
                'Explicitly include up to three saved, unmasked PNG previews on this page (3 MiB total). Omit for text only.',
              ),
          }
        : inputSchema
    server.registerTool('forma_' + op, { description, inputSchema: schema }, async (args: any) => {
      try {
        if (op === 'design-review') {
          const { images, ...query } = args
          if (images === true) {
            const { designReview } = await import('./design-review.ts')
            const previews: ReviewImage[] = []
            const result = designReview(store, store.summary(query.id, query.revision), query, previews)
            return {
              content: [
                { type: 'text' as const, text: JSON.stringify(result) },
                ...previews.flatMap(({ key, bytes }, i) => [
                  { type: 'text' as const, text: 'Preview ' + (i + 1) + ' · ' + key },
                  { type: 'image' as const, mimeType: 'image/png', data: bytes.toString('base64') },
                ]),
              ],
            }
          }
          args = query
        }
        const data = await execute(store, op as Operation, args, access)
        const message = { type: 'text' as const, text: JSON.stringify(data ?? { ok: true }) }
        const image =
          op === 'snapshot'
            ? (data as { path: string }).path
            : op === 'inspect_selection'
              ? (data as { crop?: string }).crop
              : undefined
        if (image) {
          const bytes = readFileSync(image)
          return {
            content: [
              message,
              { type: 'image' as const, mimeType: 'image/png', data: bytes.toString('base64') },
            ],
          }
        }
        return { content: [message] }
      } catch (e) {
        return {
          isError: true,
          content: [{ type: 'text' as const, text: e instanceof Error ? e.message : 'Operation failed' }],
        }
      }
    })
  }
  await server.connect(new StdioServerTransport())
}
