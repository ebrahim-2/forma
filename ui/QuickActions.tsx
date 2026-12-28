import { appearanceCommands } from './appearance'
import { useEffect, useRef, useState } from 'react'
import { Boxes, Columns2, Compass, History, House, MessageSquare, PanelsTopLeft, Search } from 'lucide-react'
import { Layer } from './shared'
import { extraViews } from './ProjectMenu'
import { groups, type Section } from './System'
import './quick-actions.css'

type Props = {
  single: boolean
  navigate: (tab: string) => void
  inspect: (part: Section) => void
  comments: () => void
  history: () => void
  codex: () => void
  home: () => void
}

export function QuickActions(props: Props) {
  const [open, show] = useState(false)
  useEffect(() => {
    function keys(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        !(event.metaKey || event.ctrlKey) ||
        !event.shiftKey ||
        event.key.toLowerCase() !== 'p'
      )
        return
      if (document.querySelector('dialog[open]')) return
      event.preventDefault()
      show(true)
    }
    window.addEventListener('keydown', keys, true)
    return () => window.removeEventListener('keydown', keys, true)
  }, [])
  return (
    <>
      <button
        className="icon"
        title="Quick actions · ⌘⇧P"
        aria-keyshortcuts="Meta+Shift+P Control+Shift+P"
        aria-label="Quick actions"
        onClick={() => show(true)}
      >
        <Search />
      </button>
      {open && <Actions {...props} close={() => show(false)} />}
    </>
  )
}

function Actions({
  single,
  navigate,
  inspect,
  home,
  comments,
  history,
  codex,
  close,
}: Props & { close: () => void }) {
  const [term, search] = useState('')
  const [index, highlight] = useState(0)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    field.current?.focus()
  }, [])
  const list = useRef<HTMLDivElement>(null)
  const commands = [
    { name: 'Canvas', icon: PanelsTopLeft, section: 'Workspace', run: () => navigate('Canvas') },
    {
      name: single ? 'Preview' : 'Compare',
      icon: Columns2,
      section: 'Workspace',
      run: () => navigate('Directions'),
    },
    { name: 'Design system', icon: Boxes, section: 'Workspace', run: () => inspect('Overview') },
    { name: 'Comments', icon: MessageSquare, section: 'Review', run: comments },
    { name: 'Version history', icon: History, section: 'Review', run: history },
    { name: 'Codex workspace', icon: Compass, section: 'Authoring', run: codex },
    ...appearanceCommands,
    ...extraViews.map(([tab, name, icon]) => ({ name, icon, section: 'Project', run: () => navigate(tab) })),
    ...groups.flatMap((group) =>
      group.entries.map(([name, icon]) => ({
        name,
        icon,
        section: 'System · ' + (group.name || 'Reference'),
        run: () => inspect(name),
      })),
    ),
    { name: 'Home', icon: House, section: 'Projects', run: home },
  ]
  const tokens = term.trim().toLowerCase().split(/\s+/)
  const matches = commands.filter(({ name, section }) => {
    const aliases = section === 'Appearance' ? 'theme mode' : name === 'Typography' ? 'fonts google' : ''
    const value = [name, section, aliases].join(' ').toLowerCase()
    return tokens.every((token) => value.includes(token))
  })
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index, term])
  function run(i: number) {
    if (!matches[i]) return
    close()
    matches[i].run()
  }
  return (
    <Layer title="Quick actions" close={close}>
      <div className="quickActions">
        <input
          ref={field}
          autoFocus
          role="combobox"
          aria-label="Search actions"
          placeholder="Find a view, review tool or studio"
          value={term}
          aria-expanded="true"
          aria-controls="quickResults"
          aria-autocomplete="list"
          aria-activedescendant={matches[index] ? 'action-' + index : undefined}
          onChange={(e) => {
            search(e.target.value)
            highlight(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              e.preventDefault()
              e.stopPropagation()
              run(index)
            } else if (matches.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault()
              highlight((index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
            }
          }}
        />
        <div id="quickResults" role="listbox" aria-label="Matching actions" ref={list}>
          {matches.map(({ name, icon: Icon, section }, i) => (
            <button
              key={section + name}
              role="option"
              tabIndex={-1}
              id={'action-' + i}
              aria-selected={index === i}
              onClick={() => run(i)}
            >
              <Icon />
              {name}
              <small>{section}</small>
            </button>
          ))}
        </div>
        {!matches.length && (
          <div className="actionsEmpty" role="status">
            No matching actions.
            <button
              className="border"
              onClick={() => {
                search('')
                highlight(0)
                field.current?.focus()
              }}
            >
              Clear search
            </button>
          </div>
        )}
        <small>↑ ↓ to move · Enter to open · Esc to dismiss</small>
      </div>
    </Layer>
  )
}
