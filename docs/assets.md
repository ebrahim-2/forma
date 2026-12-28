# Make a brand kit

To pick from Hugeicons Free, Lucide or Tabler, draw your own icon or share a set with Codex, open **System → Icon studio**. The [icon guide](icons.md) covers standalone SVGs and project integration.

Generate from an exact project revision. With no direction, Forma uses the selected direction, then the recommendation, then the first. Both operations run locally and leave the revision unchanged. Use a fresh directory for each export. MCP exposes `forma_brand-kit` and `forma_assets` within the workspace.

```sh
npm run forma -- list
npm run forma -- brand-kit service --revision "$REV" --direction room --out ./identity
npm run forma -- assets service --revision "$REV" --kind font --out ./font-archive
```

Open `identity/preview.html` offline. Review color pairs and the full alphabet, examine the icons at 24 pixels and check the two illustration themes. The default export includes 65 assets. A kit is a proposal, so test the design in context before adopting it. The contrast readings apply to the measured token pairs. Decorative colors and art still need review.

## Art direction

Add `--spec @identity.json` to the generation command to use a custom recipe. This example draws a chair, limits the stock set to three icons and customizes one letter.

```json
{
  "name": "Sera",
  "color": "#07574d",
  "highlight": "#ee793d",
  "mark": "fan",
  "style": "expressive",
  "stroke": 2,
  "corners": "round",
  "ink": "duotone",
  "icons": ["calendar", "heart", "clock"],
  "custom": [
    {
      "id": "seat",
      "path": "M 4 18 H 20 V 11 H 4 Z M 6 18 V 21 M 18 18 V 21",
      "detail": "M 8 11 V 4 H 16 V 11",
      "source": "Host desk sketches"
    }
  ],
  "illustrations": ["arrival", "service", "invitation"],
  "font": {
    "family": "Table Numbers",
    "style": "dot",
    "weight": 84,
    "width": 96,
    "tracking": 26,
    "overrides": {
      "source": "Host desk lettering",
      "glyphs": {
        "S": [".####", "#....", "#....", ".###.", "....#", "....#", "####."]
      }
    }
  }
}
```

- Marks include `bloom`, `orbit` and `fan`. Type and motion use `compact`, `balanced` or `expressive`. Specify colors in six-digit hex.
- Choose `round` or `square` caps, a stroke from 1 to 3, and `accent`, `text` or `duotone` ink. Omit `icons` for all 24 built-ins, or supply an empty list for a fully original family. Add up to 64 custom icons using absolute M, L, H, V, Q, C and Z commands. Repeat each command and leave half a stroke of clearance on the 24-unit grid. The optional second path picks up the accent.
- The six editable scenes are `arrival`, `invitation`, `discovery`, `service`, `growth` and `delivery`.
- The OTF is an original modular **display** font. It covers printable ASCII from U+0020 through U+007E, with lowercase descenders and tabular numerals. Pair it with appropriate reading fonts for body text, accented letters, Arabic and other scripts. Styles are `dot`, `tile` and `bar`. Weight controls row height from 50 to 96 units. Width sets column pitch from 70 to 130 units. Tracking adds 0 to 180 units between letters on a 1000-unit em. Override any visible character using up to nine five-column rows. The seventh row rests on the baseline. Fill cells with `#` and leave empty cells as `.`.

Copy only `identity/kit/` into a project checkout. Import `./kit/brand.css` and reference `var(--forma-font)` at weight 400. Colors follow Forma's `data-theme` setting. Import SVG files directly, for example `import plate from './kit/light/illustrations/service.svg'`. Keep the JSON files alongside the artwork so another agent can inspect the recipe or regenerate the kit from its `spec`.

## Originals and licenses

`assets` lists project files with byte counts, SHA-256 digests and available provenance. Filter by `mark`, `icon`, `illustration`, `font`, `image`, `style`, `tokens`, `video` or `motion` (Rive). Use `--offset` and `--limit` to page the reply. An export includes all matching originals, related manifests, notice files and an `index.json`. A filtered archive can contain manifests describing additional files outside the selection. Treat imported files as untrusted.

For imported work, add a `forma-assets.json` beside the files. [Sera's font declarations](../examples/service/forma-assets.json) show the format. Paths are relative to the manifest. Use `assets` to get the current digest. Verify attribution before recording it. Missing declarations stay unknown. Changed bytes, conflicting claims or invalid manifests generate issues and suppress stale license fields. A matching digest connects the declaration to those bytes. It does not verify the declaration's truth.

The optional top-level `license` records the supplied license for generated work. Custom icons and modified fonts carry their own optional `license` on the custom icon or font overrides. Omitted licenses remain unknown. Preserve source notices and establish usage rights before distribution.
