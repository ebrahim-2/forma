# Forma 2.2 for Apple silicon

**Local release candidate.** Open [the first-change guide](codex-canvas.md) to try a scoped edit. Use **Canvas** to explore work, **System** for reusable parts and **Review** for decisions, checks and implementation evidence. The desktop workspace has a minimum size of 1200 × 680. The screens it designs may target web, iOS or Android.

## What shipped in this candidate

| Phase | Working behavior | How to verify |
| --- | --- | --- |
| 1 · Reliability | Conflicting layout saves stop. Review pages have undo and redo. A ticket opens the same project on retry. Reports keep broader evidence and block decisions on regressions. | [Canvas](../tests/canvas-release.test.ts) · [Verification and intake](../tests/release-evidence.test.ts) |
| 2 · Codex | Practice on a copy, select a target, inspect a request, compare interactive drafts, keep or discard and undo. Follow is optional. A view request has a separate delivery receipt. | [User guide](codex-canvas.md) · [MCP integration](../tests/codex-studio.test.ts) · [Live CLI](results/codex-live-2.2.json) |
| 3 · Workspace | Board, Compare and Flow map share the Canvas destination. Named groups, keyboard search, viewport rendering and shared coordinates support large boards. New work, redesign and focused improvements have different intake paths. | [Native run](results/desktop-2.2.json) · [Brief tests](../tests/intake-paths.test.ts) |
| 4 · System | Pin a local project version, review overrides and affected screens, adopt or keep the existing library. Components include bindings, documented behavior and asset origins. | [Authoring guide](system-authoring.md) · [Independent upgrades](../tests/design-library.test.ts) |
| 5 · Distribution | Offline numbered screenshots for clients, separate trusted developer handoff, backup and recovery, local archives, verification and pilot materials. | [Sharing](storage.md) · [Recovery rehearsal](results/upgrade-2.2.json) · [Release steps](release.md) · [Pilot](benchmark.md) |

## Regression results

The 122 Node tests and 11 Rust tests passed locally. TypeScript passed. A separate WebKit run passed all four canvas regression tests. The instrumented Tauri build exercised the desktop workflow in an isolated library. The distribution build excludes the test probe.

| Earlier failure | Observed result |
| --- | --- |
| A stale rename lost another writer's changes | Native and browser runs rejected the stale layout and exercised local history. |
| A page operation targeted the wrong row | The visible rows at positions 20 and 100 opened the intended actions. |
| A visual failure disappeared behind a behavior pass | Shared coverage tests now require applicable dimensions and retain failures in totals. |
| A spot check replaced the full review | The migration rehearsal kept all 12 Sera cases, the review timestamp and both archived runs after an Arabic spot check. Failed spot checks block decisions. |
| Following a view or exploring lost the task | The native probe observed zero reloads in the live preview test. Browser tests retained typed input and checked delivery receipts. |
| A saved camera hid the entire page | Native and browser checks recovered offscreen bookmarks. |
| Replaying an inbox ticket created a duplicate | Native intake followed by two CLI calls returned the same project. |
| Fit hid artboard identities and mounted the entire board | The native 300-state overview used 10 groups, 19 stage buttons and 22 navigator rows. Keyboard search reached the last state. |

## What the numbers cover

- [Native WebKit](results/desktop-2.2.json) reached the first canvas 188 ms after navigation in the test window. The 300-state canvas took 34 ms at p95 across 30 warm switches on this M4 Mac. Search took 34 ms at p95. These timings exclude process startup.
- [Chromium](results/ui-scale-2.2.json) took 32.6 ms at p95 and initially mounted at most ten artboards. The separate [navigation exercise](results/navigation-scale-2.2.json) used three repeated images with 12, 300 and 1,000 states. It measured scripted camera updates at up to 16.8 ms p95. It cannot establish sustained native frame rate or memory cost for 1,000 unique designs.
- [Selective rendering](results/scale-2.2.json) produced screenshots identical to a full redraw for all 300 states. It rendered 72 states, reused 228 and took 7.55 seconds. The forced redraw took 29.08 seconds.
- [All 378 sample cases](results/browser-matrix-2.2.json) passed automated checks across 42 states and nine configurations. These include Arabic, dark mode and enlarged text. [Web](results/web-evidence-2.2.json) and [AppKit](results/native-evidence-2.2.json) fixtures exercised implementation evidence. No iOS or Android device run is claimed.
- A [live CLI turn](results/codex-live-2.2.json) used the browser studio and fictional Notes example. The draft changed “New note” to “Write a note”. Discard left the project unchanged. The separate native and MCP tests covered preview, cancellation, acceptance and undo using deterministic edits. No customer project was sent to a model.

### Synthetic board startup and memory

Each measurement uses one fresh Chromium process with the local server already running. First usable includes browser launch, the first decoded artboard and an available selection surface. Peak resident memory sums browser processes sampled every 200 ms. Shared pages may count more than once. The server, desktop shell and QA worker are excluded. Treat the figures as single-run diagnostics.

| States | Browser launch | Launch to first usable artboard | Peak summed browser RSS | Last-state search to image |
| --- | --- | --- | --- | --- |
| 12 | 161 ms | 429 ms | 803 MiB | 19.9 ms |
| 300 | 172 ms | 466 ms | 806 MiB | 39.2 ms |
| 1,000 | 201 ms | 483 ms | 847 MiB | 38.5 ms |

## Limits before public distribution

- The local bundle is ad hoc signed. Apple Developer ID signing, notarization, an actual clean-Mac install, upgrade and rollback remain public release gates. No public release has been posted.
- Offline review works independently. Authoring requires the matching source checkout, Node, Git and a browser. Direct requests require a compatible signed-in CLI. The interface shows CLI sign-in status and version. Check the active account in Codex. Each direct request uses a separate turn. Complex structure and interactions use the Forma skill in an existing conversation.
- Local edits use declared anchors and specific display settings. A free-text invariant requires review or an interaction test. A project can link one local library at a time. Imported React modules are self-contained and require a screen binding. Client review produces static HTML containing selected images. Inspect visible text and images for sensitive content before sharing.
- The recovery run used copies of the five 2.1 samples. Back up projects before upgrading. Project backups omit the inbox, temporary drafts, pending requests and client exports. Preserve those separately. Existing projects keep their original designs.
- The creator and blinded comparison kits have no participants or outcomes. Run [the pilot](benchmark.md) before making usability claims. The first six creator sessions need at least five unaided successful edits and no lost input, incorrect targets, accidental disclosure, false verification or broken undo.
