import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { assert, regular, sha } from './store-history.ts'

export type HomeCover = { file: string; width: number; height: number }
export type HomeProject = {
  id: string
  name: string
  revision: string
  updated: string
  screens: number
  platforms: string[]
  briefOnly: boolean
  example: boolean
  covers: HomeCover[]
}

const summary = readFileSync(new URL('./home.sql', import.meta.url), 'utf8')
const candidates = readFileSync(new URL('./home-covers.sql', import.meta.url), 'utf8')

export function homeProject(db: DatabaseSync, root: string, id: string, covers = true): HomeProject {
  const row = db.prepare(summary).get()
  assert(row, 'Missing project')
  const project = JSON.parse(String(row.card)) as HomeProject
  assert(project.id === id, 'Project ID mismatch')
  const directory = join(root, 'reports', id, sha(project.revision))
  project.covers = []
  if (!covers || project.briefOnly) return project
  const states = new Set<string>()
  const query = db.prepare(candidates)
  try {
    regular(join(root, 'reports', id), true)
    regular(directory, true)
    const path = join(directory, 'report.json')
    regular(path)
    const report = readFileSync(path, 'utf8')
    for (const item of query.iterate(report, project.revision, String(row.starts))) {
      const file = String(item.file)
      const state = String(item.state)
      if (states.has(state) || project.covers.some((c) => c.file === file)) continue
      try {
        regular(join(directory, file))
      } catch {
        continue
      }
      states.add(state)
      project.covers.push({ file, width: Number(item.width), height: Number(item.height) })
      if (project.covers.length === 3) break
    }
  } catch {
    // Missing, malformed or partially restored previews should never hide a project.
  }
  return project
}
