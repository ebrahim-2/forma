# Bring a production design system into Forma

Use `design-sync` to inspect a local product and prepare a reviewable design checkout. It reads selected design declarations, fonts, images and React modules. It leaves the production tree and the live Forma revision unchanged. For implementation status, state mappings and test evidence, use [app sync](sync.md).

## Discover and select

Run these examples from the Forma checkout. Set `PROJECT`, `REV`, `DIRECTION` and `APP` to the project ID, full Forma revision, direction ID and local production source folder. Under MCP, `forma_design-sync` uses the same fields, including `id` for the project. Both folders must be inside the configured workspace for MCP.

```sh
npm run forma -- design-sync "$PROJECT" --revision "$REV" --direction "$DIRECTION" \
  --platform web --from "$APP" --out ./inventory
```

Read `inventory/report.json` for detected symbols, file paths, source SHA-256s, original literals and resolved values. Omitting `--out` writes nothing. The response pages declarations with `--offset` and `--limit`. The saved report contains the whole inventory. Keep reports private if the app contains internal design details.

Save a mapping as `sync.json`. Choose targets using lowercase slugs. Replace the example file names with paths relative to the production folder.

```json
{
  "tokens": [
    { "file": "styles/theme.css", "name": "--brand-ink", "target": "ink" },
    { "file": "design/tokens.json", "name": "space.medium", "target": "space-m" }
  ]
}
```

The scanner understands common literal declarations in CSS, nested design-token JSON, Swift (`ios` and `macos`), Android XML and Compose (`android`), and Dart (`flutter`). It follows unambiguous same-file CSS variable and JSON aliases. It translates ARGB hexadecimal values to CSS channel order, dp to px and sp to rem at a 16 px base. Check platform scaling and colors in the preview. Dynamic themes, cascades and computed expressions need manual review. Duplicate values that disagree, missing names and cyclic aliases are marked unresolved. Pin an optional `sha256` on a token to require that exact source file.

## Licensed assets and React bindings

Add the following arrays to the same spec as needed. Replace each placeholder with the corresponding 64-character lowercase SHA-256 digest. Use the scanned source hashes for modules and `shasum -a 256` on reviewed binary and license files. Confirm that copying the selected files is permitted and include all required notices.

```json
{
  "assets": [
    {
      "file": "media/Display.ttf",
      "target": "display",
      "source": "Brand package 3.1",
      "license": "OFL-1.1",
      "sha256": "FONT_SHA256",
      "notice": { "file": "media/OFL.txt", "sha256": "LICENSE_SHA256" }
    }
  ],
  "bindings": [
    {
      "file": "src/Badge.tsx",
      "component": "status-badge",
      "symbol": "Badge",
      "source": "Design library 1.8",
      "license": "MIT",
      "sha256": "MODULE_SHA256",
      "notice": { "file": "LICENSE", "sha256": "NOTICE_SHA256" }
    }
  ]
}
```

Each import requires an explicit source, license and hash. The optional `notice` copies an additional UTF-8 license or credit file. Forma checks file signatures for PNG, JPEG, WebP, GIF, TTF, OTF, WOFF and WOFF2. Assets enter a direction-specific folder with a manifest and attribution. A binding copies a reviewed, self-contained TSX file into the project-wide component library. The isolated Forma compiler checks its named or default export without running the module. Inspect the actual code before proposing or rendering. Discovery never imports a component based on a guessed name.

## Review the checkout

```sh
npm run forma -- design-sync "$PROJECT" --revision "$REV" --direction "$DIRECTION" \
  --platform web --from "$APP" --spec @sync.json --out ./review
```

Choose an unused output folder in an existing parent outside the production app. Review `review/report.json` and `review/draft/`. A report shows the base pin, before and after values or fingerprints, proposed action and changed-file hashes. With explicit mappings, the draft contains the full project, including regenerated FDL files when applicable. It does not rewrite React screen imports. Connect approved tokens or components where needed.

| Status | Default action |
| --- | --- |
| New | Add to the draft. |
| Aligned | Track the source hash for future comparisons. |
| Incoming | Update a value that is still at its last imported version. |
| Local override | Keep a pre-existing value, local edit or deletion. |
| Conflict | Keep the local version when both sides changed. |
| Source changed | Keep the local version when a different source would supply a different value. |
| Unresolved | Leave the target alone. |

For an intentional replacement, set `"replace": true` only on that mapping and produce another fresh review. An unresolved token cannot be forced. Missing or changed pinned files require a new review. Keep `design-sync/state.json` in the checkout to preserve comparison history across revisions. Partial mappings preserve prior entries.

After reviewing the draft and its integration, publish with a unique request ID against the original revision.

```sh
npm run forma -- propose "$PROJECT" --revision "$REV" --from ./review/draft \
  --message "Adopt reviewed production tokens" --request sync-reviewed-1
```

For reuse across other projects, select the reviewed revision in **System → Libraries**. Existing product-level overrides remain visible during library adoption.
