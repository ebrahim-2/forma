import { CircleAlert, LockKeyhole, RefreshCw } from 'lucide-react'

type LoadProps = { label: string; layout?: 'inline' | 'cards' | 'rows' }

export function Loading({ label, layout = 'inline' }: LoadProps) {
  return (
    <div className={'loadState load-' + layout} role="status">
      <span>{label}</span>
      <div aria-hidden="true">
        {Array.from({ length: layout === 'inline' ? 1 : 4 }, (_, i) => (
          <i className="shimmer" key={i} />
        ))}
      </div>
    </div>
  )
}

type ProblemProps = { action: string; error: unknown; retry?: () => void }
export function Problem({ action, error, retry }: ProblemProps) {
  const detail = error instanceof Error ? error.message : String(error || '')
  const denied =
    /NotAllowedError|EACCES|EPERM|permission denied|not permitted|access (?:was )?denied|permission (?:was )?refused|not authorized/i.test(
      String(error),
    )
  const offline = /failed to fetch|load failed|networkerror|connection refused/i.test(detail)
  const Icon = denied ? LockKeyhole : CircleAlert
  return (
    <div role="alert" className="feedbackProblem">
      <Icon size={17} aria-hidden="true" />
      <div>
        <strong>
          {denied
            ? 'Access denied'
            : offline
              ? 'Connection interrupted'
              : 'Could not ' + action.toLowerCase()}
        </strong>
        {denied ? (
          <p>
            Check access to the requested file or folder in Privacy &amp; Security or its sharing settings,
            then try again.
          </p>
        ) : offline ? (
          <p>Check that the local Forma server is running, then try again.</p>
        ) : (
          <p>{detail}</p>
        )}
        {(denied || offline) && (
          <details>
            <summary>{action} details</summary>
            {detail}
          </details>
        )}
      </div>
      {retry && (
        <button type="button" className="border" onClick={retry}>
          <RefreshCw />
          Try again
        </button>
      )}
    </div>
  )
}

export function ManualCopy({ title, value }: { title: string; value: string }) {
  return (
    <div className="manualCopy">
      <span role="status">Clipboard unavailable. Select the text and press ⌘C or Ctrl+C.</span>
      <textarea aria-label={title} readOnly autoFocus value={value} onFocus={(e) => e.target.select()} />
    </div>
  )
}
