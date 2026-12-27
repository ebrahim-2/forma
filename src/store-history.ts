import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import * as path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { Files, Project, Source } from './types.ts'
import { validate } from './validate.ts'

export const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')
export function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}
export function slug(value: string) {
  assert(typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value), 'Invalid project ID')
  return value
}
export function sha(value: string) {
  assert(typeof value === 'string' && /^[a-f0-9]{40}$/.test(value), 'Invalid revision')
  return value
}
export function checkPath(name: string) {
  assert(
    name.length > 0 &&
      name.length < 1024 &&
      !/[\\:\x00-\x1f\x7f]/.test(name) &&
      name
        .split('/')
        .every(
          (segment) =>
            segment &&
            !segment.startsWith('.') &&
            !/[. ]$/.test(segment) &&
            segment.trim() === segment &&
            !['node_modules', '__proto__', 'prototype', 'constructor'].includes(segment.toLowerCase()),
        ),
    'Invalid file path',
  )
}
export function regular(name: string, folder = false) {
  const stat = lstatSync(name)
  assert(
    folder ? stat.isDirectory() : stat.isFile() && stat.nlink === 1,
    'Expected regular local file or directory',
  )
}
export function prepare(source: Source, id: string) {
  assert(source.project.id === id, 'Project ID mismatch')
  const names = Object.keys(source.files).sort()
  const unique = new Set<string>()
  const hash = createHash('sha256')
  for (const name of names) {
    checkPath(name)
    const lower = name.normalize('NFC').toLowerCase()
    assert(!unique.has(lower), 'Duplicate filename')
    unique.add(lower)
    const bytes = source.files[name]
    assert(Buffer.isBuffer(bytes), 'Expected source bytes')
    hash.update(name).update('\0').update(digest(bytes))
  }
  for (const name of unique) {
    // Git trees cannot represent a blob that is also a parent directory.
    let parent = path.posix.dirname(name)
    while (parent !== '.') {
      assert(!unique.has(parent), 'File and directory share the same path')
      parent = path.posix.dirname(parent)
    }
  }
  const raw = source.files['project.json']
  assert(
    raw && isDeepStrictEqual(source.project, JSON.parse(raw.toString('utf8'))),
    'Project metadata and project.json do not match',
  )
  validate(source)
  return hash.digest('hex')
}

// Build in a sibling directory so a partial project or export is never readable.
export function publishDirectory<T>(target: string, build: (stage: string) => T): T {
  assert(!existsSync(target), 'Destination already exists')
  const parent = path.dirname(target)
  mkdirSync(parent, { recursive: true, mode: 0o700 })
  const stage = mkdtempSync(path.join(parent, '.forma-tmp-'))
  try {
    const result = build(stage)
    assert(!existsSync(target), 'Destination already exists')
    renameSync(stage, target)
    return result
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}

export function writeFiles(folder: string, files: Files) {
  for (const [name, data] of Object.entries(files)) {
    checkPath(name)
    const file = path.join(folder, name)
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
    writeFileSync(file, data, { mode: 0o600, flag: 'wx' })
  }
}

// Bare repository, no checkout or user/global config. A design's source is data
// only. The git process gets no provider keys, credentials, filters or hooks.
function git(folder: string, args: string[], input?: Buffer | string): Buffer {
  regular(folder, true)
  const run = spawnSync(
    'git',
    [
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'gc.auto=0',
      '-c',
      'protocol.allow=never',
      '-c',
      'protocol.file.allow=always',
      ...args,
    ],
    {
      cwd: folder,
      input,
      timeout: 60_000,
      maxBuffer: 256 * 1024 * 1024,
      env: {
        PATH: process.env.PATH,
        LC_ALL: 'C',
        GIT_TERMINAL_PROMPT: '0',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_NO_REPLACE_OBJECTS: '1',
        GIT_OPTIONAL_LOCKS: '0',
      },
    },
  )
  assert(
    !run.error && run.status === 0,
    'Local Git ' + args[0] + ' failed. Check the repository, Git installation and disk space.',
  )
  return run.stdout
}
export function initHistory(folder: string) {
  mkdirSync(folder, { mode: 0o700 })
  git(folder, ['init', '-q', '--bare', '--template=', '--initial-branch=main', '--object-format=sha1'])
}
export function commit(folder: string, source: Source, parent: string | null, message: string, at: string) {
  // An interrupted commit may leave unreachable objects. The next write always
  // starts from SQLite's committed parent, never from Git's moving branch.
  const data = Buffer.from(message + '\n')
  const chunks: Buffer[] = []
  const line = (s: string) => chunks.push(Buffer.from(s + '\n'))
  line('commit refs/heads/main')
  line('mark :1')
  line('committer Forma <studio@localhost> ' + Math.floor(Date.parse(at) / 1000) + ' +0000')
  line('data ' + data.length)
  chunks.push(data)
  if (parent) line('from ' + sha(parent))
  line('deleteall')
  for (const name of Object.keys(source.files).sort()) {
    const bytes = source.files[name]
    checkPath(name)
    line('M 100644 inline ' + JSON.stringify(name))
    line('data ' + bytes.length)
    chunks.push(bytes)
    line('')
  }
  line('')
  line('get-mark :1')
  line('done')
  return sha(
    git(folder, ['fast-import', '--quiet', '--force', '--done'], Buffer.concat(chunks)).toString().trim(),
  )
}
export function readHistory(folder: string, revision: string): Source {
  const entries = git(folder, ['ls-tree', '-rz', sha(revision)])
    .toString('utf8')
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const [info, name] = line.split('\t')
      const [mode, type, id] = info.split(' ')
      assert(mode === '100644' && type === 'blob' && name, 'Unsupported Git entry')
      checkPath(name)
      return { name, id: sha(id) }
    })
  const batch = git(folder, ['cat-file', '--batch'], entries.map((e) => e.id + '\n').join(''))
  const files: Files = {}
  let cursor = 0
  for (const { name, id } of entries) {
    const end = batch.indexOf(10, cursor)
    const [hash, type, size] = batch.toString('ascii', cursor, end).split(' ')
    assert(end >= cursor && hash === id && type === 'blob' && /^\d+$/.test(size), 'Invalid Git object')
    cursor = end + 1
    files[name] = batch.subarray(cursor, cursor + Number(size))
    cursor += Number(size) + 1
    assert(cursor <= batch.length && batch[cursor - 1] === 10, 'Truncated Git object')
  }
  const project: Project = JSON.parse(files['project.json'].toString('utf8'))
  return { project, files }
}

export function bundleHistory(folder: string, revision: string, target: string) {
  // Pin exactly the backed-up database's tip, even if the project advanced.
  const ref = 'refs/forma/backups/' + sha(revision)
  git(folder, ['update-ref', ref, revision])
  git(folder, ['bundle', 'create', target, ref])
}
export function unbundleHistory(folder: string, revision: string, src: string) {
  initHistory(folder)
  git(folder, ['bundle', 'unbundle', src])
  git(folder, ['update-ref', 'refs/heads/main', sha(revision)])
  git(folder, ['fsck', '--full', '--no-dangling'])
}
