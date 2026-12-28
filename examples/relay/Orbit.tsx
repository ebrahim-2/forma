// Schematic shorelines in longitude / latitude. The viewer looks down over the Atlantic.
const shores = [
  '-81,25 -83,28 -83,30 -89,30 -90,29 -92,30 -96,29 -98,26 -96,20 -92,18 -90,21 -87,22 -88,18 -86,16 -84,16 -83,11 -79,9 -77,9 -78,7 -85,10 -89,14 -94,16 -100,17 -106,23 -113,28 -109,23 -115,30 -118,33 -124,43 -124,49 -130,55 -144,60 -153,70 -128,73 -108,72 -90,68 -90,62 -94,57 -88,55 -81,52 -78,55 -79,61 -74,62 -69,58 -65,60 -61,56 -59,51 -68,49 -65,47 -61,47 -60,45 -66,44 -64,45 -69,44 -71,42 -74,40 -75,37 -77,35 -81,31 -80,26',
  '-55,51 -53,48 -56,47 -60,49 -58,51',
  '-73,79 -58,82 -31,83 -17,80 -20,75 -23,71 -31,68 -40,65 -42,60 -48,61 -54,66 -52,70 -57,75',
  '-24,66 -17,66 -14,65 -20,63 -25,65',
  '-83,22 -79,22 -74,20 -78,20 -81,21 -84,22',
  '-74,19 -70,20 -68,19 -72,18',
  '-78,8 -76,10 -72,12 -72,10 -69,12 -62,10 -60,8 -53,5 -50,1 -52,0 -47,-1 -41,-3 -35,-6 -35,-10 -38,-13 -39,-18 -42,-22 -48,-25 -50,-30 -55,-35 -58,-36 -62,-40 -65,-42 -65,-46 -69,-51 -66,-54 -72,-53 -75,-49 -74,-43 -72,-38 -72,-33 -70,-25 -71,-19 -76,-15 -78,-9 -81,-5 -79,-1 -77,4',
  '-17,14 -16,22 -11,26 -9,32 -6,36 -1,35 6,37 11,37 10,34 18,31 20,33 28,31 32,31 35,25 37,22 42,12 48,11 50,9 45,4 42,0 40,-7 40,-15 34,-20 35,-25 31,-30 26,-34 20,-35 17,-30 13,-22 12,-14 13,-7 9,1 8,4 4,6 0,5 -8,5 -14,10',
  '-10,37 -9,43 -2,44 -5,48 1,50 7,53 13,54 21,56 28,60 22,63 14,57 6,58 5,62 15,66 25,71 44,68 61,69 75,65 69,55 64,45 60,36 52,33 48,29 44,30 35,34 33,37 29,36 25,40 24,37 19,41 14,45 14,42 18,40 17,39 11,43 7,44 4,43 0,40 -4,36',
  '-6,50 -3,53 -5,56 -4,59 -1,58 0,54 2,52 1,51',
  '-11,52 -10,54 -7,55 -6,52',
  '34,31 43,31 51,24 55,25 52,16 44,13 39,20',
]
const degree = Math.PI / 180
const tilt = 24 * degree
const radius = 235
function project(longitude, latitude) {
  const phi = latitude * degree
  const theta = (longitude + 25) * degree
  const x = radius * Math.cos(phi) * Math.sin(theta)
  const y = radius * (Math.cos(phi) * Math.cos(theta) * Math.sin(tilt) - Math.sin(phi) * Math.cos(tilt))
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10]
}
const land = shores.map((outline) => 'M' + outline.split(' ').map((pair) => {
  const [lon, lat] = pair.split(',').map(Number)
  return project(lon, lat).join(',')
}).join('L') + 'Z').join(' ')
const grid = Array.from({ length: 13 }, (_, line) => {
  const angle = (line - 6) * 15
  function arc(longitude) {
    return 'M' + Array.from({ length: 121 }, (_, index) => {
      const step = index * 1.5 - 90
      return longitude ? project(angle - 25, step) : project(step - 25, angle)
    }).join('L')
  }
  return arc(true) + arc(false)
}).join(' ')

const stars = Array.from({ length: 870 }, (_, i) => {
  const x = (Math.sin(1762 * i) * 44316) % 440
  const y = (Math.sin(331 * i) * 81362) % 309
  return 'M' + Math.round(x) + ',' + Math.round(y) + 'h.1'
}).join(' ')
const ticks = Array.from({ length: 180 }, (_, i) => {
  const a = i * Math.PI / 90
  const point = (r) => [Math.round(r * Math.cos(a)), Math.round(r * Math.sin(a))]
  return 'M' + point(255) + 'L' + point(i % 5 ? 258 : 265)
}).join(' ')

