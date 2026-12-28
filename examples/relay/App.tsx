import { useState } from 'react'
import { ArrowRight, Bell, BellOff, Check, CloudLightning, Crosshair, MapPin, Radio, RotateCcw } from 'lucide-react'
import Orbit from './Orbit'
import './styles.css'

const actions = {
  ready: { icon: Radio, label: 'Follow launch', id: 'follow', to: 'hold' },
  hold: { icon: ArrowRight, label: 'View next window', id: 'next', to: 'window' },
  window: { icon: Bell, label: 'Set reminder', id: 'remind', to: 'saved' },
  saved: { icon: BellOff, label: 'Remove reminder', id: 'remove', to: 'window' },
}
const events = [
  ['Fueling', 'T− 00:35:00'],
  ['Final poll', 'T− 00:10:00'],
  ['Liftoff', 'T± 00:00:00'],
  ['Stage separation', 'T+ 00:02:31'],
  ['Payload release', 'T+ 00:52:09'],
]
function Wordmark() {
  return (
    <div className="mark">
      <svg viewBox="0 0 46 36" width="46" height="36" fill="currentColor" aria-hidden="true">
        <path d="M0 32 24 4h9L9 32Z M15 32 39 4h6L26 27l6 5Z M33 24l7 8h-6l-4-4Z" />
      </svg>
      Relay
    </div>
  )
}

function Timeline({ hold, upcoming }) {
  return (
    <section className="timeline" data-id="sequence" aria-label="Flight sequence">
      <header>
        <h2>Flight sequence</h2>
        <span className="mono">{upcoming ? 'Planned' : hold ? 'Paused at final poll' : 'In progress'}</span>
      </header>
      <ol>
        {events.map(([title, time], index) => (
          <li key={title} className={!upcoming && index < 2 ? 'active' : ''}>
            <div className="track">
              <span>{!upcoming && index === 0 && <Check size={12} strokeWidth={3} />}</span>
            </div>
            <strong>{title}</strong>
            <span className="mono">{time}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

export default function Relay({ state, go }) {
  const [eastern, setEastern] = useState(false)
  const hold = state === 'hold'
  const confirmed = state === 'saved'
  const rescheduled = confirmed || state === 'window'
  const date = rescheduled ? '21 June 2028' : '20 June 2028'
  const launch = eastern ? '10:00 EDT' : '14:00 UTC'
  const reminder = eastern ? '09:45 EDT' : '13:45 UTC'
  const action = actions[state]
  const Icon = action.icon
  return (
    <main lang="en" dir="ltr" className={state} data-id={state}>
      <header className="bar">
        <Wordmark />
        <span className="mode mono">Launch simulation</span>
        <div className="zone" data-id="zone" role="group" aria-label="Display time in">
          <button data-id="utc" aria-pressed={!eastern} onClick={() => setEastern(false)}>UTC</button>
          <button data-id="eastern" aria-pressed={eastern} onClick={() => setEastern(true)}>Eastern</button>
        </div>
      </header>
      <section className="mission" aria-label="Launch details">
        <div className="summary">
          <div className="eyebrow mono">
            <span className="missionFlag" />Flight 07<span>/</span> Earth observation
          </div>
          <h1 data-id="title">Aster 07</h1>
          <div className="site"><MapPin size={17} /> Cape Solis, Florida <span>·</span> Pad 04</div>
          <div className="report" aria-live="polite" aria-atomic="true" data-id="flight-clock">
            <strong className="signal mono">
              {hold ? <CloudLightning /> : confirmed ? <Check /> : <span />}
              {{ ready: 'Countdown', hold: 'Weather hold', window: 'Next window', saved: 'Reminder set' }[state]}
            </strong>
            {rescheduled ? (
              <div className="clock">
                {date.slice(0, 6)} <span> / </span> {confirmed ? reminder : launch}
              </div>
            ) : (
              <div className="clock"><span>T−</span>{hold ? '00:10:00' : '00:20:00'}</div>
            )}
            {hold ? (
              <p>Lightning near the pad closed today’s window. The next attempt is tomorrow.</p>
            ) : confirmed ? (
              <p>Your simulated reminder is 15 minutes before liftoff at {launch}. No device alert will be sent.</p>
            ) : rescheduled ? (
              <p>Add a simulated reminder for {reminder}, 15 minutes before the new window opens.</p>
            ) : (
              <p>Liftoff on {date} at {launch}</p>
            )}
          </div>
          <div className="controls">
            <button className="primary" data-id={action.id} onClick={() => go('flight', action.to)}>
              <Icon size={18} /> {action.label}
            </button>
            {state !== 'ready' && (
              <button className="restart" data-id="restart" onClick={() => go('flight', 'ready')}>
                <RotateCcw size={16} /> Restart
              </button>
            )}
          </div>
        </div>
        <figure>
          <Orbit hold={hold} />
          <figcaption className="mono">
            <Crosshair size={16} /> Planned trajectory <span>/</span> Low Earth orbit
          </figcaption>
        </figure>
      </section>
      <Timeline hold={hold} upcoming={rescheduled} />
    </main>
  )
}
