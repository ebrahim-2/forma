import { createHash } from 'node:crypto'
import {
  closeSync,
  openSync,
  readSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs'
import { join, relative, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import {
  assert,
  bundleHistory,
  digest,
  prepare,
  publishDirectory,
  readHistory,
  regular,
  sha,
  slug,
  unbundleHistory,
  writeFiles,
} from './store-history.ts'
import { asset, row, summary } from './store-records.ts'
import { workspacePages } from './review-pages.ts'

// A study with attached images can exceed the maximum size of a Node buffer.
function fileDigest(path: string) {
  const hash = createHash('sha256')
  const fd = openSync(path, 'r')
  try {
    const chunk = Buffer.allocUnsafe(1024 * 1024)
    let length
    while ((length = readSync(fd, chunk)) > 0) hash.update(chunk.subarray(0, length))
    return hash.digest('hex')
  } finally {
    closeSync(fd)
  }
}

function output(root: string, to: string) {
  assert(to && !existsSync(to), 'Destination already exists')
  const [part] = relative(root, to).split(sep)
  assert(
    !['projects', 'reports', 'cache'].includes(part),
    'Choose a destination outside the project database'
  )
}
function json(path: string, value: unknown) {
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
}
const reportName = /^(?:report\.json|run-[a-f0-9-]{36}\.json|[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.png)$/
function copyReport(root: string, id: string, revision: string, target: string) {
  const source = join(root, 'reports', slug(id), sha(revision))
  if (!existsSync(source)) return {}
  regular(join(root, 'reports'), true)
  regular(join(root, 'reports', id), true)
  regular(source, true)
  mkdirSync(target, { recursive: true, mode: 0o700 })
  const files: Record<string, string> = {}
  // Read the manifest first so pictures referenced by this version of it
  // already exist when we enumerate this immutable set of image files.
  if (existsSync(join(source, 'report.json'))) {
    regular(join(source, 'report.json'))
    const bytes = readFileSync(join(source, 'report.json'))
    writeFileSync(join(target, 'report.json'), bytes, { flag: 'wx' })
    files['report.json'] = digest(bytes)
  }
  for (const name of readdirSync(source).sort()) {
    if (!reportName.test(name) || name === 'report.json') continue
    regular(join(source, name))
    const bytes = readFileSync(join(source, name))
    writeFileSync(join(target, name), bytes, { flag: 'wx' })
    files[name] = digest(bytes)
  }
  return files
}
export function handoff(
  db: DatabaseSync,
  history: string,
  root: string,
  id: string,
  revision: string,
  path: string
) {
  const result = summary(db, revision)
  assert(result.handoffApproved && result.selected, 'Handoff requires human approval of this revision')
  if (result.managed)
    assert(!result.comments.some((c) => !c.resolved), 'Resolve outstanding feedback before exporting')
  output(root, path)
  return publishDirectory(path, (folder) => {
    const source = readHistory(history, revision)
    const checksum = row(db, revision).checksum
    assert(checksum === prepare(source, id), 'Source checksum mismatch')
    writeFiles(join(folder, 'source'), source.files)
    const { selected, project, coverage, comments, approvals } = result
    const direction = project.directions.find((item) => item.id === selected)!
    const screens = project.screens.filter((item) => item.direction === selected)
    const selectedScreens = new Set(screens.map((screen) => screen.id))
    const selectedKey = (key: string) => selectedScreens.has(key.split('/')[0])
    const used = new Set(screens.flatMap((screen) => screen.components ?? []))
    const guides = project.library && {
      pin: project.library.pin?.target === selected ? project.library.pin : undefined,
      bindings: Object.fromEntries(
        Object.entries(project.library.bindings ?? {}).filter(([id]) => used.has(id))
      ),
      components: Object.fromEntries(
        Object.entries(project.library.components ?? {})
          .filter(([id]) => used.has(id))
          .map(([id, guide]) => [
            id,
            {
              ...guide,
              variants: guide.variants?.filter((v) => selectedKey(v.key)),
            },
          ])
      ),
      tokens: Object.fromEntries(
        Object.entries(project.library.tokens ?? {}).filter(([name]) => Object.hasOwn(direction.tokens, name))
      ),
      patterns: project.library.patterns
        ?.map((pattern) => ({ ...pattern, keys: pattern.keys.filter(selectedKey) }))
        .filter((pattern) => pattern.keys.length),
    }
    const pages = workspacePages(project, result.layout)
      .map((page) => ({ ...page, frames: page.frames.filter((frame) => selectedKey(frame.key)) }))
      .filter((page) => page.frames.length > 0)
    const evidence = result.evidence.filter((item) => selectedKey(item.key))
    const assets: Record<string, string> = {}
    for (const item of evidence) {
      if (!item.artifact.startsWith('sha256:') || assets[item.artifact]) continue
      const bytes = asset(db, item.artifact)
      const file = 'evidence/' + digest(bytes)
      writeFiles(folder, { [file]: bytes })
      assets[item.artifact] = file
    }
    const references = copyReport(root, id, revision, join(folder, 'references'))
    json(join(folder, 'handoff.json'), {
      version: 1,
      id,
      revision,
      checksum,
      selected,
      approved: approvals[0],
      direction,
      brief: project.brief,
      product: project.product,
      work: result.work,
      system: project.system,
      library: guides,
      verification: project.verification,
      scenarios: project.scenarios,
      decisions: project.decisions,
      platforms: project.platforms,
      screens,
      pages,
      coverage: coverage.filter((item) => selectedKey(item.key)),
      comments: comments.filter((item) => selectedKey(item.anchor.key)),
      evidence,
      assets,
      references,
    })
    writeFileSync(
      join(folder, 'README.md'),
      [
        '# ' + project.name,
        '',
        'Implement only the **' +
          selected +
          '** direction in handoff.json. The approved design revision is `' +
          revision +
          '`.',
        '',
        'For trusted developers only. Use the client review export for external reviews.',
        'The source folder is an exact copy of the design project, including alternate directions and shared modules. Alternatives are for context only.',
        'Canvas pages include only the selected direction. Review pages and frame positions describe reviewer organization at export time.',
        'The handoff lists screen states, actions, expected outcomes, sample scenarios, tokens and the evidence available for each target.',
        'Preview images are simulations. App checks are tracked separately. Review failures and stale results before treating a state as complete.',
        '',
        Object.keys(references).length
          ? 'The references folder contains saved previews and reports from this revision.'
          : 'No rendered references were saved for this revision.',
        '',
      ].join('\n')
    )
    return {
      id,
      revision,
      path,
      selected,
      screens: screens.length,
      references: Object.keys(references).length,
    }
  })
}
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const backupSchema = z.strictObject({
  version: z.literal(1),
  id: z.string(),
  revision: z.string(),
  records: hash,
  history: hash,
  reports: z.record(z.string().regex(/^[0-9a-f]{40}$/), z.record(z.string().regex(reportName), hash)),
})

export function backup(root: string, id: string, path: string) {
  output(root, path)
  const folder = join(root, 'projects', id)
  regular(folder, true)
  regular(join(folder, 'records.sqlite'))
  return publishDirectory(path, (stage) => {
    const records = join(stage, 'records.sqlite')
    const history = join(stage, 'history.bundle')
    const db = new DatabaseSync(join(folder, 'records.sqlite'), { timeout: 10000 })
    try {
      db.exec('PRAGMA trusted_schema=OFF')
      db.prepare('VACUUM INTO ?').run(records)
    } finally {
      db.close()
    }
    const snapshot = new DatabaseSync(records, { readOnly: true })
    try {
      snapshot.exec('PRAGMA trusted_schema=OFF')
      const { project, revision } = row(snapshot)
      assert(project.id === id, 'Project ID mismatch')
      bundleHistory(join(folder, 'history.git'), revision, history)
      const reports: Record<string, Record<string, string>> = {}
      for (const item of snapshot.prepare('SELECT revision FROM revisions').all()) {
        const rev = sha(String(item.revision))
        const files = copyReport(root, id, rev, join(stage, 'reports', rev))
        if (Object.keys(files).length) reports[rev] = files
      }
      json(join(stage, 'backup.json'), {
        version: 1,
        id,
        revision,
        reports,
        records: fileDigest(records),
        history: fileDigest(history),
      })
      return { id, revision, path }
    } finally {
      snapshot.close()
    }
  })
}

function checkedCopy(source: string, target: string, checksum: string) {
  regular(source)
  copyFileSync(source, target)
  assert(fileDigest(target) === checksum, 'Backup checksum mismatch')
}

export function recover(root: string, path: string) {
  regular(path, true)
  regular(join(path, 'backup.json'))
  assert(lstatSync(join(path, 'backup.json')).size < 32 * 1024 * 1024, 'Oversize backup manifest')
  const manifest = backupSchema.parse(JSON.parse(readFileSync(join(path, 'backup.json'), 'utf8')))
  const id = slug(manifest.id)
  const revision = sha(manifest.revision)
  const output = join(root, 'projects', id)
  const reports = join(root, 'reports', id)
  assert(!existsSync(output) && !existsSync(reports), 'Project already exists. Recover into an empty slot.')
  return publishDirectory(output, (stage) => {
    const records = join(stage, 'records.sqlite')
    const bundle = join(path, 'history.bundle')
    const history = join(stage, 'history.git')
    checkedCopy(join(path, 'records.sqlite'), records, manifest.records)
    regular(bundle)
    assert(fileDigest(bundle) === manifest.history, 'Backup checksum mismatch')
    unbundleHistory(history, revision, bundle)
    const db = new DatabaseSync(records, { readOnly: true })
    try {
      db.exec('PRAGMA trusted_schema=OFF')
      assert(
        db.prepare('PRAGMA user_version').get()?.user_version === 1 &&
          db.prepare('PRAGMA integrity_check').get()?.integrity_check === 'ok' &&
          !db.prepare('PRAGMA foreign_key_check').get(),
        'Invalid backup database'
      )
      const latest = row(db)
      assert(latest.project.id === id && latest.revision === revision, 'Project ID or revision mismatch')
      for (const item of db.prepare('SELECT revision FROM revisions ORDER BY seq').all()) {
        const saved = row(db, String(item.revision))
        const source = readHistory(history, saved.revision)
        assert(
          prepare(source, id) === saved.checksum &&
            JSON.stringify(source.project) === JSON.stringify(saved.project),
          'Source checksum mismatch'
        )
      }
      for (const item of db.prepare('SELECT hash FROM assets').all()) asset(db, String(item.hash))
      if (Object.keys(manifest.reports).length) {
        regular(join(path, 'reports'), true)
        publishDirectory(reports, (directory) => {
          for (const [rev, files] of Object.entries(manifest.reports)) {
            row(db, rev)
            regular(join(path, 'reports', rev), true)
            mkdirSync(join(directory, rev), { mode: 0o700 })
            for (const [name, hash] of Object.entries(files))
              checkedCopy(join(path, 'reports', rev, name), join(directory, rev, name), hash)
          }
        })
      }
      return { id, revision, name: latest.project.name }
    } finally {
      db.close()
    }
  })
}
