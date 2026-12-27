import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Check,
  Hourglass,
  Clock3,
  Users,
  ArrowLeft,
  AlertCircle,
  RotateCcw,
  Sun,
  Sprout,
  Sofa,
} from 'lucide-react'
import { Architecture, Evening, Seat, SeraMark } from './Artwork'
import {
  available,
  maxStart,
  nextBooking,
  pick,
  resetMinutes,
  tables,
  time,
  type Table,
  type Area,
} from './service'
import './styles.css'

type Props = {
  screen: string
  state: string
  direction: string
  tokens: Record<string, string>
  locale: string
  theme: string
  go: (screen: string, state?: string) => void
}

type Translate = (english: string, arabic: string) => string
const areas: Area[] = ['Window', 'Garden', 'Booth']
const arabic: Record<Area, string> = { Window: 'النافذة', Garden: 'الحديقة', Booth: 'المقصورة' }
const names = (t: Translate, table: Table) => t('Table ', 'طاولة ') + table.number
const place = (t: Translate, area: Area) => t(area, arabic[area])
type InstrumentProps = {
  t: Translate
  start: number
  duration: number
  table: Table
  conflict?: number
  choose: (target: Table) => void
  blocked?: (target: Table) => void
}

function Floor({ t, start, duration, table, conflict, choose, blocked }: InstrumentProps) {
  return (
    <div className="floor" dir="ltr" data-id="floor">
      <Architecture />
      {tables.map((row) => {
        const ok = available(row, start, duration, conflict)
        const selected = row.number === table.number
        const title = [
          names(t, row),
          place(t, row.area),
          ok ? t('Available', 'متاحة') : t('Unavailable', 'محجوزة'),
        ].join(', ')
        return (
          <button
            key={row.number}
            className={'seat ' + (ok ? 'free' : 'busy')}
            aria-pressed={selected}
            aria-label={title}
            data-id={'table-' + row.number}
            data-available={ok}
            onClick={() => (ok ? choose(row) : blocked?.(row))}
            style={{ left: (row.x / 350) * 100 + '%', top: (row.y / 328) * 100 + '%' }}
          >
            <Seat round={row.round} />
            <strong>{row.number}</strong>
          </button>
        )
      })}
    </div>
  )
}

function ClockStrip({ t, start, update }: { t: Translate; start: number; update: (n: number) => void }) {
  return (
    <div className="clockStrip" data-id="arrival">
      <div className="spread">
        <b>{t('Arrival', 'الوصول')}</b>
        <strong dir="ltr">{time(start)}</strong>
      </div>
      <input
        type="range"
        step="15"
        min="0"
        max={maxStart}
        value={start}
        dir="ltr"
        aria-label={t('Arrival time', 'وقت الوصول')}
        aria-valuetext={time(start)}
        data-id="time"
        style={{ '--position': (start / maxStart) * 100 + '%' } as CSSProperties}
        onChange={(e) => update(+e.target.value)}
      />
      <div className="spread times" dir="ltr">
        {[0, 15, 30, 45, 60].map((n) => (
          <span key={n} className={start === n ? 'active' : ''}>
            {time(n)}
          </span>
        ))}
      </div>
    </div>
  )
}

function Arrows({ t, start, update }: { t: Translate; start: number; update: (n: number) => void }) {
  return (
    <div className="arrows" dir="ltr">
      <button
        className="icon"
        type="button"
        disabled={start === 0}
        aria-label={t('15 minutes earlier', 'قبل ١٥ دقيقة')}
        onClick={() => update(start - 15)}
        data-id="earlier"
      >
        <ChevronLeft />
      </button>
      <strong data-id="arrival">{time(start)}</strong>
      <button
        className="icon"
        type="button"
        disabled={start === maxStart}
        aria-label={t('15 minutes later', 'بعد ١٥ دقيقة')}
        onClick={() => update(start + 15)}
        data-id="later"
      >
        <ChevronRight />
      </button>
    </div>
  )
}

