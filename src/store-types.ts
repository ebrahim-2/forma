import type { WorkEntry } from './work-journal.ts'
import type { Anchor, Project } from './types.ts'

export type Revision = {
  revision: string
  parent: string | null
  message: string
  at: string
  changed: string[]
}
export type Reply = { id: string; revision: string; body: string; at: string; resolved: boolean }
export type Comment = {
  id: string
  revision: string
  anchor: Anchor
  body: string
  at: string
  resolved: boolean
  replies: Reply[]
  stale: boolean
}
export type Approval = {
  id: string
  revision: string
  scope: string
  note: string
  at: string
  reviewer: string
}
export type Review = { workId?: string; id: string; revision: string; note: string; at: string }
export type EvidenceKind = 'link' | 'behavior' | 'visual' | 'release'
export type Result = 'linked' | 'passed' | 'failed' | 'missing' | 'stale' | 'excluded'
export type EvidenceInput = {
  key: string
  platform: string
  kind: EvidenceKind
  status: Result
  build: string
  artifact: string
  environment?: string
  note?: string
  at?: string
}
export type Evidence = EvidenceInput & { id: string; revision: string; at: string; stale: boolean }
export type Coverage = {
  key: string
  platform: string
  status: Result | 'unknown'
  required?: Exclude<EvidenceKind, 'link'>[]
  link?: Evidence
  behavior?: Evidence
  visual?: Evidence
  release?: Evidence
}
export type Summary = {
  layout?: import('./review-pages.ts').ReviewLayout
  revision: string
  latest: string
  project: Project
  history: Revision[]
  comments: Comment[]
  approvals: Approval[]
  reviews: Review[]
  managed?: boolean
  work: WorkEntry[]
  evidence: Evidence[]
  coverage: Coverage[]
  selected: string | null
  handoffApproved: boolean
}
