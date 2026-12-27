import { z } from 'zod'
import { briefContext, intentSchema, slug, sourceFrom, text } from './validate.ts'
import type { Project } from './types.ts'

export const briefInput = {
  ...briefContext,
  id: slug,
  name: text,
  role: text,
  task: text,
  mode: intentSchema.shape.mode.optional(),
  platforms: text.optional(),
}

// This is a reviewable task brief. The actual product and its interactions
// still have to be designed, so no visual recommendation is attached.
const entry = `import project from './project.json'
import './brief.css'
export default function Brief(){
  const {audience,questions}=project.product
  return <main data-id="brief">
    <header>{project.name} · Working brief</header>
    <h1 data-id="task">{project.brief}</h1>
    <p>For {audience}</p>
    {project.product.baseline && <p>Starting point · <bdi>{project.product.baseline}</bdi></p>}
    {project.product.focus && <p>Change only · <bdi>{project.product.focus}</bdi></p>}
    {project.product.preserve?.length > 0 && <section><h2>Keep intact</h2>
      <ul>{project.product.preserve.map(item => <li key={item} dir="auto">{item}</li>)}</ul></section>}
    <h2>Before drawing</h2>
    <ol>{questions.map((q,i)=><li key={i} data-id={'question-'+i}>{q}</li>)}</ol>
    <footer>Proposed for {project.platforms.join(' · ')}</footer>
  </main>
}`

const styles = `
:root{font:16px/1.5 system-ui;color:#22242a;background:#fafafa}
:root[data-theme=dark]{color:#f4f2ea;background:#19191b}
main{max-width:44rem;margin:auto;padding:clamp(1rem,7vw,4rem);overflow-wrap:anywhere}
header,footer{font-size:.9rem;font-weight:600}
h1{font-size:clamp(1.65rem,4.2vw,2.6rem);line-height:1.2;letter-spacing:-.04em;margin:1.3em 0 .35em}
h2{font-size:1.15rem;letter-spacing:-.015em;margin:2.5rem 0 1rem}
ol{padding-inline-start:1.25rem}
li{padding-block:.6rem}
footer{margin-top:2rem;border-top:1px solid currentColor;padding-top:1rem}
`

const briefSchema = z.strictObject(briefInput)
export function workingBrief(input: z.infer<typeof briefSchema>) {
  const { id, name, task, role, baseline, focus } = input
  const preserve = input.preserve && [
    ...new Set(
      input.preserve
        .split(/\r?\n/)
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ]
  const mode = input.mode ?? 'new'
  const platforms = (input.platforms ?? 'web').split(',').map((item) => item.trim())
  const questions = [
    mode === 'new'
      ? 'Which decision causes the most uncertainty?'
      : mode === 'enhance'
        ? 'How will we check that the improvement affects only the requested area?'
        : 'Which existing behaviors and visual choices must stay familiar?',
    'What could interrupt the task, and which inputs must survive?',
    'What observable result will show that the task succeeded?',
  ]
  const project: Project = {
    id,
    name,
    brief: task,
    platforms,
    product: {
      mode,
      audience: role,
      outcome: task,
      thesis: 'Undecided during discovery.',
      questions,
      ...(baseline && { baseline }),
      ...(focus && { focus }),
      ...(preserve && { preserve }),
    },
    directions: [
      {
        id: 'discovery',
        name: 'Working brief',
        rationale: 'Review the task and open questions before proposing designs.',
        start: 'brief/ready',
        accent: '#22242a',
        tokens: {},
        width: 780,
        height: 700,
      },
    ],
    screens: [
      {
        id: 'brief',
        name: 'Brief',
        flow: 'Discovery',
        direction: 'discovery',
        entry: 'Brief.tsx',
        states: [
          {
            id: 'ready',
            name: 'Open questions',
            goal: 'Agree on the intended outcome.',
            steps: [{ expect: '[data-id="task"]', value: task }],
          },
        ],
      },
    ],
  }
  return sourceFrom({
    'project.json': Buffer.from(JSON.stringify(project, null, 2) + '\n'),
    'Brief.tsx': Buffer.from(entry + '\n'),
    'brief.css': Buffer.from(styles),
  })
}
