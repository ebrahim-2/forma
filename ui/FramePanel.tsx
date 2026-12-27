import { viewer } from './CodexStudio'
import { useState } from 'react'
import {
  Sparkles,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  MessageSquarePlus,
  Play,
  Plus,
  X,
} from 'lucide-react'
import type { Artboard } from './canvas-layout'
import type { Snapshot } from './shared'
import type { CanvasPage } from '../src/canvas-pages'
import type { Anchor } from '../src/types'

export function FramePanel({
  s,
  page,
  frame,
  close,
  play,
  open,
  pin,
  jump,
  comments,
  collect,
  canChoose,
  choose,
  ask,
  live = false,
}: {
  s: Snapshot
  page: CanvasPage
  frame: Artboard
  close: () => void
  play: () => void
  open: () => void
  pin: (a: Anchor) => void
  jump: (key: string) => void
  comments: () => void
  collect: () => void
  canChoose: boolean
  choose: () => void
  ask: () => void
  live?: boolean
}) {
  const [copy, status] = useState<'ready' | 'ok' | 'manual'>('ready')
  const { key, name, dir, screen, state, width, height } = frame
  const threads = s.comments.filter((c) => c.anchor.key === key && !c.resolved)
  const implemented = s.coverage.filter((c) => c.key === key && c.status !== 'unknown')
  const decisions = s.project.product?.decisions?.filter((x) => x.targets.includes(key)) ?? []
  const selected = s.selected === dir.id
  const prompt =
    '$forma Open ' +
    s.project.id +
    ' at ' +
    key +
    ' on page ' +
    page.id +
    ' in Forma window ' +
    viewer +
    '. Check the current revision against ' +
    s.revision +
    ', inspect the rendered state, its design decisions and related comments before revising it.'
  async function toCodex() {
    try {
      await navigator.clipboard.writeText(prompt)
      status('ok')
    } catch {
      status('manual')
    }
  }
  return (
    <aside className="framePanel" aria-label="Artboard details">
      <header>
        <b>Artboard</b>
        <button className="icon" onClick={close} aria-label="Close details">
          <X />
        </button>
      </header>
      <div className="framePanelScroll">
        <h2 dir="auto">{name}</h2>
        <p className="frameSpec">
          <bdi>{dir.name}</bdi> · {width} × {height}
        </p>
        <p dir="auto">{state.goal}</p>
        {s.latest === s.revision && (
          <button className="primary askSelected" onClick={ask}>
            <Sparkles />
            Ask Codex
          </button>
        )}
        {live ? (
          <button className="border askSelected" onClick={close}>
            Continue preview
          </button>
        ) : (
          <div className="frameActions">
            <button className="border" onClick={play}>
              <Play />
              Play
            </button>
            <button className="border" onClick={open}>
              Explore
              <ArrowUpRight />
            </button>
          </div>
        )}
        {s.project.directions.length > 1 && (
          <button
            className="directionAction"
            onClick={choose}
            disabled={selected || !canChoose}
            title={!canChoose ? 'Open More → Codex activity to see the next step' : undefined}
          >
            {selected ? <Check /> : null}
            {selected ? 'Selected direction' : 'Choose this direction'}
          </button>
        )}
        <section>
          {threads.length > 0 && <h3>Comments · {threads.length}</h3>}
          {threads.map((t) => (
            <button className="frameLink" key={t.id} onClick={comments}>
              <bdi>{t.body}</bdi>
              <ChevronRight />
            </button>
          ))}
          <button
            className="contextAction"
            onClick={() =>
              pin({
                key,
                width,
                height,
                locale: frame.item?.target.locale ?? 'en',
                theme: frame.item?.target.theme ?? 'light',
              })
            }
          >
            <MessageSquarePlus />
            Add comment
          </button>
        </section>
        <section>
          <h3>Screen details</h3>
          <dl>
            <dt>Task</dt>
            <dd dir="auto">{screen.flow}</dd>
            <dt>Screen</dt>
            <dd dir="auto">{screen.name}</dd>
            <dt>State</dt>
            <dd dir="auto">{state.name}</dd>
          </dl>
          <code>{key}</code>
          <button className="contextAction" onClick={toCodex}>
            {copy === 'ok' ? <Check /> : <Copy />}
            {copy === 'ok' ? 'Copied' : 'Copy for Codex'}
          </button>
          {copy === 'manual' && (
            <textarea readOnly aria-label="Codex context" value={prompt} onFocus={(e) => e.target.select()} />
          )}
        </section>
        {!!state.next?.length && (
          <section>
            <h3>Next actions</h3>
            {state.next.map((n, i) => (
              <button className="frameLink" key={i} title={n.to} onClick={() => jump(n.to)}>
                <bdi>{n.action}</bdi>
                <ChevronRight />
              </button>
            ))}
          </section>
        )}
        <section>
          <h3>Why this design?</h3>
          {decisions.length ? (
            decisions.map((d) => (
              <p dir="auto" key={d.id}>
                <strong>{d.choice} </strong>
                {d.reason}
              </p>
            ))
          ) : (
            <p dir="auto">{dir.rationale}</p>
          )}
        </section>
        {!!screen.components?.length && (
          <section>
            <h3>Components</h3>
            {screen.components.map((c) => (
              <code key={c}>{c}</code>
            ))}
          </section>
        )}
        {implemented.length > 0 && (
          <section>
            <h3>Implementation status</h3>
            <dl>
              {implemented.map((c) => (
                <div key={c.platform}>
                  <dt>{c.platform}</dt>
                  <dd>{c.status}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {s.latest === s.revision && (
          <button className="contextAction" onClick={collect}>
            <Plus />
            Create page from frame
          </button>
        )}
      </div>
    </aside>
  )
}
