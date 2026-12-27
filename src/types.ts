export type Platform = string
export type State = {
  id: string
  name: string
  goal: string
  next?: { action: string; to: string; when?: string; outcome?: string }[] // to = screenId/stateId
  steps?: { click?: string; fill?: string; value?: string; expect?: string; press?: string }[] // CSS selectors
}
export type Screen = {
  id: string
  name: string
  direction: string
  flow: string
  states: State[]
  entry?: string
  components?: string[]
  requiredStates?: string[]
  platforms?: string[]
}
export type Direction = {
  id: string
  name: string
  rationale: string
  accent: string
  start: string
  tokens: Record<string, string>
  width: number
  height: number
  recommended?: boolean
}
export type Insight = {
  id: string
  kind: 'observation' | 'assumption' | 'reference'
  insight: string
  source?: string
}
export type Requirement = {
  id: string
  statement: string
  acceptance: string
  targets: string[]
  sources?: string[]
}
export type DesignDecision = {
  id: string
  choice: string
  reason: string
  rejected?: string
  requirements?: string[]
  targets: string[]
}
export type ProductIntent = {
  mode: 'new' | 'redesign' | 'enhance'
  audience: string
  outcome: string
  thesis: string
  preserve?: string[]
  questions?: string[]
  platforms?: Record<string, string>
  references?: Insight[]
  requirements?: Requirement[]
  decisions?: DesignDecision[]
}
export type Project = {
  id: string
  name: string
  brief: string
  product?: ProductIntent
  platforms: string[]
  directions: Direction[]
  screens: Screen[]
  decisions?: string[]
  system?: Record<string, string>
  scenarios?: string[]
}
export type PreviewProps = {
  screen: string
  state: string
  direction: string
  tokens: Record<string, string>
  locale: string
  theme: string
  go: (screen: string, state?: string) => void
}
export type Files = Record<string, Buffer> // relative path incl project.json
export type Source = { project: Project; files: Files }
export type Target = {
  key: string
  fontScale?: number
  locale?: string
  theme?: string
  width?: number
  height?: number
}
export type Anchor = {
  key: string
  fontScale?: number
  element?: string
  x?: number
  y?: number
  locale?: string
  theme?: string
  width?: number
  height?: number
  excerpt?: string
  reference?: string
}
