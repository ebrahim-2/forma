export type Platform = string
export type State = {
  refinements?: import('./refinement.ts').Refinement[]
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
  baseline?: string
  focus?: string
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
// An authored page references existing screen states and never duplicates their UI.
export type DesignFrame = { key: string; name?: string; x?: number; y?: number }
export type DesignPage = { id: string; name: string; description?: string; frames: DesignFrame[] }
export type LibraryVariant = { name: string; description: string; key: string; anchor?: string }
export type LibraryComponent = {
  summary: string
  usage?: string
  avoid?: string
  accessibility?: string
  anatomy?: string[]
  variants?: LibraryVariant[]
  code?: string
}
export type LibraryToken = { description: string; group?: string; alias?: string }
export type LibraryPattern = { name: string; guidance: string; keys: string[] }
export type ComponentBinding = {
  file: string
  symbol: string
  source: string
  license: string
  sha256: string
}
export type LibraryPin = {
  project: string
  revision: string
  direction: string
  target: string
  overrides: string[]
}
export type DesignLibrary = {
  pin?: LibraryPin
  bindings?: Record<string, ComponentBinding>
  components?: Record<string, LibraryComponent>
  tokens?: Record<string, LibraryToken>
  patterns?: LibraryPattern[]
}
export type Project = {
  id: string
  name: string
  brief: string
  product?: ProductIntent
  platforms: string[]
  verification?: Record<string, ('behavior' | 'visual' | 'release')[]>
  directions: Direction[]
  screens: Screen[]
  pages?: DesignPage[]
  decisions?: string[]
  system?: Record<string, string>
  library?: DesignLibrary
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
