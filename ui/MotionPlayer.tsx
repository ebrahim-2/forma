import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { frames, inputs, layerInput, type Scene } from '../src/motion-scene'
import { sampler } from '../src/motion-sample'

type Props = { scene: Scene }

function useReducedMotion() {
  const query = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), [])
  const [system, update] = useState(query.matches)
  useEffect(() => {
    const read = () => update(query.matches)
    query.addEventListener('change', read)
    return () => query.removeEventListener('change', read)
  }, [query])
  return system
}

export function MotionPlayer({ scene }: Props) {
  const controls = useMemo(() => inputs(scene), [scene])
  const render = useMemo(() => sampler(scene), [scene])
  const length = frames(scene)
  const [positions, setPositions] = useState(() => controls.map(() => 0))
  const [target, setTarget] = useState<number[] | null>(null)
  const [reduced, setReduced] = useState(false)
  const system = useReducedMotion()
  const instant = system || reduced
  const position = useRef(positions)
  const paused = useRef<number[] | null>(null)
  const move = (to: number[]) => {
    position.current = to
    setPositions(to)
  }
  useEffect(() => {
    if (!target) return
    if (instant) {
      move(target)
      setTarget(null)
      return
    }
    const goals = target
    const start = performance.now()
    const from = position.current
    let task = 0
    function advance(time: number) {
      const step = (Math.max(0, time - start) * 0.06) / length
      const next = goals.map((finish, i) => {
        const delta = finish - from[i]
        return Math.abs(delta) <= step ? finish : from[i] + Math.sign(delta) * step
      })
      move(next)
      if (next.every((p, i) => p === goals[i])) setTarget(null)
      else task = requestAnimationFrame(advance)
    }
    task = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(task)
  }, [target, length, instant])

  const scrub = (frame: number) => {
    paused.current = null
    setTarget(null)
    move(controls.map(() => frame / length))
  }
  const atEnd = positions.every((p) => p === 1)
  const current = Math.round(Math.max(...positions) * length)
  const active = target ?? positions
  function play() {
    if (target) {
      paused.current = target
      setTarget(null)
    } else {
      setTarget(paused.current ?? controls.map(() => (atEnd ? 0 : 1)))
      paused.current = null
    }
  }
  function toggle(index: number) {
    paused.current = null
    const next = active.slice()
    next[index] = active[index] >= 0.5 ? 0 : 1
    setTarget(next)
  }
  const label = target ? 'Pause' : atEnd ? 'Reverse' : 'Play'
  return (
    <section className="msPlayer" aria-label="Motion preview">
      <div className="msArt">
        <div className="msInfo">
          <bdi>{scene.name}</bdi>
          <span>
            {scene.width} × {scene.height}
          </span>
        </div>
        <svg aria-label="Vector preview" role="img" viewBox={'0 0 ' + scene.width + ' ' + scene.height}>
          {render(positions).map((l) => {
            const common = {
              fill: l.fill,
              opacity: l.opacity ?? 1,
              pointerEvents: l.opacity === 0 ? 'none' : ('visiblePainted' as const),
              onClick: () => toggle(controls.indexOf(layerInput(scene, l))),
              transform:
                'translate(' +
                l.x +
                ' ' +
                l.y +
                ') rotate(' +
                (l.rotation ?? 0) +
                ') scale(' +
                (l.scaleX ?? 1) +
                ' ' +
                (l.scaleY ?? 1) +
                ')',
            }
            if (l.shape === 'ellipse')
              return <ellipse key={l.name} {...common} rx={l.width / 2} ry={l.height / 2} />
            if (l.shape === 'polygon')
              return <polygon key={l.name} {...common} points={l.points.map((p) => p.join(',')).join(' ')} />
            return (
              <rect
                key={l.name}
                {...common}
                width={l.width}
                height={l.height}
                x={-l.width / 2}
                y={-l.height / 2}
                rx={l.radius ?? 0}
              />
            )
          })}
        </svg>
        <div className="msToggles" role="group" aria-label="Rive inputs">
          {controls.map((name, i) => (
            <button key={name} aria-pressed={active[i] >= 0.5} onClick={() => toggle(i)}>
              <span />
              <bdi>{name}</bdi>
            </button>
          ))}
        </div>
      </div>
      <div className="msTimeline">
        <button className="primary" aria-label={label} onClick={play}>
          {target ? <Pause /> : <Play />}
          {label}
        </button>
        <button aria-label="Reset playback" title="Reset playback" onClick={() => scrub(0)}>
          <RotateCcw />
        </button>
        <input
          type="range"
          aria-label="Scrub all inputs"
          min={0}
          max={length}
          step="1"
          value={current}
          onChange={(e) => scrub(Number(e.target.value))}
        />
        <output>
          {current} / {length}
        </output>
      </div>
      <div className="msFooter">
        <span>SVG preview · 60 fps timeline</span>
        <label>
          <input
            type="checkbox"
            checked={instant}
            disabled={system}
            onChange={(e) => setReduced(e.target.checked)}
          />
          Reduced motion{system && ' · system'}
        </label>
      </div>
    </section>
  )
}
