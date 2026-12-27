import { BookOpen, Feather, Check, MapPin } from 'lucide-react'

// The surrounding page, choices and transitions belong to FDL. The plate
// needs its own vector geometry for the beak, feathers and scribbled water.
export default function Plate({ values, params }) {
  const icons = { book: BookOpen, mark: Feather, check: Check, pin: MapPin }
  const Icon = icons[params.icon]
  if (Icon) return <Icon size={params.size} strokeWidth={1.7} aria-hidden="true" />
  const robin = values.species === 'European robin'
  const wing = robin ? '#66563d' : '#174957'
  const crown = robin ? '#8c7452' : '#196c75'
  const bright = robin ? '#cead76' : '#47b3b4'
  const gold = robin ? '#c95227' : '#ce6027'
  const wash = robin ? '#eee2be' : '#eeae50'
  return (
    <svg
      viewBox="0 0 420 374"
      width="100%"
      height="100%"
      role="img"
      aria-label={values.species + ' perched above the water'}
    >
      <defs>
        <pattern id="ink" width="5" height="5" patternUnits="userSpaceOnUse">
          <path d="M0 5 5 0" stroke="#123f3f" strokeWidth=".7" opacity=".27" />
        </pattern>
        <pattern id="sky" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 4H6" stroke="#fffaf0" strokeWidth="1" opacity=".3" />
        </pattern>
      </defs>
      <circle cx="217" cy="160" r="139" fill={robin ? '#efd99c' : '#dfdcb4'} />
      <circle cx="217" cy="160" r="139" fill="url(#sky)" />
      <path d="M93 220q54 -26 108 -8t145 -5q-10 38 -37 58t-77 33q-46 5 -96 -26t-43 -52" fill="#c1d0be" />
      <g fill="none" stroke="#697f6d" strokeLinecap="round" opacity=".7">
        {Array.from({ length: 11 }, (_, i) => (
          <path
            key={i}
            d={
              'M' + (82 + i * 5) + ' ' + (213 + i * 6) + 'q20 -1 45 0t40 0m55 0h' + (100 - i * 11) + 'm8 0h14'
            }
          />
        ))}
      </g>
      <g fill="none" stroke="#475e43" strokeWidth="1.6">
        <path d="M75 305Q78 162 17 86M83 299Q69 195 101 107M106 303Q77 179 46 145M325 293Q340 241 399 194M358 255Q379 210 375 160" />
      </g>
      <g fill="#617b5d">
        <path d="M72 263Q34 237 14 168Q56 195 72 263M81 276Q80 227 126 180Q99 227 81 276M74 214Q49 152 63 98Q77 150 74 214M344 266Q361 234 414 240Q385 258 344 266M361 245Q338 218 363 178Q353 218 361 245M371 213Q373 158 407 141Q381 176 371 213" />
      </g>
      <g fill="#986138">
        <rect x="15" y="54" height="60" width="8" rx="4" transform="rotate(-29 19 84)" />
        <rect x="99" y="73" height="49" width="7" rx="4" transform="rotate(11 102 97)" />
      </g>
      <path
        fill="#4d4633"
        d="M40 319Q88 310 145 309Q198 306 230 292L304 274L361 253L383 252L353 266L338 273L348 277L304 285L255 302L231 305L163 321L106 321L55 325Z"
      />
      <path fill="#bc905e" d="M75 316L161 310L246 292L315 274L334 270L310 281L245 299L158 314Z" />
      <path fill="#463926" d="M286 284L279 254L282 248L298 280M119 316L94 341L98 342L140 314" />
      <path stroke="#a6441d" strokeWidth="6" fill="none" d="M199 269L210 302M218 269L230 296" />
      <path
        stroke="#b45429"
        fill="none"
        strokeWidth="4"
        strokeLinecap="round"
        d="M199 310Q207 297 221 303L224 309M218 306Q229 290 240 298L242 303"
      />
      <path
        fill={wing}
        d={robin ? 'M147 200L68 357L148 293L194 224Z' : 'M137 194L102 324L150 293L184 204Z'}
      />
      <path fill={crown} d="M184 103Q119 136 115 256Q109 272 110 284L184 267L235 156Z" />
      <path fill={wash} d="M221 101Q281 135 274 200C267 252 233 289 175 289L136 274L192 142Z" />
      <path
        fill={gold}
        d="M205 119Q274 138 274 186Q251 238 202 229L185 268Q180 279 155 285L140 274L169 164Z"
      />
      <path fill="url(#ink)" d="M138 275L177 289Q241 289 265 232Q226 255 205 251L166 185Z" />
      <path
        fill={crown}
        d="M134 124Q157 46 213 47Q267 48 275 95Q256 110 242 151Q203 127 164 126L141 141L146 123Z"
      />
      <path fill={wing} d="M134 124Q204 83 267 84L276 102L218 122L187 132L171 122L143 139L149 121Z" />
      <path
        fill={robin ? gold : '#fff0ca'}
        d="M233 115Q254 105 265 117Q260 141 247 160L215 140L170 137L194 122L206 122Z"
      />
      <path fill={gold} d="M196 100L249 87L263 92L257 108L213 125L184 128L204 113L177 118Z" />
      <path
        fill="#273636"
        d={robin ? 'M263 91L313 107L259 113Z' : 'M258 89L398 119L361 118L258 109L230 107Z'}
      />
      <path fill="#c87643" d={robin ? 'M261 106L310 107L258 112Z' : 'M260 104L388 118L259 114L238 106Z'} />
      <path fill={bright} d="M142 139Q119 160 107 243L136 205L182 148Z" />
      <path
        fill={wing}
        d="M214 180Q217 135 177 139Q142 140 129 204L103 298Q161 280 198 233Q215 211 214 180"
      />
      <path fill={crown} d="M210 171Q199 128 164 144Q137 159 137 211L125 243Q161 249 199 209Z" />
      <path fill={bright} d="M207 163Q189 124 152 152L130 190Q157 163 207 163" />
      <g fill="none" stroke={bright} strokeWidth="1.5" opacity=".7">
        {Array.from({ length: 8 }, (_, i) => (
          <path
            key={i}
            d={
              'M' +
              (132 + i * 10) +
              ' ' +
              (215 - i) +
              ' Q' +
              (127 + i * 9) +
              ' ' +
              (249 - i * 2) +
              ' ' +
              (107 + i * 8) +
              ' ' +
              (292 - i * 6)
            }
          />
        ))}
      </g>
      {!robin && (
        <g fill="#8fd3c8">
          {Array.from({ length: 29 }, (_, i) => (
            <ellipse
              key={i}
              cx={164 + (i % 10) * 9 - Math.floor(i / 10) * 4}
              cy={66 + ((i % 10) - 5) ** 2 * 0.7 + Math.floor(i / 10) * 9}
              rx="3"
              ry="1.5"
            />
          ))}
          {Array.from({ length: 24 }, (_, i) => (
            <ellipse
              key={i}
              cx={153 + (i % 6) * 9 - Math.floor(i / 6) * 4}
              cy={173 + (i % 6) * -1 + Math.floor(i / 6) * 10}
              rx="2.8"
              ry="1.7"
            />
          ))}
        </g>
      )}
      <path fill={wing} d="M213 95Q227 84 258 86L268 98L228 106Z" />
      <circle cx="241" cy="94" r={robin ? 12 : 10} stroke="#fae6b9" strokeWidth="2" fill="#142120" />
      <circle cx="244" cy="91" r="2.8" fill="#fff" />
    </svg>
  )
}
