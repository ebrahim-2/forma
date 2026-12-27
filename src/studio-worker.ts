// The desktop invokes only these fixed operations from the installed Forma skill.
// No shell, arbitrary CLI operations or paths are accepted from a WebView.
import { studioAction } from './studio-api.ts'
import { Store } from './store.ts'

try {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  const { action, id, revision, payload } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const store = new Store()
  const data = await studioAction(store, action, id, revision, payload)
  process.stdout.write(JSON.stringify({ data }))
} catch (error) {
  process.stdout.write(
    JSON.stringify({
      error: error instanceof Error ? error.message.slice(0, 1300) : 'Authoring request failed',
    }),
  )
}
