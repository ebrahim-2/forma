import { useState } from 'react'
import {
  ArrowRight,
  ArrowLeft,
  Check,
  Clock3,
  MountainSnow,
  Route,
  Sunrise,
  Sunset,
  Trees,
  Users,
} from 'lucide-react'
import valley from './valley.svg'
import lake from './lake.svg'
import './trail.css'

const trails = [
  {
    name: 'Valley Falls',
    art: valley,
    time: '8:30 AM',
    length: '3.8 mi',
    lengthLabel: '2 hours',
    difficulty: 'Moderate',
    light: 'Morning',
    icon: Sunrise,
    story: 'Follow the river into a cathedral of granite. Catch the first light on the falls.',
  },
  {
    name: 'Tenaya Lake',
    art: lake,
    time: '4:00 PM',
    length: '2.1 mi',
    lengthLabel: '90 min',
    difficulty: 'Easy',
    light: 'Dusk',
    icon: Sunset,
    story: 'Wind through the pines to the quiet north shore. Watch the mountains turn blue.',
  },
]
type View = { screen: string; state: string; theme: string; go: (id: string, state: string) => void }

function MapArt({ route }: { route: number }) {
  const path = route ? 'M73 206 Q95 120 154 155 T229 109 T294 75' : 'M73 206 Q115 205 139 128 T85 63'
  const x = route ? 294 : 85,
    y = route ? 75 : 63
  return (
    <svg
      viewBox="0 0 350 250"
      className="map"
      role="img"
      aria-label={'Illustrated route to ' + trails[route].name}
    >
      <path fill="#cadabd" d="M0 0h350v250H0z" />
      <path
        d="M-10 133Q44 144 80 108T140 36L193 -8H-10ZM389 145Q253 118 231 194T111 276H389Z"
        fill="#9fc19f"
      />
      {Array.from({ length: 21 }, (_, i) => (
        <g key={i} fill="none" stroke="#587953" strokeOpacity=".42" strokeWidth=".7">
          <path
            d="M-10 126Q49 137 77 107T136 35L185 -10"
            transform={'translate(' + i * 7 + ' ' + i * 8 + ')'}
          />
          <ellipse cx="318" cy="216" rx={10 + i * 7} ry={7 + i * 5} transform="rotate(-32 318 216)" />
        </g>
      ))}
      <path d="M357 43C260 9 305 104 236 54S114 38 155 67 212 132 281 105 300 128 354 111" fill="#75b5c5" />
      <path d="M286 83Q316 131 254 137T170 202T108 243T-3 217" stroke="#75b5c5" strokeWidth="5" fill="none" />
      <path d={path} stroke="#fff8da" strokeWidth="9" fill="none" />
      <path d={path} stroke="#a83910" strokeWidth="4" strokeDasharray="7 3" fill="none" />
      <circle cx="73" cy="206" r="7" fill="#123f32" stroke="#fff" strokeWidth="3" />
      <circle cx={x} cy={y} r="10" fill="#a83910" stroke="#fff" strokeWidth="3" />
      <g fill="#152d25" fontFamily="Manrope" fontWeight="800" fontSize="12">
        <text x="21" y="234">
          Trailhead
        </text>
        <text x="43" y="41">
          Valley Falls
        </text>
        <text x="230" y="48">
          Tenaya Lake
        </text>
      </g>
    </svg>
  )
}

