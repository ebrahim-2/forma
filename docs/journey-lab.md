# Journey Lab

A detail page can open and return correctly while the list silently forgets a search, filter or draft. Journey Lab tries a small number of detours in the current prototype, records the paths it actually visited and generates checks that can be replayed.

## Start with a comparison

```sh
npm run forma -- journey-lab service --limit 9
```

For a specific state, pin the revision and view. Replace the placeholders with a revision and a state from your project.

```sh
npm run forma -- journey-lab PROJECT --revision SHA --key SCREEN/STATE --locale ar --width 390 --height 844
```

The same inputs work with MCP through `forma_journey-lab`. Filters include `direction`, `key`, `limit`, `locale`, `theme`, `fontScale`, `width` and `height`. The default sample interleaves up to 12 states across directions. Increase it to 30 or focus on one state. Each attempt starts from a fresh render of the same source. No project records or approval state change.

## Read the evidence

- `summary` counts states scanned, attempts tested, actual returns and untested screens separately. Check `available`, `timedOut` and per-screen notes before drawing conclusions. A short run may omit states.
- `comparisons` pairs direction starts and similarly named states. Compare ordered control types, semantic regions, approximate control placement and observed return paths. Matching layouts can be appropriate. Ask whether the alternatives help someone choose or recover differently. Distinct paths alone say nothing about their quality.
- `observations[].branches[]` lists the starting view, edited controls, interruption, visited state keys and changes. A `reset` restored an edited control to its original value. `missing` means the same selector could no longer be inspected. A changed readout could be a count, amount or another visible number.
- `preserved` applies only to what was measured. A `resize` branch checked a compact and restored viewport. Only a `return` branch also observed a detour back. `inconclusive` indicates an unsupported, rejected or incomplete attempt. Unverified behavior still needs a directed task.

## Turn an observation into a regression check

For example, change a filter, open a row and return. If the product should preserve the filter, save the branch's `replay` object as `return.json` and run it against both revisions.

```sh
npm run forma -- simulate PROJECT --revision SHA --spec @return.json
```

Review generated selectors and assertions. If the person explicitly started over, a reset may be correct. Adjust the expectation to match the requirement. Add accepted tasks to the project’s [simulation.json](simulation.md). Use stable data IDs, accessible names, explicit ARIA selection state and semantic output elements to improve future checks.

## Boundaries

The runner uses offline Chromium and synthetic values. It can try searches, draft fields, choices, selects, toggles, detail actions, alternative recovery and viewport interruptions. It samples up to two branches per state under a seven-second state budget and a 45-second exploration budget. It can miss animation delays, localized actions, differently named states, custom widgets, virtualized rows and unsupported controls. Matching a control at the same location can be ambiguous after a reorder.

The report can include selectors, synthetic values and short visible numeric readouts. Use test data and inspect the report before sharing. Measurements cannot verify live services, native gestures, screen reader behavior or human preference. Use a [blind comparison](comparison-pack.md) to ask people about the same task.