const [x, y] = project(-80, 28)
const flight = 'M' + [x, y] + ' C-9,-205 228,-217 311,-174 S312,-89 227,-32'
export default function Orbit({ hold }) {
  const signal = hold ? '#ffc377' : '#75ecfd'
  return (
    <svg className="orbit" data-id="globe" aria-hidden="true" viewBox="-440 -309 880 618">
      <defs>
        <radialGradient id="sea" cx=".73" cy=".77" r=".86">
          <stop stopColor="#04070b" />
          <stop offset=".46" stopColor="#060f19" />
          <stop offset=".77" stopColor="#112b42" />
          <stop offset=".9" stopColor="#235273" />
          <stop offset="1" stopColor="#679ec8" />
        </radialGradient>
        <linearGradient id="rim" x1=".15" x2=".67" y1=".04" y2=".82">
          <stop stopColor="#ccf7ff" /><stop offset=".5" stopColor="#51b4eb" />
          <stop offset="1" stopColor="#0f1a23" />
        </linearGradient>
        <radialGradient id="air">
          <stop offset=".65" stopColor="#00abff" stopOpacity=".23" />
          <stop offset="1" stopColor="#087ed5" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="flare">
          <stop stopColor="white" /><stop offset=".08" stopColor="#c2edff" stopOpacity=".95" />
          <stop offset=".22" stopColor="#7ed3ff" stopOpacity=".44" />
          <stop offset="1" stopColor="#4eb6ff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="shade" x1="0" y1=".4" x2="1" y2=".6">
          <stop stopColor="#112c49" stopOpacity=".15" /><stop offset="1" stopColor="#01040a" stopOpacity=".94" />
        </linearGradient>
        <pattern id="dots" width="3.65" height="3.65" patternUnits="userSpaceOnUse">
          <circle cx="1.8" cy="1.8" r="1.08" fill="#9ecbe0" />
        </pattern>
        <clipPath id="earth"><circle r={radius} /></clipPath>
      </defs>
      <path d={stars} stroke="#c8def6" opacity=".5" strokeWidth="1.1" strokeLinecap="round" />
      <g fill="none" stroke="#7b9db4" strokeWidth=".8">
        <path d={ticks} opacity=".55" />
        <circle r="292" strokeDasharray="1 6" opacity=".52" />
        <ellipse rx="397" ry="115" transform="rotate(-18)" opacity=".65" />
        <ellipse rx="340" ry="199" transform="rotate(40)" strokeDasharray="3 8" opacity=".55" />
        <ellipse rx="363" ry="128" transform="rotate(-34)" opacity=".36" />
      </g>
      <circle cx="-21" cy="-31" r="310" fill="url(#air)" />
      <circle r={radius} fill="url(#sea)" />
      <g clipPath="url(#earth)">
        <path d={land} fill="#4682ab" opacity=".45" />
        <path d={land} fill="url(#dots)" />
        <path d={grid} stroke="#7dabbf" strokeWidth=".6" fill="none" opacity=".48" />
        <circle r={radius} fill="url(#shade)" />
      </g>
      <circle r={radius} stroke="url(#rim)" strokeWidth="1.5" fill="none" />
      <g transform="translate(-141 -188)">
        <circle r="68" fill="url(#flare)" />
        <ellipse rx="145" ry="5" transform="rotate(12)" fill="url(#flare)" />
      </g>
      <path d="M-378 126 C-290 243 100 115 325 -46" fill="none" stroke="#86b4cc" opacity=".65" />
      <path d="M-293 216 Q23 121 183 -157" fill="none" stroke="#6189a4" opacity=".55" strokeDasharray="2 6" />
      <path d={flight} fill="none" stroke={signal} strokeWidth="9" opacity=".07" />
      <path d={flight} fill="none" stroke={signal} strokeWidth="2.25" strokeDasharray={hold ? '6 5' : undefined} />
      <g transform={'translate(' + x + ' ' + y + ')'}>
        <path d="M0 0 -52 50 H-174" fill="none" stroke={signal} />
        <circle r="22" fill={signal} opacity=".17" />
        <circle r="11" fill="#021622" stroke={signal} strokeWidth="1.6" />
        <circle r="5" fill={signal} />
        <text x="-174" y="40" fill="#d9f7ff">CAPE 04</text>
      </g>
      <g transform="translate(150 -194)">
        <circle r="12" fill="#061421" stroke={signal} strokeWidth="1.5" />
        <path d="M6 0 -5 -5 -3 0 -5 5Z" fill={signal} />
        <path d="M11 -7 52 -49 H133" stroke={signal} fill="none" />
        <text x="54" y="-60" fill="#c9f3ff">LEO</text>
        <text x="54" y="-29" fill="#a7b4c1">540 KM</text>
      </g>
      <g fill="#ffc377"><circle cx="-274" cy="165" r="3" /><circle cx="292" cy="-202" r="3" /></g>
      <path d="M-300 -198h17m-8 -8v17M289 163h17m-8 -8v17M-172 237h17m-8 -8v17" stroke="white" opacity=".7" />
    </svg>
  )
}
