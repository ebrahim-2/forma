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
        <p>Bring a product idea or an existing app. Try working designs here and decide what to keep.</p>
        <div className="row">
          <button className="primary" onClick={create}>
            <Plus /> Create a brief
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
            <strong>Save a brief</strong>
            Describe who will use the product and what they need to do.
          </div>
        </li>
        <li>
          <Copy />
          <div>
            <strong>Start a Codex conversation</strong>
            Choose Copy for Codex, then paste the request into a new chat.
          </div>
        </li>
        <li>
          <MousePointer2 />
          <div>
            <strong>Try it on the canvas</strong>
            Double-click a screen to play it. Press C on the canvas to pin feedback.
          </div>
        </li>
      </ol>
      <button className="icon" aria-label="Dismiss guide" title="Dismiss guide" onClick={dismiss}>
        <X />
      </button>
    </section>
  )
}
