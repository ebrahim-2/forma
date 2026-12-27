import type { Area } from './service'

export function SeraMark() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" fill="currentColor" aria-hidden>
      {Array.from({ length: 10 }, (_, i) => (
        <ellipse key={i} cx="16" cy="8" rx="2.4" ry="7.5" transform={'rotate(' + i * 36 + ' 16 16)'} />
      ))}
    </svg>
  )
}

function Plant({ x, y, r = 1 }: { x: number; y: number; r?: number }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ') scale(' + r + ')'}>
      <circle r="15" fill="#c9c5ab" />
      <circle r="12" fill="#725636" />
      {Array.from({ length: 8 }, (_, i) => (
        <path
          key={i}
          d="M0 0 Q-12 -12 0 -25 Q11 -14 0 0"
          transform={'rotate(' + i * 45 + ') scale(' + (i % 2 ? 0.84 : 1) + ')'}
          fill={['#406653', '#78966c', '#658862', '#39684f'][i % 4]}
          stroke="#234d38"
          strokeWidth=".5"
        />
      ))}
      <circle r="5" fill="#89a479" />
    </g>
  )
}

export function Architecture() {
  return (
    <svg className="room" viewBox="0 0 350 328" aria-hidden>
      <defs>
        <pattern id="board" patternUnits="userSpaceOnUse" width="19" height="40">
          <path d="M0 0V40 M0 10h9.5 M9.5 0v40 M9.5 30H19" stroke="#dedaca" strokeWidth=".65" fill="none" />
        </pattern>
        <pattern id="tile" patternUnits="userSpaceOnUse" width="12" height="12" patternTransform="rotate(45)">
          <path d="M0 0h6v6H0 M6 6h6v6H6" fill="#dce1d0" />
        </pattern>
      </defs>
      <rect x="4" y="4" width="342" height="320" rx="22" fill="#f5f1e6" />
      <rect x="4" y="4" width="342" height="320" rx="22" fill="url(#board)" />
      <path d="M229 4H324Q346 4 346 26V217H229Z" fill="#f2efdf" />
      <path d="M229 4H324Q346 4 346 26V217H229Z" fill="url(#tile)" />
      <g stroke="#78816e" fill="none" strokeWidth="4">
        <path d="M98 324H27Q4 324 4 301V27Q4 4 27 4H323Q346 4 346 27V301Q346 324 323 324H140" />
        <path d="M14 113H4M346 113H336M14 215H4M346 215H336M228 4V31M228 89V134M228 198V217H346" />
        <path d="M98 323 L98 282 M98 282 A41 41 0 0 1 139 323" strokeWidth="1" />
      </g>
      <g stroke="#718573" fill="#c8e0dc" strokeWidth="1.1">
        {[30, 132, 234].map((y) => (
          <rect key={y} x="1" y={y} width="7" height="65" />
        ))}
        <rect x="28" y="1" width="70" height="7" />
        <rect x="252" y="1" width="70" height="7" />
      </g>
      <g stroke="#997b58" strokeWidth="1.5">
        <path d="M246 303V253Q246 241 258 241H333V258H263V303Z" fill="#cfa978" />
        {[258, 277, 296].map((y) => (
          <circle key={y} cx="234" cy={y} r="6" fill="#f4e2c8" />
        ))}
        {[265, 285, 305].map((x) => (
          <circle key={x} cx={x} cy="229" r="6" fill="#f4e2c8" />
        ))}
      </g>
      <g fill="#d5c39f" stroke="#b39c74">
        <rect x="132" y="11" rx="4" width="84" height="12" />
        <rect x="132" y="305" rx="4" width="84" height="12" />
      </g>
      <g fill="#e8dfca" stroke="#918066" strokeWidth="2">
        <circle cx="118" cy="110" r="9" />
        <circle cx="118" cy="214" r="9" />
      </g>
      <Plant x={24} y={23} r={0.9} />
      <Plant x={116} y={110} r={0.8} />
      <Plant x={117} y={214} r={0.73} />
      <Plant x={322} y={23} r={0.93} />
      <Plant x={327} y={201} r={0.87} />
      <Plant x={21} y={307} r={0.69} />
      <Plant x={317} y={299} />
    </svg>
  )
}

