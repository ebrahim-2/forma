# Preview checks and visual comparisons

Run the checker from the studio folder. It uses Playwright’s Chromium when installed, then the Chrome channel. To choose a local browser, set `FORMA_CHROMIUM` to the full path of the Chromium executable.

```sh
npm run forma -- check wayfare
npm run forma -- check wayfare --targets '[{"key":"map-search/ready","locale":"ar","theme":"dark","width":345,"fontScale":1.25}]'
npm run forma -- report wayfare --offset 0 --limit 20
```

Each run saves its own report and content-addressed screenshots for that revision. `report` returns the latest complete review, check history, supplemental targets and unresolved regressions. Before any complete run, its scope is `subset`. A targeted check does not replace a complete run or its review invitation. It cannot verify the entire product. A failing spot check blocks decisions until the exact view passes again, including locale, theme, dimensions and text scale. Use `reviewBlocked` to distinguish a successful run from outstanding checks. This flag concerns preview evidence only. Human review and the design workflow have additional requirements.

Use a run UUID from the check result or `report` history to inspect an archived target.

```sh
npm run forma -- report wayfare --revision "$REV" --run "$RUN"
npm run forma -- snapshot wayfare --revision "$REV" --run "$RUN" --key map-search/ready
```

Run the complete check again after changing design source. Findings include a code, an explanation, a screen/state key when available and a selector when the check can identify the element. Read `ok` in the JSON result. A completed command can still report design failures.

## Pinning a comment with the keyboard

Activate **Pin comment**, then use Tab and Shift+Tab to move through the available elements in a preview. The outline identifies the target. Press Enter or Space to place a comment at the center of its visible area. Escape cancels the pick. Selecting a control this way does not run the control’s action.

Add a stable `data-id` to important content as well as controls. During a pick, the preview temporarily makes those targets reachable by Tab. It restores the original tab order when picking ends. Ordinary interaction tests run with picking off.

## Authoring a check

Give each screen an optional `requiredStates` list. A state’s `next` edges map actions to keys such as `review/ready`. Describe the intended experience with `goal` and exercise it with `steps`. This example uses a fictional booking form.

```json
{
  "id": "ready",
  "name": "Select dates",
  "goal": "Recover from a sold-out room and keep the selected date.",
  "next": [{"action":"Continue","to":"review/ready"}],
  "steps": [
    {"fill":"[data-id=arrival]","value":"2027-06-12"},
    {"click":"[data-id=continue]"},
    {"expect":"[data-id=sold-out]"},
    {"click":"[data-id=choose-another]"},
    {"expect":"[data-id=arrival]","value":"2027-06-12"},
    {"press":"Escape"}
  ]
}
```

Use one action per step. Selectors follow Playwright locator syntax and must match one element. With a value, `expect` checks the field’s exact value or the element’s trimmed text. Without one it checks visibility. For a checkbox use the `:checked` selector. Screens sharing the same entry component keep React state through `go(screen,state)`. Changing the entry component remounts it. Each independent test starts from a fresh document and the target’s declared state.

## What the checks cover

- The catalog check flags missing required states and broken links. A direction with mapped transitions also reports unreachable states. A chain with one possible action at each step that leads back to itself gets a loop finding. Check whether the product needs an exit or the map needs correction.
- The browser waits for fonts and visible image assets, records the initial viewport, checks page width and visible text that is clipped, and runs selected axe-core rules for contrast, labels, semantics and focus.
- A `text-overlap` finding identifies the two selectors, labels and dimensions of a likely collision. The checker compares visible lines from different HTML elements and accounts for scroll boundaries, hidden content and open modal dialogs. It ignores overlaps below three pixels or 34% of the smaller line’s height. Text within one element, decorative layers, native fields and content outside the visible viewport still need manual inspection. A text box can include empty space around letters, so confirm each finding in the screenshot.
- A short Tab probe flags controls that repeatedly retain focus. It samples at most 12 presses and skips segmented native date/time controls. Test long flows, intentional modal traps and custom gestures separately.
- The runner executes the declared interaction steps. It reports failed expectations, lost field values, repeating navigation, runtime errors and timeouts. A failed render cannot pass.
- The optional target field `fontScale` accepts 1 to 2. It enlarges computed text sizes and line heights without changing the viewport. This approximates a larger text preference. Confirm native text scaling on the intended platform.
- The runner uses sample data with a fixed date, seeded random values, UTC, a 1× display and reduced motion. Locale is passed to the component and the page language sets text direction. The browser environment uses en-US for native controls. Set explicit component locales for localized strings. Keep external data, changing clocks and animation frames out of checkpoint states.

These are **browser preview checks**. Review by a person remains important for visual quality, task clarity, translation, gestures and assistive technology. Actual app behavior requires separate implementation evidence.

## Comparing revisions

```sh
npm run forma -- history wayfare
npm run forma -- check wayfare --baseline "$PREVIOUS_REVISION"
npm run forma -- check wayfare --force
```

