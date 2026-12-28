import { readFileSync } from 'node:fs'
import { samples, createSample, reviewSample } from './samples.ts'
import { Store } from './store.ts'
import { dataRoot, execute, ops, type Operation } from './core.ts'
import { serve } from './server.ts'
import { mcp } from './mcp.ts'
const [cmd, ...args] = process.argv.slice(2)
async function main() {
  if (!cmd || ['--help', 'help'].includes(cmd)) {
    console.log('forma <action> [project or composition] [--option value]  ·  JSON objects/arrays accept @file\n')
    console.log(
      'serve [--port 4318] [--empty]   Local review site\nmcp   Start the stdio interface\nseed   Load missing sample projects',
    )
    for (const [key, [desc, params]] of Object.entries(ops))
      console.log(
        key +
          ('id' in params ? (key.startsWith('media-') ? ' COMPOSITION ' : ' PROJECT ') : ' ') +
          Object.keys(params)
            .filter((k) => k !== 'id')
            .map((k) => '--' + k)
            .join(' ') +
          '\n  ' +
          desc,
      )
    return
  }
  const store = new Store(dataRoot)
  const input: Record<string, any> = Object.create(null)
  if (args.length && !args[0].startsWith('--')) input.id = args.shift()
  while (args.length) {
    const arg = args.shift()!
    if (!arg.startsWith('--')) throw Error('Expected a --flag, got ' + arg)
    const k = arg.slice(2)
    if (['empty', 'force', 'resolve', 'reopen'].includes(k)) {
      input[k] = true
      continue
    }
    const val = args.shift()
    if (val === undefined) throw Error('Missing ' + arg + ' value')
    if (
      [
        'changes',
        'rows',
        'files',
        'targets',
        'edits',
        'spec',
        'responses',
        'document',
        'scene',
        'report',
        'sources',
        'pages',
      ].includes(k)
    )
      input[k] = JSON.parse(val[0] === '@' ? readFileSync(val.slice(1), 'utf8') : val)
    else if (
      [
        'offset',
        'limit',
        'targetOffset',
        'targetLimit',
        'index',
        'port',
        'steps',
        'width',
        'height',
        'fontScale',
        'seconds',
      ].includes(k) || (cmd.startsWith('media-') && ['base', 'version'].includes(k))
    )
      input[k] = Number(val)
    else input[k] = val
  }
  if (cmd === 'mcp') return mcp(store)
  if (cmd === 'seed' || cmd === 'serve') {
    const added: string[] = []
    if (cmd === 'seed' || (!input.empty && !store.list().length)) {
      for (const id of samples)
        if (!store.list().some((p) => p.id === id)) {
          added.push(id)
          await createSample(store, id)
        }
    }
    if (cmd === 'seed' && added.includes('service')) {
      await reviewSample(store, store.summary('service').revision)
    }
    if (cmd === 'serve') {
      const { origin } = await serve(store, input.port ?? 4318)
      console.log('Forma is ready at ' + origin)
      for (const id of added) {
        try {
          if (id === 'service') await reviewSample(store, store.summary(id).revision)
          else await execute(store, 'check', { id })
        } catch (e) {
          console.warn(
            'Could not build sample thumbnails for ' + id + '. Run check again after installing Chrome.',
            String(e).slice(0, 300),
          )
        }
      }
      return
    }
    return store.list()
  }
  return execute(store, cmd as Operation, input)
}
main()
  .then((value) => {
    if (value !== undefined) console.log(JSON.stringify(value, null, 2))
  })
  .catch((e) => {
    console.error(JSON.stringify({ error: e.message }))
    process.exitCode = 1
  })
