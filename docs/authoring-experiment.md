# Editing Tidelog with FDL 2.0 and React

Six changes to [Tidelog](../examples/field-notes/design.fdl.json) touched **one authored file in FDL and three in React**. Both versions required eight changed regions. FDL kept an action label in sync with the interaction map. React made it easier to share one default between starting and resetting the form.

The main advantage observed here was editing by intent. A targeted FDL operation could address the solid action variant directly. Source size gave a mixed result. Nothing in this experiment measures developer time, model token usage, design quality or preference.

## What changed

Each row starts from the original design. The final row applies every edit together. A hunk is one contiguous changed region in a Git diff with zero context. Bytes include the removed and added lines, including their indentation and final line feeds.

| Request | FDL hunks | React hunks | FDL bytes | React bytes |
| --- | ---: | ---: | ---: | ---: |
| Change the rust token from `#9b4726` to `#824922` | 1 | 1 | 54 | 54 |
| Use equal columns from 840 px up | 1 | 1 | 90 | 74 |
| Use rust for the solid button background | 1 | 1 | 67 | 53 |
| Prompt with “Describe its behavior” and give long notes 120 px | 2 | 2 | 202 | 132 |
| Rename “Edit sighting” to “Correct entry” in the button and flow | 1 | 2 | 106 | 130 |
| Start and reset the count at two | 2 | 1 | 128 | 142 |
| **All six together** | **8** | **8** | **647** | **585** |

- Both combined diffs removed eight lines and added eight. Trimming leading and trailing whitespace on each changed line brings FDL to 379 bytes and React to 485. Indentation alone can change the conclusion.
- The eight compact FDL operations occupied 696 UTF-8 bytes as a minified JSON array. This measures the edit request separately from the source diff. Neither measure captures reasoning, discovery or review time.
- The FDL baseline occupied 29,820 bytes and React occupied 18,229, each including the same 6,344-byte [bird illustration](../examples/field-notes/Plate.tsx). FDL counts its saved JSON and the illustration. React counts the project manifest, TSX, CSS and illustration. Generated FDL output is excluded.
- The imported FDL document reordered keys. Comparing the original 23,475-byte example to the compiler’s 23,476-byte saved document produced 83 hunks before any product change. The table starts from the saved document to avoid charging this first import to routine edits.

## Did they render alike?

Together the two versions passed **128 of 128 checks in each of two uncached passes**, with identical PNGs between repeats of the same implementation. The matrix contained eight versions, two implementations, two states and four viewports. Forma exercised the declared save, edit, retention and reset checks alongside its [browser checks](qa.md).

For each of the 64 pairs per pass, I compared the FDL and React screenshots at the same state and viewport. The comparison used zero threshold and included anti-aliasing.

| Viewport | Exact pairs | Largest difference in a pair |
| --- | ---: | ---: |
| 320 × 740 at 1.3× text | 16 / 16 | 0 pixels |
| 390 × 844 | 16 / 16 | 0 pixels |
| 840 × 780 | 8 / 16 | 8 pixels |
| 1120 × 800 | 8 / 16 | 80 pixels |

All initial write screens matched exactly. The 16 differences occurred on direct entry to the saved state in wide layouts. A total of 215 pixels differed across 33,874,560 compared pixels. The largest difference in a single image was 80 of 896,000 pixels. These differences repeated, so the implementations are close without being pixel-identical. Their cause remains unconfirmed.

I also opened each state in a fresh browser context, compared each authored anchor’s bounds, foreground and background colors and whitespace-normalized text, and exercised a populated correction flow at widths 390 and 1120. I chose European robin, set the count to three, entered “Three calls.”, saved, edited, saved again and reset. All 32 journeys preserved the fields on edit and restored the expected defaults on reset. All 16 paired full-page captures of the populated saved state were byte-identical. The anchor checks matched across all 80 paired captures, including the 64 initial states.

## Interpretation and limits

A useful next language feature would let a reset reuse the declared defaults. Today the initial count and reset payload can disagree. Keeping document key order stable on import would also make first revisions easier to inspect.

