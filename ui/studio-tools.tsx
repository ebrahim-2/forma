import { Problem, Loading } from './Feedback'
import { useState } from 'react'
import { Download, FolderOpen, MessageSquare, Check } from 'lucide-react'
import type { Direction } from '../src/types'
import { api, params, type Snapshot } from './shared'
import { desktop } from './transport'
import './studios.css'

export type StudioProps = { s: Snapshot; direction: Direction; frameKey: string; refresh?: () => void }
export type StudioTool = 'brand' | 'type' | 'google-font' | 'motion' | 'illustration' | 'icons' | 'benchmark'
type Result = { path: string; ticket: string; checksum: string }
export function StudioExport({
  s,
  direction,
  frameKey,
  refresh,
  tool,
  spec,
  disabled,
  label,
}: StudioProps & {
  tool: StudioTool
  spec: unknown
  disabled?: boolean
  label?: string
}) {
  const [busy, wait] = useState('')
  const [error, report] = useState('')
  const [sent, mark] = useState('')
  const [saved, show] = useState<{ key: string; data: Result }>()
  const query = params(s.project.id, s.revision)
  const key = JSON.stringify([query, direction.id, tool, spec])
  const result = saved?.key === key ? saved.data : undefined
  const shared = result && result.ticket === sent
  async function run(action: 'export' | 'reveal' | 'share') {
    if (busy) return
    wait(action)
    report('')
    try {
      let current = result
      if (action === 'export' || (action === 'share' && tool === 'google-font' && !current)) {
        const value = await api('studio-export' + query, { tool, spec, direction: direction.id })
        if (!value) throw Error('Missing export result')
        current = value.data
        show({ key, data: value.data })
      }
      if (result && action === 'reveal') {
        await api('studio-reveal' + query, { ticket: result.ticket })
      } else if (current && action === 'share') {
        const body =
          'Forma studio · ' +
          tool +
          ' · ' +
          direction.id +
          '\n' +
          JSON.stringify({
            tool,
            direction: direction.id,
            ticket: current.ticket,
            checksum: current.checksum,
            ...(tool === 'google-font' ? { family: (spec as { family: string }).family } : {}),
          })
        await api('comment' + query, { anchor: { key: frameKey }, body })
        mark(current.ticket)
        refresh?.()
      }
    } catch (e) {
      report(e instanceof Error ? e.message : 'The studio could not complete this request.')
    } finally {
      wait('')
    }
  }
  return (
    <div className="studioExport">
      <div className="studioActions">
        {result && desktop ? (
          <button className="primary" disabled={!!busy} onClick={() => run('reveal')}>
            <FolderOpen />
            Show in Finder
          </button>
        ) : (
          <button className="primary" disabled={!!disabled || !!busy} onClick={() => run('export')}>
            <Download />
            {busy === 'export' ? 'Creating…' : (label ?? 'Export files')}
          </button>
        )}
        {(result || tool === 'google-font') &&
          tool !== 'benchmark' &&
          tool !== 'icons' &&
          s.revision === s.latest && (
            <button className="border" disabled={!!busy || !!shared || disabled} onClick={() => run('share')}>
              {shared ? (
                <>
                  <Check />
                  Shared
                </>
              ) : (
                <>
                  <MessageSquare />
                  {busy === 'share' ? 'Sharing…' : 'Share with Codex'}
                </>
              )}
            </button>
          )}
      </div>
      {busy && (
        <Loading
          label={
            busy === 'reveal'
              ? 'Opening Finder…'
              : busy === 'share'
                ? 'Saving to project comments…'
                : 'Preparing files…'
          }
        />
      )}
      {error && <Problem action="Finish this request" error={error} />}
      {result && (
        <small role="status">
          {shared ? 'Saved in project comments. ' : ''}Exported locally to <bdi>{result.path}</bdi>
        </small>
      )}
      {result && tool === 'benchmark' && (
        <small>Share only participant.html. Keep the key and source files private.</small>
      )}
    </div>
  )
}
