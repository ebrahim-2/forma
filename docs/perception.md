# Inspect a rendered prototype

Use `observe` or `forma_observe` to answer a specific layout or interaction question. For example, can a traveler recover from a sold-out stay without scrolling?

```sh
F=./skills/forma/scripts/forma
"$F" observe wayfare --key map-search/ready --limit 6
"$F" observe wayfare --key map-search/ready --steps 4 --element alternative-0
"$F" observe wayfare --key map-search/ready --steps 3 --element '[data-id="late"]' \
  --locale ar --fontScale 1.25 --theme dark
```

The second command follows the first four actions and expectations declared on the starting state. In the bundled example the traveler reaches `map-checkout/sold-out`. The first suggested alternative measures about 350 × 94 CSS pixels and fits inside the default 390 × 780 viewport. The third command stops one step earlier to inspect the selected late arrival option with larger Arabic text.

## Read the result

- `target` records the starting state and rendering parameters. `completed` and `available` describe the step sequence. `key`, `goal`, `direction` and the last twelve entries of `history` describe where the interaction led.
- `controls` lists visible control candidates in document order, placing offscreen candidates last. `controlsFound` counts candidates before the output limit. `--limit` accepts 1 to 100 and defaults to 12. It also bounds `headings` and `hierarchy`, capped at six headings and eight type styles. The latter groups text runs by computed font, size, weight and line height, with one short sample per group. The browser scans up to 2,400 candidates per category. Check `scanTruncated` on long pages.
- `--element` first matches a literal `data-id`, then tries a CSS selector. Choose exactly one match. `selection` adds named parents and computed styles. The command does not click, scroll to or move keyboard focus to the selected element. Use the scripted steps to change state.
- `box` is `[x, y, width, height]` in CSS pixels relative to the viewport. `scroll` gives the document scroll offset. `inside`, `partial`, `outside` and `hidden` describe geometric position and CSS visibility. An overlapping surface or clipped parent may still obscure a control.

Each call loads a fresh offline Chromium preview with reduced motion. Step failures, invalid selectors and script errors fail the operation. Use trusted prototypes and synthetic data. Labels and samples can contain prototype text. Labels are short hints and may differ from the accessible names.

For a visual check of a named state, run `check` followed by `snapshot`. Observation leaves the project, test reports and implementation evidence unchanged. Verify keyboard navigation, native platform behavior and actual task completion separately.
