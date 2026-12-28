# Illustration studio

Choose **System → Illustration studio** to draw product artwork for the selected direction. The studio uses the brand palette, with optional local overrides. Send a changed palette from **Brand studio** to update both colors. Check light and dark previews, select a transparent or solid background and choose **Export illustrations**. The two SVGs use the same geometry.

Choose **Edit layers** to turn any subject into editable paths. **Import recipe** reads a previously exported `recipe.json`. Applying a recipe replaces the current draft. Switch to a preset and use **Custom draft** to restore the last saved custom artwork. These drafts stay on this device, scoped to project, version and direction. Use **Share with Codex** after exporting to attach a reference to the current project.

## Generate a set

The CLI command `illustrate` and MCP tool `forma_illustrate` take a recipe in `spec` and a new directory in `out`. Save the following recipe as `art.json`.

```json
{
  "subject": "calendar",
  "style": "paper",
  "primary": "#3054A5",
  "accent": "#FFA425",
  "background": "transparent"
}
```

```sh
npm run forma -- illustrate --spec @art.json --out ./booking-art
```

- **Subjects** include `calendar`, `football`, `finance`, `learning`, `travel`, `health`, `inbox`, `delivery` and `custom`.
- **Styles** include `paper` for full color, `outline` for ink with accent highlights and `duotone` for brand-derived tones.
- **Output** includes `preview.html` and an editable `recipe.json`. Copy the `illustrations/` folder into a design source directory. It contains both SVGs and `forma-assets.json` with checksums, themes, dimensions and source details.
- **Review** the actual surface behind a transparent SVG. Check each theme and provide a localized text alternative in the consuming app if the artwork conveys information.

## Draw a custom subject

Use `custom` for an original scene or append layers to any named subject. Each layer is one absolute path. This short example draws a folded tent.

```json
{
  "subject": "custom",
  "description": "Tent",
  "source": "Original campsite drawing",
  "layers": [
    { "path": "M35 197 L121 41 L227 41 L325 197 Z", "fill": "primary" },
    { "path": "M35 197 L121 41 L210 197 Z", "fill": "accent" },
    { "path": "M83 197 L121 98 L161 197 Z", "fill": "paper" },
    { "path": "M121 98 V197", "strokeWidth": 2 }
  ]
}
```

Use 1–64 layers in back-to-front order on a 360 × 244 artboard. Start with `M`. Repeat each command explicitly, using spaces between numbers. The supported commands are `M L H V Q C Z`. All points, including curve handles, must be inside the artboard. Each path can contain up to 8,192 characters. Raw XML, scripts, external resources and pasted SVG files are unsupported.

Set `fill` and `stroke` to `ink`, `paper`, `primary`, `accent`, `muted`, `shade`, `none` or a literal `#RRGGBB` color. Tokens follow the selected theme and style. Literal colors stay fixed. Optional `strokeWidth` is greater than zero and at most 32. Optional `opacity` is greater than zero and at most 1.

Include a `source` for any custom layers. Set `license` when known. A missing license on custom work remains unspecified in the exported manifest. Check usage rights before distributing artwork.
