import { Appearance } from './appearance'
import { useEffect, useRef, useState } from 'react'
import { Clapperboard, Ellipsis, FileText, ListChecks, Workflow, MonitorCheck, NotebookText, Compass } from 'lucide-react'

export const extraViews = [
  ['Product', 'Project brief', FileText],
  ['Checks', 'Checks', ListChecks],
  ['Flow map', 'Screen connections', Workflow],
  ['Coverage', 'Implementation status', MonitorCheck],
  ['Process', 'Codex activity', NotebookText],
] as const

export function ProjectMenu({
  media,
  tab,
  changeTab,
  following,
  follow,
}: {
  media: () => void
  tab: string
  changeTab: (name: string) => void
  following: boolean
  follow: (on: boolean) => void
}) {
  const [open, show] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  function dismiss() {
    show(false)
    trigger.current?.focus()
  }
  useEffect(() => {
    if (!open) return
    function outside(e: PointerEvent) {
      if (!box.current?.contains(e.target as Node)) show(false)
    }
    function keys(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        dismiss()
      }
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', keys, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', keys, true)
    }
  }, [open])
  return (
    <div
      className="projectMenu"
      ref={box}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) show(false)
      }}
    >
      <button
        className="icon"
        ref={trigger}
        aria-label="More"
        title="More"
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        <Ellipsis />
      </button>
      {open && (
        <div className="moreChoices" role="group" aria-label="Project tools">
          <span className="menuHeading">Project</span>
          <button onClick={() => { dismiss(); media() }}><Clapperboard/>Graphics &amp; motion</button>
          {extraViews.map(([key, title, Icon]) => (
            <button
              key={key}
              aria-current={tab === key ? 'page' : undefined}
              onClick={() => {
                dismiss()
                changeTab(key)
              }}
            >
              <Icon />
              {title}
            </button>
          ))}
          <button
            className="follow"
            aria-pressed={following}
            onClick={() => {
              follow(!following)
              dismiss()
            }}
            title="Automatically open views from Codex when you’re idle"
          >
            <Compass />
            Follow Codex
            <i />
          </button>
          <Appearance inline />
        </div>
      )}
    </div>
  )
}
export const titleFor = (tab: string) => extraViews.find(([key]) => key === tab)?.[1] ?? tab
