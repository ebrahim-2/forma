# Rendered design audit

Run `npm run forma -- audit wayfare` for the current revision, or supply `--revision SHA` for a saved version. The MCP equivalent is `forma_audit`. Use `--offset 30 --limit 30` to inspect the next page. The command reads a snapshot and leaves the library unchanged. Each invocation measures the requested views again.

By default Forma opens every declared state with its direction’s dimensions, English, light theme and normal text. It also samples each starting state in Arabic, with double-sized text, and at 320 CSS pixels wide for web screens. These are separate probes. Explicit targets replace that list. For example, inspect Arabic on a narrow screen and compare it with the equivalent English view.

```sh
npm run forma -- audit wayfare --targets '[{"key":"map-search/ready","width":320},{"key":"map-search/ready","width":320,"locale":"ar"}]'
```

## Read the evidence

The version 1 result includes the project ID, revision, renderer, source counts, scope, requested and rendered view counts, severity summary and limitations. `findings` has 30 rows by default. The complete count is `total`. Each row contains a code, severity, state key, full target, evidence, repair and fingerprint. Selector and platform are included where available. Identical advisories on the same element across environments are combined with their other targets and fingerprints under `alsoSeen`. Errors retain individual rows. Check `recurring` before fixing a shared component.

* **Error** means the preview failed, the standard view had clipped or overlapping text, or an explicit variant or token requirement was violated. `ok` means zero active errors. The separate [QA run](qa.md) also checks accessibility, navigation and interactions.
* **Warning** calls for verification of a measured risk such as an undersized control, unexpected RTL direction, layout under stress, or inconsistent styling in an identified component.
* **Review** asks for judgment. Repeated panels, pill shapes, gradients, frosted layers, boilerplate, similar typography and competing buttons can be intentional. Try removing one treatment and repeat the primary task before changing a shared design system.

`comparisons` compares the first sampled start view in each direction when locale, theme and font scale agree. Roles, role plus normalized geometry on two offset grids, and declared reachable route shapes use multiset overlap, twice the shared occurrences divided by the combined count. A missing signal is null. At least three marks on each side, layout overlap of 0.80 and role overlap of 0.85 trigger a similarity prompt. These thresholds are Forma heuristics. A palette swap leaves geometry intact. A different route sequence can change experience even with similar geometry. Compare the actual setback and recovery manually.

## Components and exceptions

Add stable `data-component="save"`, `data-variant="primary"` and `data-id="checkout-save"` attributes to rendered elements. The default variant is `default`. A data ID matching a component declared on the screen also identifies that component. Otherwise, recurring control classes suggest families for review only. Forma compares computed styles within the same direction, viewport, locale, theme, text scale, role, selection, disabled state and variant. The `components` inventory includes inferred families, observed variants and the count of additional styles. A near-token warning only suggests inspecting a repeated, slightly different color.

Optionally add a versioned `audit.json` next to `project.json`. Use existing direction IDs and exact token names.

```json
{
  "version": 1,
  "components": [
    {
      "direction": "shortlist",
      "component": "save",
      "requiredVariants": ["primary", "busy"],
      "bindings": [
        {"variant":"primary", "property":"backgroundColor", "token":"brand", "theme":"light"}
      ]
    }
  ],
  "exceptions": []
}
```

Bindings accept opaque hex or integer rgb() for color and backgroundColor, px values or zero for borderRadius, paddingInlineStart and fontSize, and numeric fontWeight. Font-size bindings are tested at normal scale. A binding with no eligible sample generates a warning on a full run. Request a dark target explicitly to test a dark-only binding. Missing variants are inferred only after a complete run. An invisible or unmounted variant cannot satisfy the requirement. Add an explicit state for a transient interaction that must be reviewed.

To record an intentional exception, add an object such as `{"fingerprint":"8f41e3ba8ddb1d2ac3005701","reason":"The confirmation state uses a separate reviewed success color."}` to `exceptions`. Copy the actual fingerprint from the finding. Changes to measured evidence, target, selector or rule require fresh review. Applied exceptions retain the reason and original evidence. Unmatched entries on a full run merit cleanup. A subset can leave unrelated exceptions unobserved. Render failures and truncated scans cannot be waived. Exceptions do not change the independent QA report or approve a design.

## Platform interpretation

* Apple lists a 44 × 44 pt iOS and iPadOS default and a 28 × 28 pt minimum. Forma requests review below the default and raises a warning below the minimum. See [Apple’s accessibility guidance](https://developer.apple.com/design/human-interface-guidelines/accessibility) and [button hit regions](https://developer.apple.com/design/human-interface-guidelines/buttons).
* Android recommends 48 × 48 dp tap targets. [Compose can extend the hit area beyond the visible control](https://developer.android.com/develop/ui/compose/accessibility/api-defaults). CSS rectangles are an early proxy. Verify both native platforms in their actual units and with real hit testing.
* The web check uses the [WCAG 2.2 target size and spacing test](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum). A box smaller than 24 × 24 CSS pixels is flagged if its centered 24px diameter circle intersects another target or another small target’s circle. Inline prose links are skipped. Review equivalent controls, user agent and essential exceptions manually. Shapes, transformations and partially hidden controls can change effective hit areas. The scan samples visible enabled control centers, including wrapping labels for common checkbox and radio layouts.
* The [W3C reflow guidance](https://www.w3.org/WAI/WCAG22/Understanding/reflow) motivates the narrow web probe. Tables and maps may need local two-dimensional scrolling. For RTL, inspect inherited direction, physical left alignment and stationary landmark controls. Check [W3C direction and logical property guidance](https://www.w3.org/International/questions/qa-html-dir.en.html) and [Android’s RTL guidance](https://developer.android.com/training/basics/supporting-devices/languages). A map, mixed-language name or media timeline may need a deliberate exception.

The audit uses the same offline, sandboxed Chromium preview as QA. It accepts declarative data only. Each view gets up to 18 seconds. The style scan examines at most 5,000 descendants or 1,800 sampled elements and reports truncation. It cannot establish translation quality, usability, accessibility conformance, native behavior, or whether a design should ship.
