import { useEffect, useState } from 'react'
import { ArrowRight, Check, FileCode2, History, Library, RefreshCw } from 'lucide-react'
import type {
  LibraryCatalog,
  LibraryInventory,
  LibraryPlan,
  LibraryPreview,
  LibraryRequest,
  LibraryVersions,
} from '../src/design-library'
import type { Direction } from '../src/types'
import { api, label, params, when, type Snapshot } from './shared'
import './system-libraries.css'

type Props = { s: Snapshot; refresh?: () => void }
type WithFocus = Props & { focus: (key: string) => void }
type Adoption = Extract<LibraryPlan, { kind: 'adopt' }>
const short = (rev: string) => rev.slice(0, 8)
const failure = (error: unknown) => (error instanceof Error ? error.message : String(error))

async function request<T>(path: string, spec: LibraryRequest) {
  const response = await api('library' + path, spec)
  if (!response) throw Error('Connect the local authoring tools and try again.')
  return response.data as T
}

function useRead<T>(s: Snapshot, spec: LibraryRequest) {
  const path = params(s.project.id, s.revision)
  const serialized = JSON.stringify(spec)
  const key = path + serialized
  const [retry, again] = useState(0)
  const [state, update] = useState<{ key: string; data?: T; issue?: string }>()
  useEffect(() => {
    let live = true
    request<T>(path, JSON.parse(serialized)).then(
      (data) => {
        if (live) update({ key, data })
      },
      (error) => {
        if (live) update({ key, issue: failure(error) })
      },
    )
    return () => {
      live = false
    }
  }, [path, key, serialized, retry])
  const result = state?.key === key ? state : undefined
  return {
    data: result?.data,
    status: result?.issue ? (
      <div className="libError" role="alert">
        <strong>Library unavailable</strong>
        <p>{result.issue}</p>
        <button
          className="border"
          onClick={() => {
            update(undefined)
            again(retry + 1)
          }}
        >
          <RefreshCw /> Retry
        </button>
      </div>
    ) : (
      <p role="status">Reading the local library…</p>
    ),
  }
}

function useDraft({ s, refresh }: Props) {
  const [candidate, set] = useState<{ plan: LibraryPlan; draft: LibraryPreview }>()
  const [busy, wait] = useState(false)
  const [issue, warn] = useState('')
  const [notice, say] = useState('')
  const path = params(s.project.id, s.revision)
  async function run(spec: LibraryRequest) {
    wait(true)
    warn('')
    say('')
    try {
      if (spec.action === 'preview') {
        const draft = await request<LibraryPreview>(path, spec)
        set({ plan: spec.plan, draft })
      } else if (spec.action === 'apply') {
        const result = await request<{ revision: string; desktopWarning?: string }>(path, spec)
        set(undefined)
        say(result.desktopWarning ?? 'Saved in ' + short(result.revision) + '. Run checks before approval.')
        refresh?.()
      }
    } catch (e) {
      warn(failure(e))
    } finally {
      wait(false)
    }
  }
  return {
    busy,
    candidate,
    status: issue ? (
      <div className="libError" role="alert">
        {issue}
      </div>
    ) : busy || notice ? (
      <p role="status">{notice || 'Checking modules and affected screens…'}</p>
    ) : null,
    cancel: () => {
      set(undefined)
      warn('')
    },
    preview: (plan: LibraryPlan) => run({ action: 'preview', plan }),
    apply: () =>
      candidate && run({ action: 'apply', plan: candidate.plan, checksum: candidate.draft.checksum }),
  }
}

