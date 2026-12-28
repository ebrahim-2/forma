# Local creative helpers

See [brand kits](assets.md) for complete icon families, illustrations and an installable display font, and [Rive](motion.md) for interactive motion files. The smaller operations below are useful for quick variations.

The CLI command `generate` and MCP tool `forma_generate` return design material as data. Generation is deterministic, local and requires no account. There are no automatic project writes. An agent decides which ideas fit the product, incorporates them in the draft and checks the rendered result.

```sh
F=./skills/forma/scripts/forma
"$F" generate --kind palette --color '#ED9967'
"$F" generate --kind type --variant compact
"$F" generate --kind icon --variant route --color '#203B83'
"$F" generate --kind illustration --variant learning --theme dark --color '#116456'
"$F" generate --kind motion --variant expressive
```

- **Palette** preserves the original hex brand color, interpolates tones in OKLab and computes text, accent, muted and action-label contrast on the returned sRGB backgrounds. Four ratios are reported. They apply to solid swatch pairs. Verify actual typography, transparency, hover, focus and image overlays in the design.
- **Type** creates a six-role rem scale and line-height suggestions. Choose `compact`, `balanced` or `expressive`. This is typography configuration. Supply locally licensed typefaces for the actual product.
- **Icon** returns a matching 24-unit SVG from eight original drawings. Variants include `compass`, `route`, `table`, `bell`, `stay`, `seedling`, `hourglass` and `sun`. The stroke uses the generated accent for the selected theme.
- **Illustration** returns one SVG in `light` or `dark`. Choose `finance`, `learning`, `travel`, `health`, `football`, `inbox`, `delivery` or `calendar`. For the original coastal village, use `coast`, `stay` or `oia` as before. Prefix any other landscape seed with `coast-`, such as `coast-sunrise`. [Illustration studio](illustrations.md) supports custom subjects and exports both themes with an asset manifest.
- **Motion** creates CSS for an entrance treatment and its duration, easing and displacement tokens. Variants match the type settings. Applying `.forma-enter` animates only when the browser reports no reduced-motion preference. Test navigation and content visibility before adopting the treatment.

Save an SVG from a CLI response into a fresh draft path, then import it from a React entry.

```sh
"$F" generate --kind icon --variant compass --color '#116456' \
  | node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(0)).svg)' > draft/compass.svg
```

The [tests](../tests/creative.test.ts) exercise 250 palette and theme combinations, parameter rejection, seeded reproduction, browser rendering of the vectors, and toggling the browser's reduced-motion setting.