function Ledger({ t, start, duration, conflict, table, choose, blocked }: InstrumentProps) {
  const span = 150
  const period = (a: number, b: number) => ({
    left: (Math.max(a, 0) / span) * 100 + '%',
    width: ((Math.min(b, span) - Math.max(a, 0)) / span) * 100 + '%',
  })
  return (
    <div className="ledgerViewport" dir="ltr">
      <div className="ledger" data-id="ledger">
        <div className="scale" aria-hidden="true">
          {[0, 30, 60, 90, 120].map((n) => (
            <span key={n}>{time(n)}</span>
          ))}
        </div>
        {tables.map((row) => {
          const ok = available(row, start, duration, conflict)
          const selected = row.number === table.number
          const bookings =
            conflict === row.number
              ? [[0, 150, t('Booked', 'محجوزة')] as [number, number, string]]
              : row.booked
          const title = [
            names(t, row),
            place(t, row.area),
            ok ? t('Available', 'متاحة') : t('Unavailable', 'محجوزة'),
            ...bookings.map(([a, b, label]) => label + ' ' + time(a) + ' – ' + time(b)),
          ].join(', ')
          return (
            <button
              key={row.number}
              className="ledgerRow"
              aria-label={title}
              data-available={ok}
              aria-pressed={selected}
              data-id={'table-' + row.number}
              onClick={() => (ok ? choose(row) : blocked?.(row))}
            >
              <strong>{row.number}</strong>
              <div className="segments" aria-hidden="true">
                <i className="slot" style={period(start, start + duration + resetMinutes)} />
                {bookings
                  .filter(([from, to]) => from < span && to > 0)
                  .map(([from, to, guest]) => (
                    <span className="reservation" key={guest} style={period(from, to)}>
                      {guest}
                    </span>
                  ))}
                {ok && (
                  <span className="opening" style={period(start, start + duration)}>
                    {selected ? <Check size={15} /> : null}
                    {t('Fits', 'تناسب')}
                  </span>
                )}
                {ok && (
                  <i className="clean" style={period(start + duration, start + duration + resetMinutes)} />
                )}
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function App({ screen, direction, locale, theme, tokens, go }: Props) {
  const t: Translate = (en, ar) => (locale === 'ar' ? ar : en)
  const stage = screen.slice(direction.length + 1)
  const [start, setStart] = useState(0)
  const [duration, setDuration] = useState(45)
  const [guest, setGuest] = useState(stage === 'find' ? '' : 'Mira')
  const [preference, prefer] = useState<Area>('Window')
  const [conflict, block] = useState<number | undefined>(
    stage === 'conflict' || stage === 'done' ? 4 : undefined,
  )
  const [selected, select] = useState(stage === 'done' ? 3 : 4)
  const [notice, notify] = useState('')
  const selectedTable = tables.find((row) => row.number === selected)!
  const choices = tables.filter((row) => available(row, start, duration, conflict))
  const table = choices.includes(selectedTable) ? selectedTable : pick(choices, preference)
  const next = nextBooking(table, start)
  const end = start + duration
  const leave = time(end)
  const range = (
    <bdi>
      {time(start)} – {leave}
    </bdi>
  )
  const heading = useRef<HTMLHeadingElement>(null)
  const previous = useRef(stage)
  useEffect(() => {
    if (previous.current === stage) return
    previous.current = stage
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [stage])
  const move = (step: string) => {
    notify('')
    go(direction + '-' + step, 'ready')
  }
  const choose = (row: Table) => {
    select(row.number)
    prefer(row.area)
    notify('')
  }
  const unavailable = (row: Table) => {
    const active = row.booked.find(([from, to]) => start < to && end + resetMinutes > from)
    notify(
      names(t, row) +
        ' · ' +
        (conflict === row.number
          ? t('Just booked online', 'حُجزت للتو عبر الإنترنت')
          : active
            ? t('Reserved', 'محجوزة') + ' ' + time(active[0]) + ' – ' + time(active[1])
            : t('Unavailable', 'محجوزة')),
    )
  }
  const schedule = (newStart: number, newDuration: number) => {
    const free = tables.filter((row) => available(row, newStart, newDuration, conflict))
    const best = pick(free, preference)
    const row = free.includes(table) && table.area === preference ? table : best
    select(row.number)
    setStart(newStart)
    setDuration(newDuration)
    notify(row.number !== table.number ? t('Updated to ', 'تغير الاختيار إلى ') + names(t, row) : '')
  }
  const confirm = () => {
    if (conflict === undefined) {
      block(table.number)
      move('conflict')
    } else move('done')
  }
  const reset = () => {
    block(undefined)
    select(4)
    prefer('Window')
    setStart(0)
    setDuration(45)
    setGuest('')
    move('find')
  }
  const instrument = { t, table, start, duration, conflict, choose, blocked: unavailable }
  const clock = { t, start, update: (offset: number) => schedule(offset, duration) }
  const people = t('4 guests', '٤ ضيوف')
  const stay = duration + ' ' + t('min', 'دقيقة')
  const name = names(t, table)
  const location = place(t, table.area)
  const room = direction === 'room'
  const book = direction === 'book'
  const brand = (
    <header>
      <span className="mark">
        <SeraMark />
        Sera
      </span>
      <span className="date">{t('Friday, 16 July', 'الجمعة، ١٦ يوليو')}</span>
    </header>
  )
  const party = (
    <div className="party">
      <span>
        <Users size={17} />
        {people}
      </span>
      <label>
        <Clock3 size={16} />
        <select
          value={duration}
          onChange={(e) => schedule(start, +e.target.value)}
          aria-label={t('Visit length', 'مدة الزيارة')}
          data-id="duration"
        >
          {[45, 60].map((n) => (
            <option key={n} value={n}>
              {n} {t('min', 'دقيقة')}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
  const details = (
    <div className="summary">
      <div className="spread">
        <div>
          <strong>{name}</strong>
          <span> · {location}</span>
        </div>
        <b>{range}</b>
      </div>
      <small>
        {t('15 min reset until ', 'تجهيز ١٥ دقيقة حتى ')}
        <bdi>{time(end + resetMinutes)}</bdi>
        {next !== undefined && (
          <>
            {' '}
            · {t('Next booking ', 'الحجز التالي ')}
            <bdi>{time(next)}</bdi>
          </>
        )}
      </small>
    </div>
  )
  const back = (
    <button className="back" data-id="back" onClick={() => move('find')}>
      <ArrowLeft size={18} />
      {t('Change table', 'تغيير الطاولة')}
    </button>
  )
  function search() {
    const title = room
      ? t('Dining room', 'قاعة الطعام')
      : book
        ? t('Tonight’s book', 'حجوزات الليلة')
        : t('Where would they like to sit?', 'أين يفضلون الجلوس؟')
    return (
      <>
        {direction === 'match' && <Evening area={table.area} />}
        <div className="content">
          <h1 tabIndex={-1} ref={heading}>
            {title}
          </h1>
          {direction === 'match' && (
            <div className="preferences">
              {areas.map((area, i) => {
                const Icon = [Sun, Sprout, Sofa][i]
                return (
                  <button
                    key={area}
                    data-id={'area-' + area.toLowerCase()}
                    aria-pressed={area === preference}
                    onClick={() => {
                      prefer(area)
                      const best = pick(choices, area)
                      select(best.number)
                      notify(best.area === area ? '' : t('Closest available match', 'أقرب بديل متاح'))
                    }}
                  >
                    <Icon size={18} />
                    {place(t, area)}
                  </button>
                )
              })}
            </div>
          )}
          <div className="spread controls">
            {party}
            {room ? (
              <b className="count">
                {choices.length} {t('open', 'متاحة')}
              </b>
            ) : (
              <Arrows {...clock} />
            )}
          </div>
          {room && (
            <>
              <Floor {...instrument} />
              <div className="legend">
                <span>{t('Selected', 'المختارة')}</span>
                <span>{t('Open', 'متاحة')}</span>
                <span>{t('Booked', 'محجوزة')}</span>
              </div>
              <ClockStrip {...clock} />
            </>
          )}
          {book && (
            <>
              <Ledger {...instrument} />
              <div className="slotBreakdown">
                <div>
                  <bdi>{time(start)}</bdi>
                  <span>{t('Seat four guests', 'جلوس أربعة ضيوف')}</span>
                </div>
                <div>
                  <bdi>{leave}</bdi>
                  <span>{t('Start resetting the table', 'بدء تجهيز الطاولة')}</span>
                </div>
                <div>
                  <bdi>{time(end + resetMinutes)}</bdi>
                  <span>{t('Ready for the next party', 'جاهزة للمجموعة التالية')}</span>
                </div>
              </div>
              <div className="legend">
                <span>{t('Selected', 'المختارة')}</span>
                <span>{t('Fits', 'تناسب')}</span>
                <span>{t('15 min reset', 'تجهيز ١٥ دقيقة')}</span>
                <span>{t('Free time', 'وقت فارغ')}</span>
              </div>
            </>
          )}
          {direction === 'match' && (
            <>
              <div className="spread matchRoll">
                <div>
                  <small>
                    {table.area === preference
                      ? t('Best match', 'الخيار الأنسب')
                      : t('Alternative nearby', 'بديل قريب')}
                  </small>
                  <h2>
                    {name} · {location}
                  </h2>
                </div>
                <button
                  type="button"
                  className="icon"
                  data-id="next"
                  aria-label={t('Next available table', 'الطاولة المتاحة التالية')}
                  onClick={() => choose(choices[(choices.indexOf(table) + 1) % choices.length])}
                >
                  <ChevronRight />
                </button>
              </div>
              <p>
                {range} · {t('15 min reset until ', 'تجهيز ١٥ دقيقة حتى ')}
                <bdi>{time(end + resetMinutes)}</bdi>
              </p>
            </>
          )}
          <div className="bottom">
            {notice && (
              <p role="status" className="note">
                {notice}
              </p>
            )}
            {direction !== 'match' && details}
            <button className="primary" data-id="review" onClick={() => move('review')}>
              {t('Review ', 'مراجعة ') + name}
            </button>
          </div>
        </div>
      </>
    )
  }
  function review() {
    const lost = stage === 'conflict'
    const done = stage === 'done'
    return (
      <section className="content decision">
        {!done && back}
        <div className="seal">{lost ? <AlertCircle /> : done ? <Check /> : <Hourglass />}</div>
        <h1 tabIndex={-1} ref={heading} data-id={stage}>
          {lost
            ? t('Table ' + conflict + ' just booked', 'حُجزت طاولة ' + conflict + ' للتو')
            : done
              ? t('Table reserved', 'تم حجز الطاولة')
              : t('Check the details', 'مراجعة التفاصيل')}
        </h1>
        {lost ? (
          <p>
            {t(
              'An online booking arrived first. Your guest details and time are saved.',
              'سبقك حجز عبر الإنترنت. احتفظنا ببيانات الضيف والوقت.',
            )}
          </p>
        ) : done ? (
          <p>{t('Sample booking only. Nothing was sent.', 'حجز تجريبي فقط. لم يتم إرسال أي شيء.')}</p>
        ) : (
          <p>
            {t(
              'Allow 15 minutes after departure to reset the table.',
              'تحتاج الطاولة إلى ١٥ دقيقة للتجهيز بعد المغادرة.',
            )}
          </p>
        )}
        <dl>
          <div>
            <dt>{t('Party', 'المجموعة')}</dt>
            <dd>{people}</dd>
          </div>
          <div>
            <dt>{t('Time', 'الوقت')}</dt>
            <dd data-id="interval">{range}</dd>
          </div>
          <div>
            <dt>{t('Length', 'المدة')}</dt>
            <dd data-id="stay">{stay}</dd>
          </div>
          {!lost && (
            <div>
              <dt>{name}</dt>
              <dd data-id="area">{location}</dd>
            </div>
          )}
          {!lost && (
            <div>
              <dt>{t('Ready again', 'جاهزة مجددًا')}</dt>
              <dd>
                <bdi>{time(end + resetMinutes)}</bdi>
              </dd>
            </div>
          )}
          {stage !== 'review' && (
            <div>
              <dt>{t('Guest', 'الضيف')}</dt>
              <dd data-id="name" dir="auto">
                {guest.trim() || t('Walk-in', 'دون موعد')}
              </dd>
            </div>
          )}
        </dl>
        {lost && (
          <div className="replacements">
            <h2>{t('Available instead', 'الطاولات البديلة')}</h2>
            {choices.map((alt, i) => (
              <button
                data-id={'alternative-' + i}
                className="alternative"
                key={alt.number}
                onClick={() => {
                  choose(alt)
                  move('review')
                }}
              >
                <b>{names(t, alt)}</b>
                <span>{place(t, alt.area)}</span>
                <ChevronRight size={18} />
              </button>
            ))}
          </div>
        )}
        {stage === 'review' && (
          <label className="field">
            {t('Guest name (optional)', 'اسم الضيف (اختياري)')}
            <input
              data-id="guest"
              dir="auto"
              autoComplete="off"
              maxLength={64}
              placeholder={t('Walk-in', 'دون موعد')}
              value={guest}
              onChange={(e) => setGuest(e.target.value)}
            />
          </label>
        )}
        <div className="bottom">
          {done ? (
            <button className="primary" data-id="restart" onClick={reset}>
              <RotateCcw size={17} />
              {t('Start over', 'بدء من جديد')}
            </button>
          ) : lost ? null : (
            <button className="primary" data-id="confirm" onClick={confirm}>
              {t('Reserve ', 'حجز ') + name}
            </button>
          )}
        </div>
      </section>
    )
  }
  return (
    <main
      data-stage={stage}
      className={direction + ' ' + theme}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      style={
        {
          '--base': tokens.canvas,
          '--accent': tokens.accent,
          '--ink': tokens.ink,
          '--active': tokens.selected,
          '--radius': tokens.radius,
        } as CSSProperties
      }
    >
      {brand}
      {stage === 'find' ? search() : review()}
    </main>
  )
}