This is one small form with a shared illustration. I wrote the React version to match the existing FDL design, reused its compiled manifest as the starting point and changed the screen entry to `App.tsx`. After each edit the two manifests matched aside from that entry. React uses shared components, CSS variables and a shared initial state. Different factoring or formatting would change the totals. The exercise did not test native apps, independent design generation or human participants.

## Reproduce the source and viewport comparison

The run used Node 26.4.0, Git 2.54.0, Chromium 159.0.8154.113 and axe-core 4.14.1 on Darwin 27.2.0 arm64. The original FDL file’s SHA-256 began with `39fc0c00038556a1`. The harness reads the two comparator blocks below, creates a temporary directory, applies the six independent edits plus the combined change, verifies the manifests, writes zero-context diffs and runs one 128-case QA pass. Run it twice to check repeatability. The separate populated journey is described above.

Review the JavaScript below, then run the following command from the Forma directory with dependencies installed. The first printed line identifies the temporary results directory.

```sh
awk '/^```js$/{copy=1;next} /^```$/{copy=0} copy' docs/authoring-experiment.md | node --import tsx --input-type=module -
```

<details>
<summary>Comparison harness and handwritten React implementation</summary>


```js
import { compileFdl, editFdl } from './src/fdl.ts'
import { readFileSync as read, writeFileSync as write, mkdirSync as mkdir } from 'node:fs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { check } from './src/qa.ts'
import { compare } from './src/qa-images.ts'
import { sourceFrom } from './src/validate.ts'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const root = mkdtempSync(join(tmpdir(), 'tidelog-')) + '/'
console.log(root)
const md = read('docs/authoring-experiment.md', 'utf8')
const block = (lang) => Buffer.from(md.split('```' + lang + '\n')[1].split('```')[0])
const folder = 'examples/field-notes/'
const doc = 'design.fdl.json'
const orig = read(folder + doc)
const extras = { 'Plate.tsx': read(folder + 'Plate.tsx') }
const canonical = compileFdl(JSON.parse(orig), extras)
const asCode = (p) =>
  Buffer.from(
    JSON.stringify({ ...p, screens: p.screens.map((s) => ({ ...s, entry: 'App.tsx' })) }, null, 2) + '\n',
  )
const baseFiles = {
  'App.tsx': block('tsx'),
  'journal.css': block('css'),
  'project.json': asCode(canonical.project),
  ...extras,
}
const K = 'journal/write',
  S = 'journal/saved',
  tsx = 'App.tsx',
  css = 'journal.css',
  manifest = 'project.json'
const experiments = {
  tone: {
    ops: [{ op: 'token', direction: 'plate', name: 'rust', value: '#824922' }],
    code: [[manifest, '#9b4726', '#824922']],
  },
  columns: {
    ops: [{ op: 'component', name: 'spread', set: { at: { wide: { gridTemplateColumns: '1fr 1fr' } } } }],
    code: [[css, 'grid-template-columns: 1.1fr 1fr;', 'grid-template-columns: 1fr 1fr;']],
  },
  primary: {
    ops: [{ op: 'variant', name: 'action', variant: 'solid', set: { style: { background: '$rust' } } }],
    code: [[css, 'background: var(--ink);', 'background: var(--rust);']],
  },
  prompt: {
    ops: [
      { op: 'node', key: K, id: 'note', set: { placeholder: 'Describe its behavior' } },
      { op: 'variant', name: 'field', variant: 'long', set: { style: { minHeight: '120px' } } },
    ],
    code: [
      [tsx, 'What did you notice?', 'Describe its behavior'],
      [css, 'min-height: 98px;', 'min-height: 120px;'],
    ],
  },
  rename: {
    ops: [{ op: 'node', key: S, id: 'edit', set: { text: 'Correct entry' } }],
    code: [
      [tsx, 'Edit sighting', 'Correct entry'],
      [manifest, 'Edit sighting', 'Correct entry'],
    ],
  },
  default: {
    ops: [
      { op: 'value', name: 'count', value: '2' },
      {
        op: 'node',
        key: S,
        id: 'reset',
        set: { on: { go: K, set: { species: 'Common kingfisher', count: '2', note: '' } } },
      },
    ],
    code: [[tsx, "count: '1'", "count: '2'"]],
  },
}
const merge = (key) => Object.values(experiments).flatMap((e) => e[key])
const all = {
  base: { ops: [], code: [] },
  ...experiments,
  combined: { ops: merge('ops'), code: merge('code') },
}
const totals = {}
for (const [name, { ops, code }] of Object.entries(all)) {
  const fdl = ops.length ? compileFdl(editFdl(JSON.parse(canonical.files[doc]), ops), extras) : canonical
  const files = { ...baseFiles }
  for (const [key, token, replacement] of code) {
    const text = files[key].toString()
    assert.equal(text.split(token).length, 2, token)
    files[key] = Buffer.from(text.replace(token, replacement))
  }
  const react = sourceFrom(files)
  assert.deepEqual(react.files[manifest], asCode(fdl.project))
  const summary = (totals[name] = { payload: ops.length ? Buffer.byteLength(JSON.stringify(ops)) : 0 })
  for (const [kind, pieces] of Object.entries({ react: files, fdl: { [doc]: fdl.files[doc], ...extras } })) {
    const d = root + kind + '/' + name
    mkdir(d, { recursive: true })
    for (const [path, buf] of Object.entries(pieces)) write(d + '/' + path, buf)
    const raw = spawnSync(
      'git',
      [
        '-c',
        'diff.algorithm=myers',
        'diff',
        '--no-index',
        '--unified=0',
        '--no-color',
        '--no-ext-diff',
        '--',
        root + kind + '/base',
        d,
      ],
      { encoding: 'utf8' },
    )
    if (![0, 1].includes(raw.status)) throw Error(raw.stderr)
    const lines = raw.stdout.split('\n')
    const changed = lines.filter((l) => /^[+-](?!\+\+|--)/.test(l))
    summary[kind] = {
      size: Object.values(pieces).reduce((n, b) => n + b.length, 0),
      files: lines.filter((l) => l.startsWith('diff --git')).length,
      hunks: lines.filter((l) => l.startsWith('@@ ')).length,
      lines: changed.length,
      bytes: changed.reduce((n, l) => n + Buffer.byteLength(l), 0),
      trimmed: changed.reduce((n, l) => n + Buffer.byteLength(l.slice(1).trim()) + 1, 0),
    }
    write(root + kind + '/' + name + '.diff', raw.stdout)
  }
  console.log(name, summary)
  summary.raw = {
    orig: orig.length,
    canonical: canonical.files[doc].length,
    same: orig.equals(canonical.files[doc]),
  }
  write(root + 'totals.json', JSON.stringify(totals, null, 2))
}

const targets = [K, S].flatMap((key) => [
  { key, width: 1120, height: 800 },
  { key, width: 390, height: 844 },
  { key, width: 320, height: 740, fontScale: 1.3 },
  { key, width: 840, height: 780 },
])
for (const name of Object.keys(all)) {
  const fdl = compileFdl(JSON.parse(read(root + 'fdl/' + name + '/' + doc)), extras)
  const react = sourceFrom(
    Object.fromEntries(Object.keys(baseFiles).map((key) => [key, read(root + 'react/' + name + '/' + key)])),
  )
  const run = async (src) => {
    const report = await check(src, targets, root + 'qa', { force: true })
    assert(report.ok, JSON.stringify(report.findings))
    return report.cases.map((c) => c.screenshot)
  }
  const a = await run(fdl)
  const b = await run(react)
  console.log(
    name,
    a.map((path, i) => compare(path, b[i], root + 'qa').pixels),
  )
}
```

