# Explore before publishing

Use `studies` at the concept step to test two to eight ways of making the **same decision**. Give each designer the same short task, setback and fictional data, plus the brand elements they must keep. Collect one small default TSX export per idea. Vary the first decision, what stays visible, and how someone recovers. A color change by itself tells you little.

A saved brief is enough. Use its `brief/ready` key or any existing screen/state in a saved revision. The key supplies the project's local imports, tokens and default dimensions. Studies never save a project revision, post a contribution, select a direction or ask for approval. The output goes to a new local folder.

## Try a pair

Save this as `courts.mjs`. It writes a spec to standard output. The first idea keeps a specific court in view. The second lets the player choose a start time directly. Both simulate another player taking the requested time.

```js
const steps = {
  task: [{ click: '[data-id="reserve"]', expect: '[role="alert"]' }],
  recovery: [
    { click: '[data-id="later"]', expect: '[role="status"]', value: '7 PM reserved for Mira' },
    { expect: '[data-id="price"]', value: '$18' }
  ]
}
const ticket = {
  id: 'ticket',
  idea: 'Keep the chosen court in view and offer the next opening.',
  tradeoff: 'It takes a separate step to compare later times.',
  steps,
  art: {
    kit: {
      color: '#105541', icons: [], illustrations: [],
      custom: [{
        id: 'court', source: 'Original court sketch for this example',
        path: 'M2 5 H22 V19 H2 Z M2 8 H22 M2 16 H22', detail: 'M12 5 V19 M6 8 V16 M18 8 V16'
      }]
    },
    photo: {
      subject: 'Court 3 through the near service line',
      shot: 'Hard afternoon light, net in focus, open sky above', avoid: 'Identifiable players',
      focus: [0.5, 0.6]
    },
    motion: { event: 'Reservation confirmed', durationMs: 220, from: [0, 9], ease: [0.2, 0, 0.2, 1] }
  },
  tsx: `import { useState } from 'react'
    import court from './study-art/brand/kit/light/icons/court.svg'
    export default function Ticket({study}) {
      const [done, setDone] = useState(false)
      const {date, venue, price, player, times} = study.fixture
      const lost = study.mode === 'recovery'
      return <main>
        <header><img width="52" src={court} alt="" />{date}</header>
        <h1>{venue}</h1>
        <section>{times[+lost]}<small>One hour · {player}</small></section>
        <p>Pay at the club <b data-id="price">{price}</b></p>
        {done ? <strong className="study-enter" role="status">{times[1]} reserved for {player}</strong>
          : lost ? <><p role="alert">{times[0]} just sold out. Next opening above.</p>
            <button data-id="later" onClick={() => setDone(true)}>Reserve {times[1]}</button></>
          : <button data-id="reserve" onClick={() => study.show('recovery')}>Reserve {times[0]}</button>}
      </main>
    }`,
  css: `body{background:#e4ecdb;color:#123e33;font:17px/1.45 system-ui}
    main{margin:28px 18px;background:#fffef2;padding:24px}
    header,p{display:flex;align-items:center;justify-content:space-between}
    h1{margin:36px 0 12px;font:42px/1 Georgia}
    section{border-block:1px dashed #607d69;padding:16px 0;font:64px/1.05 Georgia}
    small{display:block;font:17px/2 system-ui}
    button,strong{display:block;text-align:center;background:#105541;color:white;width:100%;
      font:inherit;padding:16px 0;border:none}`
}
const agenda = {
  id: 'agenda',
  idea: 'Compare overlapping requests against the full schedule.',
  tradeoff: 'The court gets less emphasis. Players can see several alternatives at once.',
  steps,
  tsx: `import { useState } from 'react'
    export default function Agenda({study}) {
      const [held, hold] = useState('')
      const {date, venue, price, player, times} = study.fixture
      const lost = study.mode === 'recovery'
      return <main>
        <header>{venue} / {date}</header><h1>Evening<br/>session</h1>
        <p>{player} · One hour · <b data-id="price">{price}</b> at the club</p>
        {held ? <p role="status">{held} reserved for {player}</p>
          : lost && <p role="alert">Someone took {times[0]}. Choose another start.</p>}
        {times.map((time,i) => <button key={time}
          disabled={!!held || (lost && !i)} data-id={['reserve','later','last'][i]}
          onClick={() => i ? hold(time) : study.show('recovery')}>
          {time}<small>{held === time ? 'Reserved' : !i && lost ? 'Taken' : held ? '' : 'Reserve →'}</small>
        </button>)}
      </main>
    }`,
  css: `body{background:#191918;color:#faf8f1;font:16px/1.45 system-ui}
    main{padding:32px 24px}header{font-family:monospace}
    h1{font-size:58px;line-height:.95;letter-spacing:-.055em;margin:32px 0}
    button{display:flex;width:100%;justify-content:space-between;align-items:center;
      padding:20px 8px;background:none;color:inherit;border:none;border-top:1px solid #959386;
      font:600 25px system-ui;font-variant-numeric:tabular-nums}
    small,[role]{font:16px system-ui;color:#ffe87d}button:disabled{color:#cbc9bf}`
}
console.log(JSON.stringify({
  task: 'Reserve Court 3 at 6 PM for Mira.',
  recovery: 'The requested hour is gone. Keep the same court and price and book the next opening.',
  fixture: { date: 'Tue 14 May', venue: 'Court 3', price: '$18', player: 'Mira', times: ['6 PM','7 PM','8 PM'] },
  candidates: [ticket, agenda]
}))
```

Run from the Forma checkout. For an isolated exercise, set `FORMA_HOME` to an empty temporary directory first.

```sh
node courts.mjs > studies.json
npm run forma -- brief courts --name Courts --role Player --task "Reserve a tennis court" --request courts-01
# Use the revision printed by brief in place of REVISION
npm run forma -- studies courts --revision REVISION --key brief/ready \
  --width 390 --height 700 --spec @studies.json --out round-1
```

The MCP tool is `forma_studies`. Give it the same values as JSON, with `id` for the project. Local paths resolve from the CLI working directory or the configured MCP workspace. To assemble independent sketches from files, assign `tsx` and `css` from `readFileSync(path, 'utf8')` before serializing. Use only trusted sketches and fictitious data. The exported folder contains study code, screenshots and fixture data.

## Read the result

1. Open `index.html` offline. Compare the lettered images before revealing the reasoning. Open each PNG at full size. Where would you tap, how do you know the cost, and which input survives a setback?
2. Reveal the rationale and checks. `report.json` includes the revision, target, fixture digest, each screenshot digest, pairwise comparisons and findings. Fix failed imports, accessibility issues, missing renders or broken expectations and repeat in a new folder. One broken idea leaves the others available.
3. Treat `shortlist` as a set of candidates to investigate. Inspect flagged near-matches too. Carry the useful interactions into real directions and test those prototypes through the standard canvas review. The HTML board is a still comparison. Scripted actions run in the offline QA browser.

### What the shortlist measures

The default cap is three. Set `spec.shortlist` to a different limit. Candidates need two successful renders with visible edge detail, different pixels and no reported QA findings. An exact match to a supplied reference is held for provenance review. First preference goes to the most modes with a passing action followed by a visible expectation. Ties favor the smallest maximum mean edge overlap with previously suggested candidates. Input order breaks remaining ties. Edge overlap of 90% or more in **both** views groups close alternatives. Sparse images with insufficient edges are neutral in this comparison. Every render remains available. Visual restraint, appropriateness, novelty and human preference still need judgment.

### Reference evidence

Add `--sources @sources.json` using the [local PNG reference format](references.md). Each entry can also have `"mode":"recovery"` to compare the setback. The default is `task`. Match viewport and crop, inspect the source yourself, then record the useful behavior in `notes` and its cost in `tradeoff`. URLs are attribution only. Reference images are measured once, never added to the candidate's assets. Source indices in the report are zero-based. The compact response identifies the closest reference per candidate by exact pixels, matched aspect and then edge overlap. Inspect the full report for every comparison. Use the measured regions, accent mass, color overlap and composition alongside your own observations. Verify product labels and rights before sharing any results.

### Authoring

- The normal preview props include the original screen, state, locale, theme and tokens. `study.mode` is `task` or `recovery`. `study.show(mode)` switches the local study. Both modes must work independently. Import from the original project root. Existing refinements and unrelated routes stay outside the study. Generated names `Study.tsx`, `Study.css`, `Study.fixture.json`, `Study.entry.tsx` and generated files under `study-art/` are reserved.
- Set `fixture` once, up to 256 KB. Verify that each candidate uses its values. The operation cannot infer whether an implementation genuinely honored the task. The optional `steps` use Forma's existing click, fill, press, expect and value checks, up to 12 per mode. Test a visible result after an action and check an invariant such as the retained price. A missing script means the interaction is unverified.
- Each variant may use its own `art` settings or skip them. `art.kit` accepts the [brand kit recipe](assets.md). Use original custom paths and truthful attribution. Open the generated proof and inspect both themes. `art.photo` produces a 16∶9 focal guide and `.study-photo` positioning CSS. Supply your own authorized photograph separately. `art.motion` defines an event, pixel offset, duration and cubic Bézier curve. Apply `.study-enter` when the event occurs. The animation runs only under the no-preference setting. Inspect motion separately because the QA browser requests reduced motion.
- The viewport flags are `--width`, `--height`, `--locale`, `--theme` and `--fontScale`. An exercise can render up to 48 million pixels across both modes and all candidates. Compare the same content and viewport in each round.

## Play trusted drafts locally

Set `"interactive": true` in the **spec** to request an additional `play.html`. Open the returned `play` path in a desktop browser, without a server. The default `index.html` remains script-free. The playable file contains only studies that rendered two distinct states and passed their checks. It uses the original letters, skips failed studies and omits recommendations. A missing playable file is explained by `playWarning`, including when the self-contained output would exceed 32 MiB. The static comparison and report remain available.

Choose **Task** or **Recovery** to start every visible prototype in the same state. Try each design independently. Reset one or all to the chosen starting state. Fit scales the view while keeping the requested viewport dimensions inside each frame. Click the scale control for actual size. The arrows move between studies. Up to three run at once. A prototype starts fresh when you bring it back after it leaves the visible set.

Use this option only for trusted local drafts with synthetic data. The file embeds executable project code, fixture content and imported assets. Keep it private. Frames run in separate opaque origins with only script permission. The board listens to no frame messages, blocks external resources and connections through Content Security Policy, and includes no remote services. Browser isolation cannot make arbitrary code trustworthy. Use the static board when you only need to inspect the images.
