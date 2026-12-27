# Forma 2.0 verification

This is a local Apple silicon macOS build. The tests below ran on an M4 Mac with 24 GiB of memory. Timing results apply to this machine, sample data and test conditions.

## Design workflow

- The installed [Forma skill](../skills/forma/SKILL.md) passed skill validation and appeared enabled in the local Codex skill listing. It resolves to this checkout. Codex runs the design work during an active conversation.
- [Workflow tests](../tests/workflow.test.ts) started from a brief, resumed partial planning in a separate store instance, checked stale requests and exercised the two human decisions. They used isolated simulated approvals. Premature handoff, unresolved comments at review time, a changed revision and an expired invitation were tested across the authoring, browser and native paths.
- [Retry tests](../tests/work-retry.test.ts) covered an unchanged critique after a new verification, a prior revise decision and a selected journey with over 5,000 states. Large expansion reports still use a single request.
- The Sera example contains research, user journey, three competing interaction models, 12 checked states, 21 rendered audit views and a [separate AI critique](../evaluation/workflow/sera-critique.json). The reviewer tried a conflict and recovered without losing the guest’s name in all three prototypes. No user approval was recorded.
- The CLI and MCP [integration suite](../tests/operations.test.ts) shared an actual brief and reports, watched for changes, requested a specific revision in the viewer, generated motion files and previewed an app sync. The CLI and MCP have no approval operation.

## Test results

| Check | Result |
| --- | --- |
| TypeScript and Node | Type checking, including unused local checks, passed. 77 automated tests passed with zero skips. |
| Rust | Five release tests passed. Formatting and Clippy with warnings treated as errors passed. |
| [Packaged Tauri test](results/desktop.json) | The test-only app used an isolated library, all five projects, WebKit, the Process log and a 300-state board. It rejected a premature handoff. The Node reader verified native choices, comments, replies and a saved brief. |
| [Prototype browser matrix](results/browser-matrix.json) | 378 of 378 cases passed. Wayfare 19 states, Roster 6, Sera 12, Tidelog 2 and Paper Post 3. Each ran in nine configurations. These are simulated product viewports inside the desktop workflow. |
| Desktop layout | One workspace at a minimum of 1200 × 680. All six tabs were available at widths of 1200, 1280, 1440 and 1920. Three concepts stayed side by side at the minimum. The browser fallback scrolls below that size. |
| [FDL and React](authoring-experiment.md) | Six edits touched one FDL file and three React files. Both needed eight diff hunks. Two uncached passes completed 128 checks each. 48 of 64 screenshot pairs matched exactly. The remaining pairs differed by up to 80 pixels. |
| [Native mobile fixture](mobile.md) | Two complete runs exercised a single reservation conflict on the existing iOS simulator and Android emulator, 13 checks per platform. A further repeat encountered an Android emulator crash prompt. It is excluded from the passing runs. No new devices were created. |
| [App mapping](sync.md) | Automated tests exercised a separate web fixture, changed dependencies, invalid and out-of-date reports, missing routes, restored sources and new evidence. Static links alone never establish behavior or release. |
| [Creative assets](assets.md) | Tests checked brand kit generation, custom glyphs, icons, SVG geometry, font output, themes and source provenance. [Motion tests](motion.md) rendered authored Rive files in the installed web runtime and checked both transitions and reduced-motion endpoints. |

## Desktop measurements

The shell appeared at 78 ms, three Wayfare previews reported ready at 201 ms and the first map opened by 232 ms. Times start at WebKit navigation, so process launch is excluded. On the 300-state fixture, the 95th percentile was 42 ms for the warm overview, 38 ms for filtering and 34 ms for search. Each operation ran 30 times.

Two earlier overlapping acceptance attempts timed out before the three initial previews reported ready. The shell loaded but there were no messages from the previews. The logs do not establish why. Subsequent serialized acceptance runs passed. The probe records visibility, focus, frame load counts and animation frame progress on future failures. Do not start another Tauri build while this test owns the bundle path.

The acceptance probe is excluded from the distribution build. [Release verification](release.md) checks the archive and extracted signature, the version, the source commit and the allowed demo content. An ad hoc signature is sufficient for this local build. Public distribution needs a release destination and signing credentials.

## Scope

These tests establish behavior on the exercised fixtures. They do not establish visual preference, native pixel parity, screen reader usability, device performance, production implementation or public release. The [comparison study](study.md) has a masked participant journal and synthetic scoring tests. There are no human observations or competing product results. Earlier selective rendering, AppKit and browser performance experiments remain in the [1.1 record](verification-1.1.md).