export function Seat({ round }: { round?: boolean }) {
  return (
    <svg viewBox="0 0 80 80" aria-hidden>
      {[0, 90, 180, 270].map((angle) => (
        <g key={angle} transform={'rotate(' + angle + ' 40 40)'}>
          <rect x="29" y="3" width="22" height="13" rx="6" fill="var(--chair)" stroke="var(--rim)" />
          <path d="M30 9q1-5 6-5h8q5 0 6 5" fill="none" stroke="var(--rim)" strokeWidth="2" />
        </g>
      ))}
      <rect
        x="14"
        y="14"
        width="52"
        height="52"
        rx={round ? 26 : 9}
        fill="var(--top)"
        stroke="var(--rim)"
        strokeWidth="1.6"
      />
    </svg>
  )
}

// The three illustrations share a window, but reveal different landmarks and seating details.
export function Evening({ area }: { area: Area }) {
  const garden = area === 'Garden'
  const booth = area === 'Booth'
  const light = garden ? '#ffd37c' : booth ? '#fc9480' : '#ffc284'
  const mid = garden ? '#e89068' : booth ? '#e85f6c' : '#fc7955'
  const deep = garden ? '#143b41' : booth ? '#501e3b' : '#2e1939'
  return (
    <svg key={area} className="evening" viewBox="0 0 390 300" aria-hidden>
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#74447e" />
          <stop stopColor={mid} offset=".55" />
          <stop stopColor={light} offset="1" />
        </linearGradient>
        <linearGradient id="cloth" x2="0" y2="1">
          <stop stopColor="#e55c4f" />
          <stop stopColor="#8d3046" offset="1" />
        </linearGradient>
        <pattern id="stars" patternUnits="userSpaceOnUse" width="74" height="80">
          <circle cx="26" cy="19" r="1" fill="#ffeed0" />
          <circle cx="11" cy="59" r=".7" fill="#ffeed0" />
          <path d="M58 30v8m-4-4h8" stroke="#ffeed0" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="390" height="300" fill="url(#sky)" />
      <rect width="390" height="115" fill="url(#stars)" />
      <circle cx="241" cy="122" r="37" fill="#fff0ad" />
      <path d="M0 130Q44 94 97 119T177 140Q208 111 241 148Q293 96 390 110V210H0" fill="#b74d60" />
      <path d="M0 157L45 147Q91 124 129 143T196 153Q216 152 245 163Q310 106 390 136V211H0" fill="#743657" />
      <g fill="#7e3251">
        {[103, 121, 142, 152, 163, 176, 187, 198, 278, 301].map((x, i) => (
          <g key={x} transform={'translate(' + x + ' ' + (130 + (i % 3) * 6) + ')'}>
            <rect width="11" height="37" />
            <path d="M-2 1l8-6 7 6" />
            <path d="M3 6h2v4H3 M7 6h2v4H7" fill="#ffbc81" />
          </g>
        ))}
      </g>
      <path d="M0 165H390V234H0" fill={garden ? '#48725b' : '#d35657'} />
      <path
        d="M75 173h76m15 2h12m8 0h44m-92 7h70m18-14h36m-49 4h70m-31 6h28m-76 6h48m3 0h20m-91 6h66"
        stroke={light}
        strokeWidth="2.5"
      />
      <path
        d="M78 188H350M78 192H350M114 189V238M157 189V238M200 189V238M243 189V238M286 189V238"
        stroke={deep}
        strokeWidth="3"
      />
      <path d="M0 0H390V300H306V128A111 111 0 0 0 84 128V300H0" fill={deep} />
      <path
        d="M69 265V128A126 126 0 0 1 321 128V260M76 265V128A119 119 0 0 1 314 128V260"
        stroke="#a85c66"
        strokeWidth="2"
        fill="none"
      />
      <path d="M0 174H71L85 217V300H0 M390 174H319L305 217V300H390" fill="#95344c" />
      {booth && <path d="M0 202Q195 172 390 202V300H0" fill="#982c4e" stroke={light} strokeWidth="5" />}
      {[38, 123, 269, 352].map((x, i) => {
        const y = [94, 63, 54, 109][i]
        return (
          <g key={x} transform={'translate(' + x + ' ' + y + ')'}>
            <path d="M0 0V-130" stroke={light} strokeWidth="1.6" />
            <circle cy="12" r="16" fill="#fff1ba" />
            <path
              d="M-24 11Q-21-7-8-8V-15H8V-8Q21-7 24 11Z"
              fill="#de6b54"
              stroke={light}
              strokeWidth="1.5"
            />
          </g>
        )
      })}
      {[0, 390].map((x) => (
        <g key={x} transform={'translate(' + x + ' 0) scale(' + (x ? -1 : 1) + ' 1)'}>
          <path
            d="M22 250V229Q22 207 39 207H71Q98 207 98 240V300"
            stroke={deep}
            strokeWidth="13"
            fill="none"
          />
          <path d="M39 235V300M50 225V300M61 225V300M72 225V300" stroke={deep} strokeWidth="5" />
          <g transform={'translate(19 247) scale(' + (garden ? 1.45 : 1) + ')'}>
            {[-36, -12, 16, 39, 68].map((deg, i) => (
              <path
                key={deg}
                transform={'rotate(' + deg + ') scale(' + (i % 2 ? 0.72 : 1) + ')'}
                d="M0 0Q-46-85 0-128Q43-89 0 0"
                fill={i % 2 ? '#306361' : '#193f46'}
                stroke="#426d64"
                strokeWidth="2"
              />
            ))}
            <path d="M0 0V-107M0 0L61-70M0 0L84-32" stroke="#7e9e75" strokeWidth="1.5" fill="none" />
          </g>
        </g>
      ))}
      <path d="M92 244Q195 212 298 244L336 300H56Z" fill="url(#cloth)" />
      <ellipse cx="195" cy="245" rx="103" ry="15" fill={light} />
      <path
        d="M105 252L86 300M128 255L119 300M154 258L150 300M194 259V300M235 258L245 300M267 255L283 300M287 252L310 300"
        stroke="#a93a44"
        strokeWidth="3"
      />
      {[136, 254].map((x) => (
        <g key={x} transform={'translate(' + x + ' 214)'}>
          <ellipse cy="30" rx="23" ry="4" fill="#fff0db" />
          <path d="M-8 25H8M0 25V9Q12 9 8-11H-8Q-12 9 0 9" stroke="#ffefd0" fill="none" strokeWidth="2" />
          <path d="M-6-3H6Q6 8 0 8Q-6 8-6-3" fill="#a42752" />
        </g>
      ))}
      <path d="M190 229L175 188M195 220L203 182M200 228L216 197" stroke="#173e42" strokeWidth="3" />
      <path
        d="M185 202Q170 207 165 193Q178 194 185 202M195 213Q221 220 219 204Q204 201 195 213"
        fill="#336451"
      />
      <circle cx="174" cy="186" r="8" fill="#fe8c4b" />
      <circle cx="204" cy="180" r="9" fill="#ffd18a" />
      <circle cx="216" cy="193" r="8" fill="#ff9b55" />
      <path d="M183 212H207Q204 222 212 230Q216 246 195 246Q174 246 178 230Q186 222 183 212" fill="#35566a" />
      <path d="M180 232H210M184 223H206" stroke="#74aab3" strokeWidth="3" />
    </svg>
  )
}
