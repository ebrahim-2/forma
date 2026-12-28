import { Copy, FileText, MousePointer2, Play, Plus, X } from 'lucide-react'
import type { HomeProject } from '../src/home'

type Props = {
  firstProject: boolean
  sample?: HomeProject
  create: () => void
  choose: (id: string) => void
  dismiss: () => void
}

export function HomeGuide({ firstProject, sample, create, choose, dismiss }: Props) {
  return (
    <section className="homeGuide" aria-label="Getting started">
      <div>
        <h2>{firstProject ? 'Start your first project' : 'Design with Codex'}</h2>
        <p>Create an app, a graphic or a motion video with Codex. Your projects stay on this device.</p>
        <div className="row">
          <button className="primary" onClick={create}>
            <Plus /> Choose a project type
          </button>
          {sample && (
            <button className="border" onClick={() => choose(sample.id)}>
              <Play /> Try <bdi>{sample.name}</bdi>
            </button>
          )}
        </div>
      </div>
      <ol>
        <li>
          <FileText />
          <div>
            <strong>Choose what to make</strong>
            Write an app brief or start a graphic or video from a template.
          </div>
        </li>
        <li>
          <Copy />
          <div>
            <strong>Start a Codex conversation</strong>
            Copy the request from your brief or the editor’s Codex menu into a chat.
          </div>
        </li>
        <li>
          <MousePointer2 />
          <div>
            <strong>Review the result</strong>
            Try the app flow, inspect the artwork or play the timeline.
          </div>
        </li>
      </ol>
      <button className="icon" aria-label="Dismiss guide" title="Dismiss guide" onClick={dismiss}>
        <X />
      </button>
    </section>
  )
}
