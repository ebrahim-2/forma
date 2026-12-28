# Choose or draw icons

Open a project, choose **System → Icon studio** and select the design direction at the left. The packs load locally when needed.

1. Pick **Hugeicons**, **Lucide** or **Tabler**. Search by English name, or try a supported Arabic keyword such as حجز, ملعب or إيرادات. Switch families to compare results for the same query.
2. For an original drawing, choose **Custom**. Click points on the 24 × 24 grid, or move with the arrow keys and press Enter. Use **New stroke** for a disconnected line. The path field accepts explicit absolute M, L, H, V, Q, C and Z commands, up to 3,000 characters. Leave room for half the stroke width around every point. Supply a source and any license that applies. Full SVG documents are unsupported.
3. Give the icon a role such as `reserve` and choose **Add to set**. Select a saved icon to change it. Color, size and outline weight apply to the whole set. Filled areas keep their shape. Check legibility at actual size.
4. **Copy SVG** includes credit in SVG metadata. Keep the notices when optimizing files. **Copy recipe** gives you the complete JSON for a set of up to 64 icons. The working set lives in local app storage, keyed by project and direction. Back it up with the recipe before moving devices.
5. **Share with Codex** saves a local comment on the latest revision. It leaves the artwork intact. Ask Codex to apply the shared set to the chosen direction in a draft. For sets over the comment limit, paste the recipe into Codex.

## Use from Codex

```sh
npm run forma -- icons --query booking --limit 8
npm run forma -- icons --family hugeicons --query ملعب
npm run forma -- feedback PROJECT
npm run forma -- icons --spec @choice.json --out ./chosen
```

For a shared set, save the JSON line below the matching `Forma icons · DIRECTION` comment as `choice.json`. Or start with this example.

```json
{
  "size": 24,
  "color": "#192e4d",
  "stroke": 1.5,
  "icons": [
    { "id": "reserve", "icon": "hugeicons:calendar-01" },
    { "id": "pitch", "path": "M3 5H21V19H3Z M12 5V19 M3 9H6V15H3 M21 9H18V15H21", "source": "Original court sketch" }
  ]
}
```

Use a new output directory. Inspect `chosen/preview.html`, then copy the whole `chosen/icons/` folder into the draft with its manifest, notices and recipe. Keep filenames unique and preserve any existing assets. Import an SVG with `import reserve from './icons/reserve.svg'`. Put it beside a text label using `<img src={reserve} alt="" />`. Give icon-only buttons accessible names. Check arrows in the reading direction, including RTL. Run the project checks and inspect the changed screens.

The same operation is available over MCP as `forma_icons`. Omit `out` for inline SVG and notices. Search accepts `query`, `family`, `offset` and `limit`. Rendering accepts `spec` and optional `out`. It works without an open project.

## Sources

The installed packs contain 6,114 [Hugeicons Free](https://github.com/hugeicons/hugeicons) icons, 2,204 [Lucide](https://github.com/lucide-icons/lucide/blob/main/LICENSE) icons and 7,027 [Tabler](https://github.com/tabler/tabler-icons/blob/main/LICENSE) icons. The lockfile pins each Iconify JSON package. The CLI records pack versions and source links. Paid Hugeicons styles are excluded. For custom work, confirm the rights to any material you supply.
