import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateKit } from './assets-kit.ts'
import type { Candidate } from './studies.ts'
import type { Files, Project } from './types.ts'

// Only generated, validated kit output is exposed to the compiler. Reference
// pixels are never included in the virtual project or the exported art.
export function makeArt(
  project: Project,
  revision: string,
  direction: string,
  art: Candidate['art'],
  scratch: string,
) {
  const files: Files = {}
  const css: string[] = []
  if (art?.kit) {
    const folder = join(scratch, 'brand')
    generateKit(project, revision, direction, art.kit, folder)
    function collect(dir: string) {
      for (const child of readdirSync(join(folder, dir), { withFileTypes: true })) {
        const path = dir ? dir + '/' + child.name : child.name
        if (child.isDirectory()) collect(path)
        else files['brand/' + path] = readFileSync(join(folder, path))
      }
    }
    collect('')
    css.push('@import "./brand/kit/brand.css";')
  }
  if (art?.photo) {
    const [x, y] = art.photo.focus
    css.push(`.study-photo { object-fit: cover; object-position: ${x * 100}% ${y * 100}%; }`)
    files['framing.svg'] = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270">
<rect width="480" height="270" fill="#223039"/>
<path stroke="#66757c" fill="none" d="M160 0v270M320 0v270M0 90h480M0 180h480"/>
<g transform="translate(${480 * x} ${270 * y})">
<circle fill="none" stroke="#bcf4af" stroke-width="2" r="22"/>
<path stroke="#bcf4af" stroke-width="2" d="M-8 0h16M0 -8v16"/></g></svg>\n`)
  }
  if (art?.motion) {
    const { from, durationMs, ease } = art.motion
    css.push(`@media (prefers-reduced-motion: no-preference) {
  @keyframes study-enter {
    from { opacity: 0; translate: ${from[0]}px ${from[1]}px; }
    to { opacity: 1; translate: 0 0; }
  }
  .study-enter { animation: study-enter ${durationMs}ms cubic-bezier(${ease.join(', ')}) both; }
}`)
  }
  if (css.length) files['art.css'] = Buffer.from(css.join('\n') + '\n')
  return files
}