export default function Meridian({ screen, state, go, theme }: View) {
  const [index, select] = useState(0)
  const trail = trails[index]
  const next = (s: string) => go(screen, s)
  const full = state === 'full',
    booked = state === 'pass',
    browse = state === 'start'
  const map = screen === 'map-trail',
    schedule = screen === 'sun-trail'
  const Icon = trail.icon
  return (
    <main data-theme={theme} data-id={state} className={map ? 'atlas' : schedule ? 'times' : 'journal'}>
      <header>
        <MountainSnow strokeWidth={1.8} size={28} aria-hidden="true" />
        <b>Meridian</b>
        <span>Yosemite</span>
      </header>
      {browse ? (
        <>
          {map ? (
            <>
              <h1>Pick your path</h1>
              <MapArt route={index} />
              <div className="choices">
                {trails.map((t, i) => (
                  <button
                    key={t.name}
                    data-id={'trail-' + i}
                    aria-pressed={i === index}
                    onClick={() => select(i)}
                  >
                    <img src={t.art} alt="" />
                    <span>
                      <b>{t.name}</b>
                      <small>
                        {t.length} · {t.difficulty}
                      </small>
                    </span>
                    <i>{i === index && <Check size={15} />}</i>
                  </button>
                ))}
              </div>
              <div className="detail">
                <Clock3 size={17} />
                {trail.time} departure · {trail.lengthLabel}
              </div>
            </>
          ) : schedule ? (
            <>
              <h1>Chase the light</h1>
              <p>Two guided walks, a day apart in feeling.</p>
              <div className="timeline">
                {trails.map((t, i) => (
                  <button
                    key={t.name}
                    data-id={'trail-' + i}
                    aria-pressed={i === index}
                    onClick={() => select(i)}
                  >
                    <img src={t.art} alt="" />
                    <span>
                      <t.icon size={20} />
                      {t.time}
                      <i>{i === index && <Check size={15} />}</i>
                    </span>
                    <b>{t.name}</b>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="poster">
                <img
                  src={trail.art}
                  alt={index ? 'Blue hour over an alpine lake' : 'Sunlit falls between two cliffs'}
                />
                <span>
                  <Icon size={17} />
                  {trail.light} walk
                </span>
              </div>
              <div className="switcher">
                {trails.map((t, i) => (
                  <button
                    data-id={'trail-' + i}
                    key={t.name}
                    aria-pressed={i === index}
                    onClick={() => select(i)}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
              <h1>{trail.name}</h1>
              <p>{trail.story}</p>
              <div className="stats">
                <span>
                  <Route />
                  {trail.length}
                </span>
                <span>
                  <Clock3 />
                  {trail.lengthLabel}
                </span>
                <span>
                  <Trees />
                  {trail.difficulty}
                </span>
              </div>
            </>
          )}
          <button className="next" data-id="dates" onClick={() => next('full')}>
            Choose a date <ArrowRight />
          </button>
        </>
      ) : booked ? (
        <>
          <div className="pass">
            <img src={trail.art} alt="" />
            <section>
              <div className="detail">
                <Check /> Walk reserved
              </div>
              <h1>{trail.name}</h1>
              <p>Sunday, October 18 · {trail.time}</p>
              <p>2 hikers · {trail.lengthLabel}</p>
            </section>
            <footer>
              <b>MER &nbsp;/&nbsp; 018</b>
              <span>Sample pass</span>
            </footer>
          </div>
          <button className="next" data-id="restart" onClick={() => next('start')}>
            Explore again <ArrowRight />
          </button>
        </>
      ) : (
        <>
          <button className="back" data-id="back" onClick={() => next('start')}>
            <ArrowLeft size={18} /> Change walk
          </button>
          <img className="strip" src={trail.art} alt="" />
          <h1>{trail.name}</h1>
          <div className="detail">
            <Users size={17} />2 hikers · {trail.time} · {trail.lengthLabel}
          </div>
          <h2>October</h2>
          <div className="dates">
            {['Sat 17', 'Sun 18'].map((d, i) => (
              <button
                key={d}
                data-id={'day-' + i}
                aria-pressed={full === !i}
                onClick={() => next(i ? 'ready' : 'full')}
              >
                <b>{d}</b>
                <small>{i ? '4 spots' : 'Full'}</small>
              </button>
            ))}
          </div>
          <p className="note" role="status">
            {full
              ? 'Saturday is full. Two of you can still join on Sunday at the same time.'
              : 'Sunday at ' + trail.time + ' for two. This practice booking stays on this device.'}
          </p>
          <button className="next" data-id="confirm" onClick={() => next(full ? 'ready' : 'pass')}>
            {full ? 'Switch to Sunday' : 'Reserve sample walk'} <ArrowRight />
          </button>
        </>
      )}
    </main>
  )
}
