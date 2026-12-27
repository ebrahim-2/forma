# Forma verification

Forma 1.1.0 was built and tested on an Apple M4 Mac with 24 GiB of memory. The local build passed its engineering tests. The results measure specific tasks and timings on this machine. Human preference and competitive performance have yet to be evaluated.

## Desktop app

A [packaged acceptance build](results/desktop-1.1.json) used the real Tauri window, Rust commands and Apple WebKit with an isolated copy of the bundled library. The probe opened all three samples, checked preview isolation and authenticated access, navigated studio views, saved a pin and reply, rejected stale and premature approvals, exercised direction and handoff choices and recovered a brief after closing the dialog. A separate Node reader confirmed those saved records and created a working brief twice with one resulting revision. The probe is excluded from the distributable app.

On this run, the studio shell appeared at 82 ms and three live Wayfare previews reported ready at 198 ms from WebKit navigation start. This excludes process launch. On a synthetic 100-screen, 300-state project the 95th percentile for opening the warm flow map, filtering and searching was 35 ms each. Each measure used 30 trials and waited for visible images to load and an additional animation frame. Repeat using the [desktop instructions](desktop.md).

The release app passed macOS signature verification, opened all three Wayfare designs and switched to Sera through its project menu. The release includes no test probe.

Four Rust tests passed in release mode. Coverage included initial project copying, brief recovery, comment anchoring, revision conflicts, approval state, invalid paths, image integrity and refresh after compilation. Rust formatting and Clippy with warnings treated as errors passed.

## Working review loop

A disposable project exercised both sides of the review process. The browser pinned a comment to Wayfare’s **View stay** button, opened the matching saved preview, selected a direction and started a handoff decision. A fresh store session read the selection and the comment. The agent proposed a new revision, answered the comment and requested another review. The site blocked approval of the newly arrived revision from the older confirmation dialog. The test compared revisions, approved the current one, exported it and opened a different project.

The tests used simulated reviewer actions in an isolated database. The installed demos have no preset approvals. The site can receive a new revision while open. Comment processing requires an active agent turn.

## Results

| Check | Observed result |
| --- | --- |
| TypeScript and automated suite | Passed. 39 tests, zero failures or skips, including the review loop, stale and concurrent writes, CLI and MCP parity, backup, restore and isolation |
| [Sample browser matrix](results/browser-matrix-1.1.json) | 333 of 333 passed. Wayfare contributed 19 states, Roster six and Sera 12. Each ran in nine browser configurations. |
| [Selective rendering](results/scale-report.json) | 100 screens, 300 states. After a shared change, 72 rerendered and 228 reused. All 300 PNGs matched the forced redraw byte for byte. |
| [Review performance](results/ui-scale-report.json) | 30 warm trials at 1440 × 900. The 95th percentile was 50.0 ms for overview, 32.2 ms for filtering and 30.5 ms for search. The maximum was 10 mounted tiles and three live previews. |
| [Independent web exercise](results/web-evidence.json) | A sellout retained the changed dates and late arrival request. A linked result became verified and later stale after a relevant design change. |
| [Native Mac exercise](results/native-evidence.json) | An offscreen AppKit shift editor changed a weekly total from 40 to 38 hours and restored it with Undo. The imported PNG matched the captured bytes. |
| Agent portability | A separate agent used the installed launcher from another directory to build and revise a coworking project with three four-screen directions. The final 12-state run passed. A fresh local Codex skill listing found Forma enabled. |
| Source and app archives | A fresh extraction passed offline npm installation, type checking and UI compilation. The extracted app passed signature verification. The CLI read its seed, replayed the Wayfare sellout, backed up Sera and created, tested and checked out a discovery project. |
| Agent perception | [Scripted observation](perception.md) replayed four steps and measured a recovery button in the sold-out state. RTL, dark mode, large text and invalid targets were exercised. |
| Typed edits | The [Wayfare experiment](intelligence.md) predicted six affected states and confirmed them after rendering. The other 13 results were reused. |
| Design review | [Sera](service.md) was revised after independent AI reviews, including clearer reset times and a narrow RTL layout repair. |

The scale run used an Apple M4 with 10 cores, 24 GiB memory and Chromium 159.0.8154.113. A selective check took 10.759 seconds compared with 31.790 seconds for a full redraw. Twenty states showed pixel changes. One group contained 18 identical differences and two individual exceptions remained visible. These are local measurements on a synthetic project. The [method and commands](qa.md) describe the cache and timing boundaries.

## What the tests caught

- Visual inspection caught adjacent shift times and comparison labels colliding with large text. The layouts now reflow. A text-overlap detector reproduced both problems on the old layouts. It checks visible text bounds and can miss offscreen or intra-element collisions.
- The regression suite deliberately introduces clipped Arabic text, a keyboard trap, a forced navigation loop, a lost input, a missing loading state and low contrast. It checks for each finding and verifies the repaired flow.
- A test preview tried to request an approval. The host ignored it. The suite also tested cross-origin writes, project import boundaries, blocked browser requests and unauthenticated access.
- The coworking trial exposed a second forced sellout when changing a seat. The agent revised the interaction, added a check and restored the receipt total.

## Limits

The web and Mac exercises verify individual behaviors on small independent test builds. They establish no production, release, visual parity, iOS or Android claim. Browser previews are simulations. No production app was changed. Automated accessibility and layout checks complement manual review.

The [comparison kit](benchmark.md) has six separate briefs, masked assignments and scoring tests. The unfilled study returned `unavailable`. Claude Code was unavailable in the local command path, and no representative user observations or matched competing runs were available. The results above measure the tool’s operation and speed. They cannot establish a preference or a competitive win.
