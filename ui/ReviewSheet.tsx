import { Problem, Loading } from './Feedback'
import { useState } from 'react'
import { Check, ChevronRight, ArrowUpRight, MessageSquare } from 'lucide-react'
import type { Anchor } from '../src/types'
import type { Comment } from '../src/store-types'
import { NewBrief } from './NewBrief'
import { api, params, when, label, Layer, Badge, Picture, type Pick, type Snapshot } from './shared'

export type Panel = 'projects' | 'history' | 'brief' | 'comments'
export type ReviewDialog =
  | { kind: Panel }
  | { kind: 'write'; anchor: Anchor; revision: string; mask?: string }
  | { kind: 'approve'; scope: string; revision: string }

type Props = {
  s: Snapshot
  projects: { id: string; name: string }[]
  pane: ReviewDialog
  choose: (id: string) => void
  hide: () => void
  startPin: () => void
  present: (point: Pick) => void
  loadRevision: (rev: string) => void
  retrieve: (rev: string) => Promise<void>
  refresh: () => Promise<void>
  say: (text: string) => void
}
export function ReviewSheet({
  s,
  projects,
  pane,
  choose,
  hide,
  startPin,
  present,
  loadRevision,
  retrieve,
  refresh,
  say,
}: Props) {
  const p = s.project
  const [issue, warn] = useState('')
  const [content, write] = useState('')
  const [waiting, wait] = useState(false)
  const [reply, setReply] = useState<{ thread: Comment; revision: string }>()
  const replyTo = (thread: Comment) => setReply({ thread, revision: s.revision })
  const dialog = reply ? 'reply' : pane.kind
  const thread = reply?.thread
  const old = s.latest !== s.revision
  const anchor = pane.kind === 'write' ? pane.anchor : undefined
  const scope = pane.kind === 'approve' ? pane.scope : ''
  const scopeDir = p.directions.find((d) => 'direction:' + d.id === scope)
  const reviewRevision = reply?.revision ?? ('revision' in pane ? pane.revision : s.revision)
  const review = s.reviews.find((r) => r.revision === s.revision)
  const revisionNo = s.history.length - s.history.findIndex((h) => h.revision === s.revision)
  const submit = async (path: string, values: unknown, success: string) => {
    if (waiting) return
    wait(true)
    warn('')
    try {
      await api(path + params(p.id, reviewRevision), values)
      await refresh()
      hide()
      say(success)
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Unable to save your review.')
    } finally {
      wait(false)
    }
  }
  const viewInfo = (a: Anchor) => {
    const { width, height, theme, locale, fontScale } = a
    return [
      width && height ? width + ' × ' + height : '',
      locale,
      theme,
      fontScale && fontScale > 1 ? Math.round(fontScale * 100) + '% text' : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }
  return (
    <Layer
      close={hide}
      title={
        {
          projects: 'App projects',
          history: 'Version history',
          brief: 'Design brief',
          comments: 'Comments',
          write: 'Leave a comment',
          reply: 'Reply to comment',
          approve: scopeDir ? 'Choose ' + scopeDir.name + '?' : 'Approve for handoff?',
        }[dialog] || ''
      }
    >
      {dialog === 'projects' &&
        projects.map((x) => (
          <button
            className="listLink"
            key={x.id}
            onClick={() => {
              hide()
              choose(x.id)
            }}
          >
            {x.name}
            {x.id === p.id ? <Check /> : <ChevronRight />}
          </button>
        ))}
      {dialog === 'projects' && <NewBrief />}
      {dialog === 'history' && s.history.length === 1 && (
        <p>This is the first version. When Codex saves another version, you can compare them here.</p>
      )}
      {dialog === 'history' &&
        s.history.map((h, i) => (
          <article key={h.revision}>
            <div className="row">
              <b>v{s.history.length - i}</b>
              <small>{when(h.at)}</small>
              {s.revision === h.revision && <Badge text="Viewing" />}
            </div>
            <h3>{h.message}</h3>
            <small>
              {h.changed.length} changed · {h.revision.slice(0, 8)}
            </small>
            {h.revision !== s.revision && (
              <div className="row">
                <button
                  className="border"
                  onClick={() => {
                    loadRevision(h.revision)
                  }}
                >
                  View
                </button>
                <button
                  className="border"
                  onClick={() => retrieve(h.revision).catch((e: Error) => warn(e.message))}
                >
                  Compare
                </button>
              </div>
            )}
          </article>
        ))}
      {dialog === 'brief' && (
        <>
          <h3>{p.name}</h3>
          <p>{p.brief}</p>
          {review && <p className="highlight">{review.note}</p>}
          <h3>What to try</h3>
          <ol>{p.scenarios?.map((v, i) => <li key={i}>{v}</li>) || <li>Walk through the main task.</li>}</ol>
          {p.directions.map((d) => (
            <article key={d.id}>
              <b>{d.name}</b> {d.recommended && <Badge text="Recommended" />}
              <p>{d.rationale}</p>
            </article>
          ))}
        </>
      )}
      {dialog === 'comments' && (
        <>
          {!s.comments.length && (
            <div className="empty">
              <MessageSquare />
              <h3>No comments yet</h3>
              <p>Pin a comment to a specific element or open a direction to comment on its current state.</p>
              <button
                className="primary"
                onClick={() => {
                  startPin()
                }}
              >
                Pin comment
              </button>
            </div>
          )}
          {s.comments.map((c) => (
            <article key={c.id}>
              <div className="row">
                <Badge
                  text={c.resolved ? 'Resolved' : c.stale ? 'Earlier version' : 'Queued'}
                  positive={c.resolved}
                />
                <small>{when(c.at)}</small>
              </div>
              <button
                className="link"
                onClick={() => present({ key: c.anchor.key, revision: c.revision, anchor: c.anchor })}
              >
                {label(p, c.anchor.key)}
                <ArrowUpRight />
              </button>
              {c.anchor.excerpt && <small>{c.anchor.excerpt}</small>}
              <p className="body">{c.body}</p>
              {c.anchor.reference && (
                <details className="commentImage">
                  <summary>Saved state preview</summary>
                  <Picture
                    s={s}
                    revision={c.revision}
                    file={c.anchor.reference}
                    alt={label(p, c.anchor.key)}
                  />
                </details>
              )}
              {c.replies.map((r) => (
                <p key={r.id} className="reply">
                  {r.body}
                  <small>
                    {when(r.at)} · {r.revision.slice(0, 7)}
                  </small>
                </p>
              ))}
              {!old && (
                <button
                  className="border"
                  onClick={() => {
                    replyTo(c)
                  }}
                >
                  Reply
                </button>
              )}
            </article>
          ))}
        </>
      )}
      {dialog === 'approve' && reviewRevision !== s.revision && (
        <p className="problem" role="alert">
          A new version arrived. Close this dialog and review it before approving.
        </p>
      )}
      {dialog === 'approve' && reviewRevision === s.revision && (
        <p>
          {scopeDir
            ? 'Use this direction for the rest of ' + p.name + '. The other designs stay available.'
            : 'Approve version ' +
              revisionNo +
              ' of ' +
              p.name +
              ' for export. This records a design decision only. It does not change the app.'}
        </p>
      )}
      {dialog === 'write' && anchor && (
        <>
          <b>{(pane.kind === 'write' && pane.mask) || label(p, anchor.key)}</b>
          {anchor.excerpt && <p>{anchor.excerpt}</p>}
          <small>{viewInfo(anchor)}</small>
        </>
      )}
      {dialog === 'reply' && thread && <p>{thread.body}</p>}
      {['approve', 'reply', 'write'].includes(dialog) && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (dialog === 'approve') submit('approve', { scope, note: content }, 'Decision saved')
            else if (dialog === 'reply') submit('reply', { id: thread!.id, body: content }, 'Reply saved')
            else submit('comment', { anchor, body: content }, 'Comment queued for Codex')
          }}
        >
          <textarea
            aria-label="Feedback"
            maxLength={6000}
            autoFocus
            placeholder={dialog === 'approve' ? 'Add a note for Codex (optional)' : 'What should change?'}
            value={content}
            onChange={(e) => write(e.target.value)}
          />
          {dialog !== 'approve' && <small>Codex will read this on its next project check.</small>}
          <div className="row buttons">
            <button type="button" onClick={hide}>
              Cancel
            </button>
            <button
              className="primary"
              disabled={waiting || (dialog === 'approve' ? reviewRevision !== s.revision : !content.trim())}
            >
              {dialog === 'approve'
                ? scopeDir
                  ? 'Choose direction'
                  : 'Approve handoff'
                : dialog === 'reply'
                  ? 'Send reply'
                  : 'Save comment'}
            </button>
          </div>
        </form>
      )}
      {waiting && <Loading label={dialog === 'approve' ? 'Saving decision…' : 'Saving feedback…'} />}
      {issue && <Problem action={dialog === 'history' ? 'Compare versions' : 'Save changes'} error={issue} />}
    </Layer>
  )
}
