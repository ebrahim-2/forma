# Forma 2.1 verification

This is a local Apple silicon macOS build. The tests below ran on an M4 Mac with 24 GiB of memory. Timing results apply to this machine, sample data and test conditions.

## Canvas and system

- The [native acceptance run](results/desktop-2.1.json) used an isolated library. It opened the first canvas, read the rendered Wayfare system, found 12 type styles in a 43-element sample, checked nine screens declaring the primary action, then saved a Sera review page. The Node reader recovered all 12 artboards on that page.
- [Canvas integration](../tests/canvas-ui.test.ts) covers page creation, persistence, positioning, zoom, a live interaction, normalized pins, Codex focus and page deletion. Store tests check stale requests, invalid layouts and independent approval history.
- [System integration](../tests/system-ui.test.ts) adds a documented component to a disposable Sera fixture. It tests two languages, dark mode, contrast, export, spacing, controls, component isolation, variants and direct canvas navigation. The [sampler test](../tests/system-sample.test.ts) checks that no field values enter the sample and that the inspector closes the measurement frame.
- The [Chromium scale run](results/ui-scale-2.1.json) mounted at most ten nearby artboards on the initial view of a 300-state fixture. Across 30 warm trials at 1440 × 900 the 95th percentile for switching to the canvas was 31.8 ms.

## Design workflow

- The installed [Forma skill](../skills/forma/SKILL.md) passed skill validation and appeared enabled in the local Codex skill listing. It resolves to this checkout. Codex runs the design work during an active conversation.
- [Workflow tests](../tests/workflow.test.ts) started from a brief, resumed partial planning in a separate store instance, checked stale requests and exercised the two human decisions. They used isolated simulated approvals. Premature handoff, unresolved comments at review time, a changed revision and an expired invitation were tested across the authoring, browser and native paths.
- [Retry tests](../tests/work-retry.test.ts) covered an unchanged critique after a new verification, a prior revise decision and a selected journey with over 5,000 states. Large expansion reports still use a single request.
- The Sera example contains research, user journey, three competing interaction models, 12 checked states, 21 rendered audit views and a [separate AI critique](../evaluation/workflow/sera-critique.json). The reviewer tried a conflict and recovered without losing the guest’s name in all three prototypes. No user approval was recorded.
- The CLI and MCP [integration suite](../tests/operations.test.ts) shared an actual brief and reports, watched for changes, requested a specific revision in the viewer, generated motion files and previewed an app sync. The CLI and MCP have no approval operation.

## Test results

| Check | Result |
| --- | --- |
| TypeScript and Node | Type checking, including unused local checks, passed. 100 automated tests passed with zero skips. |
| Rust | Eight release tests passed. Formatting and Clippy with warnings treated as errors passed. |
| [Packaged Tauri test](results/desktop-2.1.json) | The test-only app used an isolated library, all five projects, WebKit, the Process log and a 300-state board. It rejected a premature handoff. The Node reader verified native choices, comments, replies and a saved brief. |
| [Prototype browser matrix from 2.0](results/browser-matrix.json) | 378 of 378 cases passed. Wayfare 19 states, Roster 6, Sera 12, Tidelog 2 and Paper Post 3. Each ran in nine configurations. These are simulated product viewports inside the desktop workflow. |
| Desktop layout | One workspace at a minimum of 1200 × 680. All seven tabs were available at widths of 1200, 1280, 1440 and 1920. Three concepts stayed side by side at the minimum. The browser fallback scrolls below that size. |
| [FDL and React](authoring-experiment.md) | Six edits touched one FDL file and three React files. Both needed eight diff hunks. Two uncached passes completed 128 checks each. 48 of 64 screenshot pairs matched exactly. The remaining pairs differed by up to 80 pixels. |
| [Native mobile fixture from 2.0](mobile.md) | Two complete runs exercised a single reservation conflict on the existing iOS simulator and Android emulator, 13 checks per platform. A further repeat encountered an Android emulator crash prompt. It is excluded from the passing runs. No new devices were created. |
| [App mapping](sync.md) | Automated tests exercised a separate web fixture, changed dependencies, invalid and out-of-date reports, missing routes, restored sources and new evidence. Static links alone never establish behavior or release. |
| [Creative assets](assets.md) | Tests checked brand kit generation, custom glyphs, icons, SVG geometry, font output, themes and source provenance. [Motion tests](motion.md) rendered authored Rive files in the installed web runtime and checked both transitions and reduced-motion endpoints. |

## Desktop measurements

The shell appeared at 103 ms, the first visible canvas image at 138 ms, three Wayfare previews at 250 ms and the flow map at 271 ms. Times start at WebKit navigation and exclude process launch. On the 300-state fixture, the 95th percentile was 42 ms for the warm canvas, 64 ms for the map, 79 ms for filtering and 33 ms for search. Each operation ran 30 times.

The [previous 2.0 desktop report](results/desktop.json) measured a different starting screen. The new timings are local observations. They are not a device-independent performance guarantee. Native acceptance and the shipping build use the same output directory and must run sequentially.

The acceptance probe is excluded from the distribution build. [Release verification](release.md) checks the archive and extracted signature, the version, the source commit and the allowed demo content. An ad hoc signature is sufficient for this local build. Public distribution needs a release destination and signing credentials.

## Scope

These tests establish behavior on the exercised fixtures. They do not establish visual preference, native pixel parity, screen reader usability, device performance, production implementation or public release. The [comparison study](study.md) has a masked participant journal and synthetic scoring tests. There are no human observations or competing product results. Earlier selective rendering, AppKit and browser performance experiments remain in the [1.1 record](verification-1.1.md).
