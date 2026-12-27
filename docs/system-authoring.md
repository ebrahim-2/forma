# Authoring a design system

Run `forma system PROJECT` before changing shared controls. It reads a single revision. Projects without authored guides still return their existing rules, token values, declared components and screen states. Use `--revision SHA` to inspect an earlier design.

```sh
forma system service --direction book
forma system service --component arrival
forma system service --token selected --limit 8
forma system service --key book-find/ready
forma observe service --key book-find/ready --steps 0 --element arrival
```

The MCP equivalent is `forma_system` with the same arguments, including `id`. Each result collection has `total`, `offset` and `items`. The same offset and limit apply to each collection independently. The default limit is 12 and the maximum is 100. Use `--component ID` for the full guide, including optional example code. The default catalog gives summaries and counts.

Direction, key, component, token, requirement, platform and flow filters intersect. Pattern keys, decision targets and variant examples are restricted to the matching states. Rules from `system` and notes from `decisions` apply project-wide. A token filter finds directions that define it. A component filter finds screens that declare it. Neither proves what appears at a particular instant. Inspect the rendered example with `observe` and check the screenshot.

## Write guides alongside the design

Add an optional top-level `library` to the draft manifest. For React edit `project.json`. For FDL v2 edit `design.fdl.json`, where `components` defines the actual reusable UI and `library.components` explains its use. Preserve existing entries when revising. Publish the draft with the normal revision-pinned `propose` or `fdl` command.

This partial example fits Sera in `examples/service`. Merge its outer object into a draft to document how hosts choose an arrival time.

```json
{
  "library": {
    "tokens": {
      "selected": {
        "group": "Selection",
        "description": "Emphasize the current table. Pair the color with a shape or a written choice so a host can distinguish selection from availability."
      }
    },
    "components": {
      "arrival": {
        "summary": "Change the party’s arrival in 15-minute increments.",
        "usage": "Use the slider when the room plan leaves space for a time scale. Use compact arrows when the booking ledger already shows the full time range.",
        "avoid": "Keep visit length separate. Changing arrival should preserve the requested duration.",
        "accessibility": "Expose the actual clock time as the slider value. Label each arrow with the time change and disable it at the corresponding boundary.",
        "anatomy": ["Current time", "Quarter-hour control", "Start and end limits"],
        "variants": [
          {
            "name": "Room slider",
            "description": "Scrub through the evening to see which tables open up.",
            "key": "room-find/ready",
            "anchor": "time"
          },
          {
            "name": "Ledger stepper",
            "description": "Move one interval with either arrow beside the current time.",
            "key": "book-find/ready",
            "anchor": "arrival"
          }
        ],
        "code": "<ClockStrip {...clock} />"
      }
    },
    "patterns": [
      {
        "name": "Recover a conflicting reservation",
        "guidance": "When the chosen table becomes unavailable, preserve the party and time. Offer a compatible replacement and let the host verify it before confirming.",
        "keys": ["book-conflict/ready", "book-review/ready"]
      }
    ]
  }
}
```

## Keep the library grounded

- Document actual direction token names, including case. Group them by role. An optional `alias` names another token in every direction defining the documented one. Alias chains must be acyclic. The query reports both literal values so you can check intentional divergence. Aliases are documentation only and never rewrite preview values.
- Match component IDs to `screen.components` or a component used in FDL. Each variant needs a unique name within its component and a real `screen/state` on a declaring screen. Use the exact `data-id` as the optional `anchor`. Forma checks the state reference at import time. Verify the anchor in a rendered preview. Treat `code` as plain text.
- Give each pattern a unique name, task-specific guidance and at least one distinct state key. Preserve the reasons and rejected alternatives in `product.decisions`. Link them to the affected states so `forma why` can explain the choice.
- Review `gaps` for uncovered tokens and missing component guidance or examples in the current scope. Document the conventions that affect reuse. Confirm behavior with `forma check`, then inspect visual details and accessibility separately.