type Difference = LibraryPreview['items'][number]
function Value({ text, kind }: { text?: string; kind: Difference['kind'] }) {
  if (!text) return <small>New</small>
  if (kind === 'Token') {
    const i = text.indexOf(' · {')
    const value = i === -1 ? text : text.slice(0, i)
    let description = ''
    if (i >= 0) {
      try {
        description = String(JSON.parse(text.slice(i + 3)).description ?? '')
      } catch {
        description = text.slice(i + 3)
      }
    }
    return (
      <>
        <div className="row">
          {/^#[0-9a-f]{6}$/i.test(value) && <i style={{ backgroundColor: value }} />}
          <code>{value}</code>
        </div>
        {description && <small>{description}</small>}
      </>
    )
  }
  if (kind === 'Guide') {
    const { summary } = JSON.parse(text)
    return (
      <details>
        <summary>{summary}</summary>
        <pre>{JSON.stringify(JSON.parse(text), null, 2)}</pre>
      </details>
    )
  }
  if (kind === 'Module') {
    const checksum = text.slice(-64)
    return (
      <span>
        {text.slice(0, -64)}
        <code title={checksum}>{short(checksum)}</code>
      </span>
    )
  }
  return <span>{text}</span>
}

function Changes({ s, focus, review }: WithFocus & { review: ReturnType<typeof useDraft> }) {
  const { draft, plan } = review.candidate!
  const [skip, omit] = useState(() => new Set(draft.items.filter((i) => i.skipped).map((i) => i.id)))
  const stale = draft.items.some((i) => i.skipped !== skip.has(i.id))
  const bind = plan.kind === 'bind'
  return (
    <section className="libPreview">
      <h3>{bind ? 'Module changes' : 'Review changes'}</h3>
      <p>
        {bind
          ? 'Importing adds the module to this project. Screens must import the file to render it.'
          : 'Uncheck a change to keep its current value. Tokens affect this direction. Guides, rules and module files are shared across the project.'}
      </p>
      {draft.items.length > 0 && (
        <table className="libTable">
          <thead>
            <tr>
              <th>{bind ? 'Component' : 'Include'}</th>
              <th>Current</th>
              <th>Incoming</th>
            </tr>
          </thead>
          <tbody>
            {draft.items.map((item) => (
              <tr key={item.id} data-skipped={skip.has(item.id) || undefined}>
                <th scope="row">
                  <label>
                    {!bind && (
                      <input
                        type="checkbox"
                        checked={!skip.has(item.id)}
                        disabled={review.busy}
                        onChange={(e) => {
                          const next = new Set(skip)
                          if (e.target.checked) next.delete(item.id)
                          else next.add(item.id)
                          omit(next)
                        }}
                      />
                    )}
                    <span>
                      {item.name}
                      <small>{item.kind}</small>
                    </span>
                  </label>
                </th>
                <td>
                  <Value text={item.before} kind={item.kind} />
                </td>
                <td>
                  <Value text={item.after} kind={item.kind} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!stale &&
        draft.modules.map((m) => (
          <p className="libModule" key={m.id}>
            <strong>Library-{m.id}.tsx</strong>
            {m.entries.length
              ? 'Used by ' + m.entries.join(', ')
              : 'Available to import. No screen entry depends on this file yet.'}
          </p>
        ))}
      {bind && (
        <details>
          <summary>Review module source</summary>
          <pre>{plan.code}</pre>
        </details>
      )}
      <div className="libDecision">
        {stale ? (
          <span>Recheck your selections before applying.</span>
        ) : !draft.changed ? (
          <span>Already up to date.</span>
        ) : draft.affected.length ? (
          <details>
            <summary>{draft.affected.length} states need rechecking</summary>
            <div className="libKeys">
              {draft.affected.map((key) => (
                <button key={key} title={key} onClick={() => focus(key)}>
                  {label(s.project, key)}
                </button>
              ))}
            </div>
          </details>
        ) : (
          <span>No rendered dependencies changed.</span>
        )}
        <button disabled={review.busy} className="border" onClick={review.cancel}>
          Keep current
        </button>
        {stale && !bind ? (
          <button
            className="primary"
            disabled={review.busy}
            onClick={() => review.preview({ ...plan, skip: [...skip] })}
          >
            Recheck impact
          </button>
        ) : (
          <button className="primary" disabled={review.busy || !draft.changed} onClick={review.apply}>
            <Check />
            {bind ? 'Import module' : 'Adopt version'}
          </button>
        )}
      </div>
    </section>
  )
}

function Compare(props: WithFocus & { plan: Adoption }) {
  const review = useDraft(props)
  return (
    <>
      {!review.candidate && (
        <button className="primary" disabled={review.busy} onClick={() => review.preview(props.plan)}>
          Preview impact <ArrowRight />
        </button>
      )}
      {review.candidate && <Changes {...props} review={review} key={review.candidate.draft.checksum} />}
      {review.status}
    </>
  )
}

function Source(props: WithFocus & { project: LibraryCatalog[number]; direction: Direction }) {
  const { s, project, direction } = props
  const [revision, version] = useState(project.revision)
  const { data, status } = useRead<LibraryVersions>(s, {
    action: 'inspect',
    source: { project: project.id, revision },
  })
  const pin = s.project.library?.pin
  const linked = pin?.project === project.id && pin.target === direction.id
  const [name, select] = useState(linked ? pin.direction : '')
  if (!data) return status
  const item = data.directions.find((d) => d.id === name) ?? data.directions[0]
  const same = linked && item.id === pin.direction
  const plan: Adoption = {
    kind: 'adopt',
    project: project.id,
    revision,
    direction: item.id,
    target: direction.id,
    skip: same ? pin.overrides : [],
  }
  return (
    <>
      <div className="libChoices">
        <label>
          Version
          <select value={revision} onChange={(e) => version(e.target.value)}>
            {data.history.map((row, i) => (
              <option key={row.revision} value={row.revision}>
                {i === 0 ? 'Latest · ' : ''}
                {short(row.revision)} · {when(row.at)} · {row.message}
              </option>
            ))}
          </select>
        </label>
        <label>
          Source direction
          <select value={item.id} onChange={(e) => select(e.target.value)}>
            {data.directions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="libRoute">
        <div>
          <small>From {project.name}</small>
          <h2>{item.name}</h2>
          <Palette values={item.colors} />
        </div>
        <ArrowRight aria-hidden />
        <div>
          <small>Into {s.project.name}</small>
          <h2>{direction.name}</h2>
          <Palette values={Object.values(direction.tokens)} />
        </div>
      </div>
      {pin && !same && (
        <p>
          Adopting this version replaces the current link. Existing files and tokens with other names will
          stay in the project.
        </p>
      )}
      <Compare {...props} plan={plan} key={JSON.stringify(plan)} />
    </>
  )
}

function Palette({ values }: { values: string[] }) {
  const unique = [...new Set(values.filter((v) => /^#[a-f0-9]{6}$/i.test(v)))].slice(0, 8)
  return (
    <div className="libPalette" aria-hidden>
      {unique.map((value) => (
        <i key={value} style={{ backgroundColor: value }} title={value} />
      ))}
    </div>
  )
}

export function SystemLibraries(props: WithFocus & { direction: Direction }) {
  const { s, direction } = props
  const pin = s.project.library?.pin
  const [key, select] = useState(pin?.project ?? '')
  const { data, status } = useRead<LibraryCatalog>(s, { action: 'catalog' })
  const selected = data?.find((p) => p.id === key) ?? data?.[0]
  const current = data?.find((p) => p.id === pin?.project)
  return (
    <div className="libDesk">
      {pin && (
        <div className="libPin">
          <History />
          <div>
            <b>
              {current?.name ?? pin.project} · {short(pin.revision)}
            </b>
            <small>
              {pin.direction} → {pin.target} · {pin.overrides.length} retained overrides
            </small>
          </div>
          {data && (
            <strong>
              {!current
                ? 'Source unavailable'
                : current.revision === pin.revision
                  ? 'Up to date'
                  : 'Different version available'}
            </strong>
          )}
        </div>
      )}
      <p>
        Reuse a design system from another local project. Each project keeps its own copy until you choose an
        update.
      </p>
      {!data ? (
        status
      ) : !selected ? (
        <p>Add another project to compare libraries.</p>
      ) : s.revision !== s.latest ? (
        <p>Open the latest revision to adopt a library.</p>
      ) : (
        <>
          <label>
            Source project
            <select value={selected.id} onChange={(e) => select(e.target.value)}>
              {data.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.id}
                </option>
              ))}
            </select>
          </label>
          <Source {...props} project={selected} key={[s.revision, direction.id, selected.id].join(':')} />
        </>
      )}
    </div>
  )
}

export function ReactBinding(props: WithFocus & { component: string }) {
  const { s, component } = props
  const binding = s.project.library?.bindings?.[component]
  const [open, toggle] = useState(false)
  const [symbol, name] = useState(binding?.symbol ?? 'default')
  const [source, origin] = useState('')
  const [license, terms] = useState('')
  const [file, choose] = useState<File>()
  const [warning, show] = useState('')
  const review = useDraft(props)
  const preview = async () => {
    show('')
    if (!file || !/\.[jt]sx$/i.test(file.name) || file.size > 262144)
      return show('Choose a single .jsx or .tsx file up to 256 KiB.')
    try {
      const code = await file.text()
      await review.preview({ kind: 'bind', component, symbol, source, license, code })
    } catch (e) {
      show(failure(e))
    }
  }
  return (
    <section className="libDesk libBinding">
      <div className="row">
        <FileCode2 size={17} />
        <b>React module</b>
        {!open && s.revision === s.latest && (
          <button className="border" onClick={() => toggle(true)}>
            {binding ? 'Replace module' : 'Bind React module'}
          </button>
        )}
      </div>
      {binding && (
        <p>
          <code>
            {binding.file} · {binding.symbol}
          </code>
          <small>
            {binding.source} · {binding.license} · {short(binding.sha256)}
          </small>
        </p>
      )}
      {open && !review.candidate && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void preview()
          }}
        >
          <p>
            Choose a self-contained React component. Only React, React DOM and Lucide imports are supported.
            Check the source and reuse rights before sharing.
          </p>
          <label>
            React source
            <input type="file" required accept=".jsx,.tsx" onChange={(e) => choose(e.target.files?.[0])} />
          </label>
          <div className="libChoices">
            <label>
              Export name
              <input
                value={symbol}
                required
                pattern="default|[A-Z][a-zA-Z0-9_]{0,99}"
                onChange={(e) => name(e.target.value)}
              />
            </label>
            <label>
              License
              <input
                required
                maxLength={500}
                value={license}
                placeholder="License or permission"
                onChange={(e) => terms(e.target.value)}
              />
            </label>
          </div>
          <label>
            Origin
            <input
              required
              maxLength={500}
              value={source}
              placeholder="Product, version and repository reference"
              onChange={(e) => origin(e.target.value)}
            />
          </label>
          <div className="row">
            <button type="submit" disabled={review.busy} className="primary">
              Preview import
            </button>
            <button
              type="button"
              disabled={review.busy}
              onClick={() => {
                review.cancel()
                toggle(false)
              }}
            >
              Cancel
            </button>
          </div>
          {warning && <p role="alert">{warning}</p>}
        </form>
      )}
      {review.candidate && <Changes {...props} review={review} />}
      {review.status}
    </section>
  )
}

export function SystemAssets(props: WithFocus) {
  const { s, focus } = props
  const { data, status } = useRead<LibraryInventory>(s, { action: 'inspect' })
  const [term, search] = useState('')
  if (!data) return status
  const list = data.assets.filter((a) =>
    [a.path, a.license, a.kind, a.source, a.subject]
      .join(' ')
      .toLowerCase()
      .includes(term.trim().toLowerCase()),
  )
  const seen = data.assets.filter((a) => a.status === 'matched').length
  return (
    <div className="libDesk">
      <p>
        {seen} of {data.assets.length} files match their provenance records. Dependencies show where a file is
        bundled. Check the screen to confirm visible use.
      </p>
      {data.issues.map((issue, i) => (
        <div className="libError" key={i}>
          {issue}
        </div>
      ))}
      <input
        type="search"
        value={term}
        aria-label="Search assets"
        placeholder="Search by name, source or license"
        onChange={(e) => search(e.target.value)}
      />
      <table className="libTable">
        <thead>
          <tr>
            <th>Asset</th>
            <th>Source and license</th>
            <th>Usage</th>
          </tr>
        </thead>
        <tbody>
          {list.map((item) => (
            <tr key={item.path}>
              <th scope="row">
                {item.subject || item.path}
                <small>
                  {item.kind} · {Math.ceil(item.bytes / 1024)} KiB
                </small>
                <details>
                  <summary>File details</summary>
                  <code>
                    {item.path}
                    <br />
                    {item.sha256}
                  </code>
                </details>
              </th>
              <td>
                {item.source ??
                  (item.status === 'changed' ? 'Changed since declaration' : 'No source recorded')}
                <small>{item.license ?? 'License unrecorded'}</small>
              </td>
              <td>
                {item.screens.length ? (
                  <details>
                    <summary>{item.screens.length} screens</summary>
                    {s.project.screens
                      .filter((sc) => item.screens.includes(sc.id))
                      .map((sc) => (
                        <button key={sc.id} onClick={() => focus(sc.id + '/' + sc.states[0].id)}>
                          {sc.name} · {sc.direction}
                        </button>
                      ))}
                  </details>
                ) : (
                  'No imports'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!list.length && <p>No matching assets.</p>}
      {data.notices.length > 0 && <p>Credits and license files · {data.notices.join(', ')}</p>}
      {data.modules.length > 0 && (
        <>
          <h2 className="row">
            <Library size={18} /> React modules
          </h2>
          {data.modules.map((module) => {
            const binding = s.project.library!.bindings![module.id]
            return (
              <div key={module.id} className="libModule">
                <b>
                  {binding.symbol} · {binding.file}
                </b>
                <span>
                  {binding.source} · {binding.license}
                </span>
                <small>
                  {module.declared.length} declared screens ·{' '}
                  {module.entries.length ? 'Imported by ' + module.entries.join(', ') : 'Ready to import'}
                </small>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