```tsx
import { useState } from 'react'
import Plate from './Plate'
import './journal.css'

const initial = { species: 'Common kingfisher', count: '1', note: '' }
const names = { 'Common kingfisher': 'Alcedo atthis', 'European robin': 'Erithacus rubecula' }
const amounts = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10+']
function Icon({ icon, size }) {
  return (
    <span className="icon">
      <Plate params={{ icon, size }} />
    </span>
  )
}
function BookHeader() {
  return (
    <header>
      <div className="brand">
        <Icon icon="mark" size={24} />
        <strong>Tidelog</strong>
      </div>
      <div className="journal">
        <Icon icon="book" size={18} />
        <span>Field journal</span>
      </div>
    </header>
  )
}
function CaptionedBird({ entry }) {
  return (
    <figure>
      <div data-id="bird">
        <Plate params={{}} values={entry} />
      </div>
      <figcaption>
        <div className="species">{entry.species}</div>
        <div className="latin">{names[entry.species]}</div>
      </figcaption>
    </figure>
  )
}
function Title({ saved }) {
  return (
    <div className="heading">
      <p className="kicker">14 MAY 2027 / 06:35</p>
      <h1>{saved ? 'Sighting saved' : 'Log a sighting'}</h1>
      <div className="site">
        <Icon icon="pin" size={17} />
        <span>Rye Harbour, East Sussex</span>
      </div>
    </div>
  )
}
function Choice({ field, title, options, entry, update }) {
  return (
    <label className={field}>
      <span>{title}</span>
      <select data-id={field} value={entry[field]} onChange={(e) => update(field, e.target.value)}>
        {options.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  )
}
function Capture({ entry, update, save }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <Title saved={false} />
      <div className="choices">
        <Choice title="Species" field="species" options={Object.keys(names)} entry={entry} update={update} />
        <Choice title="Count" field="count" options={amounts} entry={entry} update={update} />
      </div>
      <label>
        <span>Field notes</span>
        <textarea
          data-id="note"
          placeholder="What did you notice?"
          value={entry.note}
          onChange={(e) => update('note', e.target.value)}
        />
      </label>
      <button
        className="primary"
        data-id="save"
        type="submit"
        onClick={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Icon icon="check" size={19} />
        <span>Save sighting</span>
      </button>
      <p className="hint">This sighting stays in the current preview.</p>
    </form>
  )
}
function Record({ entry, edit, reset }) {
  return (
    <div className="record">
      <Title saved={true} />
      <div className="summary">
        <p className="kicker">SPECIES / COUNT</p>
        <div data-id="species-count">
          {entry.species} × {entry.count}
        </div>
      </div>
      <div className="notes">
        <p className="kicker">FIELD NOTES</p>
        <p data-id="saved-note">{entry.note}</p>
        {!entry.note && <p className="empty">No notes added.</p>}
      </div>
      <div className="actions">
        <button data-id="edit" className="primary" onClick={edit}>
          Edit sighting
        </button>
        <button data-id="reset" className="quiet" onClick={reset}>
          Clear and start over
        </button>
      </div>
    </div>
  )
}
export default function App({ state, tokens, go }) {
  const [entry, setEntry] = useState(initial)
  const update = (field, value) => setEntry((old) => ({ ...old, [field]: value }))
  const edit = () => go('journal', 'write')
  const reset = () => {
    setEntry(initial)
    edit()
  }
  const colors = Object.fromEntries(Object.entries(tokens).map(([k, v]) => ['--' + k, v]))
  return (
    <main style={colors}>
      <BookHeader />
      <div className="spread" data-id="spread">
        <CaptionedBird entry={entry} />
        {state === 'saved' ? (
          <Record entry={entry} edit={edit} reset={reset} />
        ) : (
          <Capture entry={entry} update={update} save={() => go('journal', 'saved')} />
        )}
      </div>
    </main>
  )
}
```