The compiler traces imports from each entry, including nested components, CSS and embedded assets. A comparison uses both versions of the dependency graph. Each cache key includes the app, direction, tokens, route catalog, sample scenarios, screen/state, compiled code, target, browser, OS and checker version. States with interaction steps also depend on all entries in their direction. This widens the check when a step can reach another screen. Updating one monolithic entry will recheck its whole group. Separate independent features into different entries when their previews do not share local state.

The report lists affected and removed keys and retains all requested cases, including unchanged failures. A missing or damaged cache is rebuilt. Use `--force` without a baseline after changes to system fonts or other environment details outside the fingerprint. Pass a matching target size for comparisons across layouts. The checker compares the previous design at the current viewport.

The diff PNG marks changed pixels on a transparent background. A group requires identical changed coordinates and matching before and after colors. Every case keeps its own image, pixel count, findings and link to its group. The checker does not accept a visual change on the reviewer’s behalf.

## Isolation

Preview imports resolve from the selected project’s in-memory file map and the studio’s fixed React, React DOM and Lucide dependencies. The compiler runs in a separate process with a restricted environment, a timeout, a JavaScript heap limit and an output cap. It does not run project scripts or read project build configuration. Relative image and font URLs are embedded at compile time. Use local assets.

The viewer serves previews in a sandboxed frame on another origin. The checker runs offline, intercepts requests, blocks service workers and rejects downloads. Preview events can describe a selection or navigation. The trusted review site owns writes and approvals. These boundaries reduce exposure and do not provide an OS sandbox for malicious programs. Use fictional data. Keep credentials and secrets out of project inputs.

## Repeating the scale check

```sh
npm run scale
npm test
```

The scale check creates a synthetic catalog and compares the exact PNG bytes of 300 named states after a shared component change. It requires a selective render to match a forced full redraw. A failed comparison, a missing image, an unexpected group size or any finding fails the run. The default report is under `.forma/scale/scale-report.json`. Pass a directory after `npm run scale --` for an isolated run.

A recorded local run used an Apple M4 with 10 cores and 24 GiB of memory, Darwin 27.2.0 arm64, Chrome 159.0.8154.113, axe-core 4.14.1 and a 390 × 640 viewport. The cache was empty for the first render. These are batch check times, separate from interactive review timings.

| Run | Rendered | Reused | Elapsed |
| --- | ---: | ---: | ---: |
| Baseline | 300 | 0 | 38.098 s |
| Affected states | 72 | 228 | 10.759 s |
| Full redraw | 300 | 0 | 31.790 s |

The two resulting sets of PNGs matched byte for byte. Of the 72 candidates, 52 looked unchanged, 18 had the same badge change and two were distinct. Both exceptions remained individually accessible.

A separate large-text regression test checks two adjacent shift labels and a hotel row above its rating. At normal size the rows fit. At double size the test requires two overlap findings and no findings for hidden or intentionally truncated labels. Reintroducing fixed sizing in temporary copies of Wayfare and Roster reproduced collisions in both. The corrected examples had no detected overlaps in 100 checks across all 25 states at default size, double-size English and Arabic in dark mode, and narrow Arabic layouts.

The regression test in `tests/qa.test.ts` creates a broken signup flow, verifies all six findings, repairs it and checks again. It also exercises cache reuse, a deliberate render error, import restrictions, review pins and input retention.

## Timing the review site

Run `npm run ui-scale` to start a temporary studio with its own store. To keep a JSON report and the raw samples, give it an output directory, for example `npm run ui-scale -- ./work/measurements`. A second optional path points to a previously generated thumbnail cache. The checker copies those files to the temporary store and verifies its cache keys and checksums. The test leaves the regular project store untouched.

The benchmark uses the review and preview servers on loopback. It checks all 300 real snapshots before timing. The first visit warms up the review site. Each trial returns from System to Flow map, chooses one of ten departments and searches for a team. Timing starts on the browser’s click, change or input event. It ends after the expected result count and first team appear, all mounted images finish loading and a further animation frame passes. Project creation, QA rendering, browser launch and Playwright command travel time are outside the measurement.

A local run on the same M4 and Chrome version used a 1440 × 900 browser viewport. Each row has 30 trials. The 95th percentile uses the 29th fastest trial.

| Interaction | Median | 95th percentile | Slowest |
| --- | ---: | ---: | ---: |
| Open the warm flow map | 48.0 ms | 50.0 ms | 63.2 ms |
| Filter to 30 states | 30.4 ms | 32.2 ms | 32.4 ms |
| Search within that flow for three states | 29.4 ms | 30.5 ms | 31.7 ms |

At most 10 of 300 tiles were mounted. Scrolling to the end showed Team 100 and removed Team 1 from the page. The map had no live previews. A separate four-direction fixture reached three live previews at once, then one after switching groups. The benchmark fails if a warm visit takes over two seconds, either filter or search exceeds 200 ms at the 95th percentile, more than 30 tiles mount at this viewport or more than three previews mount.
