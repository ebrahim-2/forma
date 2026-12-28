# Compare rendered screens

Use `forma consistency PROJECT` or the MCP tool `forma_consistency` before expanding an approved design and again after changing a shared component. Both read saved revisions, render offline in Chromium, and leave the project untouched.

```sh
forma consistency service
forma consistency service --targets '[{"key":"book-find/ready","locale":"ar","theme":"dark"},{"key":"book-review/ready","locale":"ar","theme":"dark"}]'
forma consistency service --revision CURRENT_SHA --baseline PRIOR_SHA
```

Use full revisions from project history. By default the command measures the selected direction. Before selection it measures all directions separately. Explicit `targets` replace the current scope. They can include width, height, locale, theme and font scale. Default views use the direction dimensions, English, light theme and normal text.

When every requested view belongs to the selected direction, Forma can compare the most recent direction or handoff approval with the current work. It uses that approval if it predates the current revision. Reopening the creative checkpoint clears this automatic choice. Passing a distinct `baseline` revision of the same project overrides automatic selection. Check `baselineSource` for `approval`, `explicit` or `null`.

## Give shared parts stable names

```tsx
<h1 data-role="page-title" data-id="receipt-heading">Payment received</h1>
<button data-component="action" data-variant="primary" data-id="receipt-save">
  Save receipt
</button>
```

- Use `data-component` for an actual reusable unit. An ID matching a component declared on the screen also counts. Use `data-role` for a recurring visual treatment, such as a heading or price. Keep native HTML and ARIA semantics intact.
- Name intentional differences with `data-variant`. The default is `default`. Give each instance a stable local `data-id` for selection. A repeated ID alone is a weaker hint. Forma checks that its rendered role agrees across screens, so a navigation button can share a name with the destination region.
- Compare like environments. Direction, platform set, viewport, locale, theme, text scale, variant, disabled, selected, expanded, busy and invalid states must match. A click target that loses keyboard access on the same anchored revision pair is still detectable.
- Define token requirements and required variants in [audit.json](audit.md#components-and-exceptions). The consistency check honors the same exact policy fingerprints and exceptions. Run the [full audit](audit.md) for coverage of required variants when the design spans multiple windows.

## Read a finding

Start with `target` and `selector`, then inspect the recorded `reference` revision, target and selector. Each `changes` entry names the CSS property or interaction cue and gives the expected and actual value. For example, a primary action may have moved from 12px to 8px corner radius and lost its keyboard tab stop. Verify the change in both views. Fix the shared component when the change is accidental. Document the reason and name the variant when it is intentional.

A matching prior target and selector take precedence. For a new screen, the comparison can use a matching part on the historical direction’s start view or another measured view of that revision. Otherwise Forma compares current peers. The most common style across distinct screens wins, then distinct states, then the starting state. Repeating a list row cannot outvote two independent screens.

- `baseline-drift` and `component-drift` are warnings for named components and roles, and review prompts for inferred IDs. They leave approval decisions to the reviewer.
- `missing-part` identifies a previously measured component or role that disappeared from the same view. `unmeasured-target`, `no-peer` and `no-baseline` identify gaps. Inspect unique controls separately and include matching states in the next run.
- `ok` means zero errors. Errors include explicit token or required variant violations, failed renders and truncated scans. `complete` requires a full target window, successful scans and usable comparisons on the requested views. It can still include individual `unpaired` elements. Check `measured`, `compared`, `againstBaseline` and `unpaired` before relying on the result.

## Investigate heavy or mismatched text

Check `typography.checked` for the number of visible elements with direct text and a matching loaded project font. `typography.unsupported` counts requested weights outside the loaded face descriptors. An advisory `font-weight-fallback` includes the selector, first CSS family, style, computed weight, loaded ranges, synthesis setting and text stroke width. Repeated occurrences with matching text styles and tags share one row per view. The row points to the first instance and gives a count.

For example, a heading may request 700 while an unlabelled `<strong>` inside it computes to 900. If the document loaded only 400 and 700, inspect that descendant before changing the whole scale. A 500 request against a single 400 face also merits inspection. Check inherited emphasis, verify that the intended face is bundled, and compare screenshots with weight synthesis disabled. A variable font covering 400 through 800 supports 550. Named parts also expose changes in synthesis, text stroke width and variation settings across screens and revisions.

This check uses the browser’s loaded face descriptors after fonts settle. It skips system fonts, generic fallbacks and families lacking a matching loaded style. It cannot establish the face used for an individual glyph, whether the browser synthesized a heavier outline or how a native app renders the same text. Use a matched reference capture for that comparison. These findings never block review. `typography.limited` flags a partial scan or a reporting limit. The probe skips documents with over 512 faces and reports up to 24 distinct samples per view with up to 32 loaded ranges each.

## Work through large projects

```sh
forma consistency service --targetLimit 24 --targetOffset 0
forma consistency service --targetLimit 24 --targetOffset 24
forma consistency service --targetLimit 24 --targetOffset 24 --offset 30 --limit 30
```

Use the returned `nextTargetOffset` until it is null. A window has 24 target views by default and at most 60. The direction start can be included as a comparison anchor when it belongs to the requested scope. Historical comparisons render matching prior views and the relevant prior start views. `anchors` and `baselineRendered` count these extra views. For a shared part outside a window and its start view, pass the relevant targets together.

`offset` and `limit` page the findings in the current window, with 30 rows by default and at most 100. Compare against `total` for this window. Each invocation rerenders the specified views. Pin the revision when paging.

During the normal Codex verification run Forma reuses the audit browser pass to summarize current peers and up to eight findings. Use the standalone operation for history, exact selectors, property values and pagination.

The probe measures initial views after fonts settle. It compares computed typography, colors, logical padding, gaps, borders, corner radius, rendered role, keyboard tab stop, cursor, pointer events and control height. It omits label-dependent widths. The browser scan is bounded at 5,000 descendants or 1,800 sampled elements per view. Use keys up to 100 characters, variants up to 80 and stable local anchors to keep selectors short. These measurements cannot establish creative quality, keyboard behavior, accessibility conformance or native hit areas. Inspect the actual design and exercise the interaction.