The library is limited to 1 MiB, 500 component guides, 2,000 token guides and 128 patterns. Each component can have 32 anatomy entries, 64 variants and 16,000 characters of example code. Each pattern can reference 128 states. Names and group labels allow 120 characters, prose fields 2,000, and anatomy entries and anchors 300. Run `forma schema` or `forma fdl-schema` for field definitions.

## Reuse a local version

A saved project revision is also a version of its system. The receiving project stores its own token values, portable guides, rules and React files. It can continue working if the original project is offline or missing. One active link per receiving project records the original project, exact revision, source direction, destination direction and explicitly retained overrides. No background update changes a design.

In the desktop app, open **System → Libraries**. Choose the destination direction in the sidebar, then a source project, version and direction. Select **Preview impact**. Read the incoming values, affected state list and module dependencies. Clear any unwanted changes, then select **Recheck impact**. **Keep current** discards the preview. **Adopt version** creates a reversible design revision. Changing the active link leaves other tokens and files in place. Use the same process for upgrades.

The CLI operation is `library PROJECT --revision FULL_SHA --spec @request.json`. The matching MCP tool is `forma_library` with `id`, `revision` and a `spec` object. Use the recipient's full revision in both cases.

- `{"action":"catalog"}` lists available source projects.
- `{"action":"inspect","source":{"project":"service","revision":"DONOR_SHA"}}` lists versions and directions.
- `{"action":"inspect"}` returns the recipient's module dependencies and asset provenance.

To preview a version of Sera’s booking ledger, replace both placeholders with the source revision and recipient direction.

```json
{
  "action": "preview",
  "plan": {
    "kind": "adopt",
    "project": "service",
    "revision": "DONOR_SHA",
    "direction": "book",
    "target": "TARGET_DIRECTION",
    "skip": ["Token:ink"]
  }
}
```

Review the returned items, affected states and module imports. To apply, resubmit the identical plan with `"action":"apply"` and the preview's top-level `checksum`. Changing an input requires another preview. Repeating the same apply request returns the saved revision. A different writer changing the base requires a fresh review. After adoption run the design checks and review the affected screens. An impact preview uses dependency fingerprints and does not certify visual correctness.

Token values are scoped to the selected direction. Token descriptions, project rules, modules and guides can affect other directions. Component guides transfer for matching local component IDs or bound modules. Local variants retain their destination state anchors. The source's pages, pattern anchors, product decisions and asset files stay in the source. Use the separate assets workflow for authorized media and attribution. To keep a local override across releases, uncheck the change before adoption. Programmatic upgrades to the same link inherit the previous skipped set when `skip` is omitted. Review the next preview for any local edits since adoption.

## Bind React source

Open a component in **System → Components**. Choose **Bind React module** or **Replace module**. Select a self-contained JSX or TSX file up to 256 KiB, name its default or PascalCase export and record its origin and reuse license. The CLI and MCP accept the source text directly.

```json
{
  "action": "preview",
  "plan": {
    "kind": "bind",
    "component": "notice",
    "symbol": "Notice",
    "source": "Example host application, notice component v1",
    "license": "Apache-2.0",
    "code": "export function Notice({children}) { return <p data-id='notice'>{children}</p> }"
  }
}
```

Use the same checksum procedure to import the file as `Library-notice.tsx`. Forma checks module syntax, the requested export and permitted dependencies using the isolated preview compiler. The binding records its SHA-256 digest and origin. The project may store up to 100 modules. A binding ID is a lowercase slug of at most 72 characters.

Ask Codex to import the named export from `./Library-notice` in the intended screens and add the component ID to their declarations. FDL React slots require default exports. Existing imports of the same module receive replacements automatically. A new binding alone cannot rewrite arbitrary application markup or infer props. For modules using application services, CSS imports or unsupported packages, bring a dedicated presentation component with explicit props. Only React, React DOM and Lucide dependencies are supported. Verify the components in working screens with real interaction checks. Record actual implementation evidence separately.

**System → Assets** reports files, hashes, origin, licenses and the screen entries that depend on each file. A shared entry can include media used by only some states. If a file no longer matches its declaration, Forma hides the former attribution and highlights the discrepancy. See [Asset authoring](assets.md).
