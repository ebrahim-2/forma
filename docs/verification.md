# Forma verification

The local build passed its engineering tests. The comparison with Claude Code and Codex alone remains unassessed.

## Working review loop

A disposable project exercised both sides of the review process. The browser pinned a comment to Wayfare’s **View stay** button, opened the matching saved preview, selected a direction and started a handoff decision. A fresh store session read the selection and the comment. The agent proposed a new revision, answered the comment and requested another review. The site blocked approval of the newly arrived revision from the older confirmation dialog. The test compared revisions, approved the current one, exported it and opened a different project.

The tests used simulated reviewer actions in an isolated database. The installed demos have no preset approvals. The site can receive a new revision while open. Comment processing requires an active agent turn.

## Results

| Check | Observed result |
| --- | --- |
| TypeScript and automated suite | Passed. 23 tests, zero failures or skips, including the review loop, stale and concurrent writes, CLI and MCP parity, backup, restore and isolation |
| [Sample browser matrix](results/browser-matrix.json) | 225 of 225 passed. Wayfare contributed 19 states and Roster six. Each ran in nine browser configurations. |
| [Selective rendering](results/scale-report.json) | 100 screens, 300 states. After a shared change, 72 rerendered and 228 reused. All 300 PNGs matched the forced redraw byte for byte. |
| [Review performance](results/ui-scale-report.json) | 30 warm trials at 1440 × 900. The 95th percentile was 50.0 ms for overview, 46.1 ms for filtering and 30.0 ms for search. The maximum was 15 mounted tiles and three live previews. |
| [Independent web exercise](results/web-evidence.json) | A sellout retained the changed dates and late arrival request. A linked result became verified and later stale after a relevant design change. |
| [Native Mac exercise](results/native-evidence.json) | An offscreen AppKit shift editor changed a weekly total from 40 to 38 hours and restored it with Undo. The imported PNG matched the captured bytes. |
| Agent portability | A separate agent used the installed launcher from another directory to build and revise a coworking project with three four-screen directions. The final 12-state run passed. A fresh local Codex skill listing found Forma enabled. |
| Installation | A clean copy passed dependency installation, type checking, sample creation and full default browser checks for both demos. The macOS launcher started the review site and recognized an existing instance. |

The scale run used an Apple M4 with 10 cores, 24 GiB memory and Chromium 159.0.8154.113. A selective check took 13.637 seconds compared with 42.494 seconds for a full redraw. Twenty states showed pixel changes. One group contained 18 identical differences and two individual exceptions remained visible. These are local measurements on a synthetic project. The [method and commands](qa.md) describe the cache and timing boundaries.

## What the tests caught

- Visual inspection caught adjacent shift times and comparison labels colliding with large text. The layouts now reflow. A text-overlap detector reproduced both problems on the old layouts. It checks visible text bounds and can miss offscreen or intra-element collisions.
- The regression suite deliberately introduces clipped Arabic text, a keyboard trap, a forced navigation loop, a lost input, a missing loading state and low contrast. It checks for each finding and verifies the repaired flow.
- A test preview tried to request an approval. The host ignored it. The suite also tested cross-origin writes, project import boundaries, blocked browser requests and unauthenticated access.
- The coworking trial exposed a second forced sellout when changing a seat. The agent revised the interaction, added a check and restored the receipt total.

## Limits

The web and Mac exercises verify individual behaviors on small independent test builds. They establish no production, release, visual parity, iOS or Android claim. Browser previews are simulations. No production app was changed. Automated accessibility and layout checks complement manual review.

The [comparison kit](benchmark.md) has six separate briefs, masked assignments and scoring tests. The unfilled study returned `unavailable`. Claude Code was unavailable in the local command path, and no representative user observations or matched competing runs were available. The results above measure the tool’s operation and speed. They cannot establish a preference or a competitive win.