```css
*,
*::before,
*::after {
  box-sizing: border-box;
  min-inline-size: 0;
}
h1,
p,
figure {
  margin: 0;
}
button,
select,
textarea {
  font: inherit;
  color: inherit;
}
:focus-visible {
  outline: 3px solid currentColor;
  outline-offset: 3px;
}
main {
  background: var(--paper);
  color: var(--ink);
  min-height: 100dvh;
  font-family: 'Helvetica Neue', Arial, sans-serif;
  line-height: 1.45;
  padding: 0 clamp(18px, 5vw, 82px) 28px;
}
header,
.brand,
.journal,
.site,
button {
  display: flex;
  align-items: center;
  gap: 8px;
}
header {
  justify-content: space-between;
  padding: 20px 0;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--rule);
}
.icon {
  display: inline-flex;
}
.brand {
  flex-shrink: 0;
}
strong,
figcaption .species,
h1,
[data-id='species-count'] {
  font-family: Georgia, 'Times New Roman', serif;
  letter-spacing: -0.04em;
  font-weight: 400;
  line-height: 1.07;
  font-size: 28px;
}
strong {
  font-weight: 700;
}
.journal {
  font-size: 14px;
}
.spread {
  display: grid;
  max-width: 1100px;
  margin: 0 auto;
  gap: 20px;
  padding-top: 18px;
  align-items: center;
}
figure,
figcaption,
form,
label,
.record,
.notes,
.summary,
.heading,
.actions {
  display: flex;
  flex-direction: column;
}
figure {
  align-items: center;
  gap: 10px;
}
[data-id='bird'] {
  height: clamp(112px, 22vh, 179px);
  width: 100%;
}
figcaption {
  display: none;
  gap: 6px;
  align-items: center;
}
.latin {
  font-family: Georgia, 'Times New Roman', serif;
  font-style: italic;
  font-size: 18px;
  color: var(--muted);
}
.heading {
  gap: 12px;
}
.kicker {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.095em;
  font-family: 'Courier New', monospace;
  line-height: 1.3;
  color: var(--rust);
}
h1 {
  font-size: clamp(35px, 4.1vw, 54px);
}
.site {
  gap: 5px;
  font-size: 15px;
  color: var(--muted);
}
form {
  gap: 17px;
}
.choices {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 6px;
}
label {
  gap: 9px;
  font-weight: 550;
  font-size: 14px;
  flex: 1 0 6em;
  max-width: 100%;
}
label.species {
  flex-basis: 16em;
}
select,
textarea {
  width: 100%;
  color: var(--ink);
  background-color: var(--white);
  border: 1px solid #9ca897;
  border-radius: 7px;
  padding: 12px;
  font-size: 16px;
  font-weight: 400;
  line-height: 1.35;
  min-height: 48px;
}
select:focus-visible,
textarea:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}
textarea {
  min-height: 98px;
  resize: vertical;
}
button {
  cursor: pointer;
  justify-content: center;
  gap: 9px;
  min-height: 52px;
  font-weight: 600;
  border-radius: 7px;
  font-size: 16px;
  border: 1px solid var(--ink);
  padding: 12px 16px;
}
.primary {
  color: var(--white);
  background: var(--ink);
}
.quiet {
  color: var(--ink);
  background: transparent;
}
@media (hover: hover) {
  .primary:hover {
    background: #24594f;
  }
  .quiet:hover {
    background: #eae8d8;
  }
}
.hint {
  font-size: 13px;
  color: var(--muted);
  text-align: center;
  margin-top: -5px;
}
.record {
  gap: 22px;
}
.summary {
  gap: 9px;
  border-top: 1px solid var(--rule);
  padding-top: 20px;
}
[data-id='species-count'] {
  font-size: 26px;
}
.notes {
  gap: 8px;
}
[data-id='saved-note'] {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.empty {
  color: var(--muted);
}
.actions {
  gap: 10px;
}
@media (min-width: 840px) {
  header {
    padding: 25px 0;
  }
  .spread {
    grid-template-columns: 1.1fr 1fr;
    padding-top: clamp(30px, 6vh, 84px);
    gap: clamp(42px, 7vw, 110px);
  }
  figure {
    gap: 20px;
  }
  [data-id='bird'] {
    height: auto;
    aspect-ratio: 420/374;
    max-height: 52vh;
  }
  figcaption {
    display: flex;
  }
}
```

</details>
