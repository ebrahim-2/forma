# Sera • Choosing a table during dinner service

Sera is a fictional restaurant with eight four-seat tables. Start in any of the three directions. At 19:15, table 4 can take a 45-minute visit and a 15-minute reset before the 20:15 booking. Change the visit to an hour to see why the table becomes unavailable. Continue with another table, enter a name and confirm. An incoming reservation takes that first selection. Choose a replacement and check whether the party details survived.

## Three approaches

| Direction | What the host sees first | Tradeoff |
|---|---|---|
| Floor plan | A drawing of the room with a time slider. Tap a booked table for its interval. | A host can place the party near a window immediately. Comparing future gaps requires moving the slider. |
| Time ledger | A row per table with named bookings, viable openings and hatched reset time. | The arithmetic is visible. The host must know the table numbers or select a row to find its location. |
| By request | An illustrated room that changes when a guest requests the garden, a window or a booth. | A single suggestion makes conversation easier. Other openings take more taps to compare. |

**Recommendation for a busy shift.** Start with the time ledger. A free space on a schedule can still be too short for both the visit and cleanup. The ledger distinguishes these cases. If the biggest challenge is finding a table in the room, the floor plan is the better starting point.

## Critique and revisions

Two AI reviewers assessed the first render before reading the design rationale. One preferred the floor plan for spatial clarity. The other favored the ledger for its visible 15-minute reset. Both found that the other screens left too much room for guessing about cleanup. This was an internal design review. No restaurant staff participated.

- The plan showed when the table would be ready without naming the work in between. The revised summary names the reset and shows its end.
- The ledger used white gaps and blue openings without explaining the difference clearly. The revised labels distinguish free time from slots that fit this party. On larger screens, an adjacent breakdown gives arrival, reset and readiness times.
- The illustrated recommendation repeated the visit duration. It now shows the time interval and remaining reset commitment.
- The initial narrow Arabic run at 200% text clipped a reservation name. The ledger now sizes its columns to the labels and scrolls independently with pinned table numbers. Wide screens place each instrument alongside the controls.

The party size is fixed at four. The host can vary the area, arrival and visit length. The sample exercises a single competing reservation per run. All activity is local to the preview.

## Reproduce the checks

From the studio root, run the service tests.

```sh
node --import tsx --test tests/service.test.ts
```

The model test enumerates all five arrival times, both visit lengths and eight possible lost tables. It requires at least one viable alternative for all 80 combinations and checks that no result overlaps another booking. The interaction test runs all three designs, changes the visit to an hour, enters an Arabic guest name, recovers from the simulated conflict and checks the final time and guest. Both tests passed.

The following independent browser run exercised four states per direction across seven display settings. The first run found one clipped label. The final run passed 84 of 84 cases. It uses temporary data only.

```sh
node --import tsx --input-type=module <<'JS'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { check } from './src/qa.ts'
import { readSource } from './src/validate.ts'

const project = readSource('examples/service')
const cases = [
  {},
  { locale: 'ar', theme: 'dark', width: 320, height: 690 },
  { locale: 'ar', width: 390, height: 780 },
  { width: 320, height: 640, fontScale: 1.5 },
  { fontScale: 2, theme: 'dark' },
  { width: 1440, height: 900 },
  { locale: 'ar', fontScale: 2, width: 320, height: 810 }
].flatMap(view => project.project.screens.map(screen => ({ key: screen.id + '/ready', ...view })))
const temporary = mkdtempSync(join(tmpdir(), 'sera-matrix-'))
try {
  const report = await check(project, cases, temporary)
  console.log(report.ok, report.cases.length, report.findings)
  if (!report.ok || report.cases.length !== 84) process.exitCode = 1
} finally {
  rmSync(temporary, { recursive: true, force: true })
}
JS
```

These checks cover browser simulations. The iOS and Android intentions in the [manifest](../examples/service/project.json) are targets for implementation. Verification on actual native builds remains open.
