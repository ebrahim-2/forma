# Type studio

Use **System → Type studio** to build a variable family for an Arabic, Latin or bilingual product. Type studio loads one local master on demand. Choose Sans for the widest range of proportions, or Kufi for more geometric shapes. Select Title, Body or Label in the proof, adjust its weight, width and size, then check the light and dark examples with your own words. Settings stay local to the project and direction in this browser.

The proof checks the font's character map for every sample, including the family name, vowels and both numeral sets. A warning lists characters that would need a fallback. Inspect line breaks, marks and joining on the intended surface too. Character coverage alone cannot establish layout quality. Use tabular numerals for aligning amounts where the font and script support them.

Choose **Export type**, then **Share with Codex** to attach the export receipt to a comment. Exporting leaves the project revision unchanged. The older modular Latin display lettering remains available in the brand kit.

## Generate from a recipe

Save a JSON recipe as `type.json`. Every field is optional.

```json
{
  "family": "Rihla",
  "face": "sans",
  "sample": "رحلتك القادمة · Next departure",
  "numerals": "tabular",
  "title": { "weight": 680, "width": 91, "size": 38 },
  "body": { "weight": 420, "width": 100, "size": 17 },
  "label": { "weight": 560, "width": 100, "size": 14 }
}
```

```sh
npm run forma -- type-kit --spec @type.json --out ./rihla-type
```

Use a fresh output folder. Choose a distinct family name of up to 38 Arabic or ASCII Latin letters, digits and spaces, starting with a letter. Weight ranges from 100 to 900. Width ranges from 63 to 100 for `sans` and stays at 100 for `kufi`. Size ranges from 11 to 96 pixels at the default root size. These three controls take integers. Numerals can be `tabular` or `proportional`.

Open `preview.html` offline. Copy the **whole** `type/` folder into a checkout to keep the font, CSS, source credits, license, asset manifest, role tokens and editable recipe together. Import `./type/type.css` in the design. Apply `.forma-type-title`, `.forma-type-body` and `.forma-type-label` where appropriate. The CSS uses rem sizes and unitless line heights. For native implementations, load `type/brand.ttf` and read the role coordinates in `type/tokens.json`. Set the writing direction and language on each text block.

## What changes inside the font

The generated TrueType file is a derivative of [Noto Sans Arabic 2.012](https://github.com/google/fonts/tree/main/ofl/notosansarabic) or [Noto Kufi Arabic 2.109](https://github.com/google/fonts/tree/main/ofl/notokufiarabic). Forma writes a new family identity and named variable instances for the chosen weight and width coordinates. Regular remains the default. Roles that share coordinates share an instance. Size, line height and numeral choices live in the CSS and tokens.

The original outlines, Arabic substitutions, mark positioning, character map and axis variation data are preserved. Keep the supplied SIL Open Font License 1.1 and attribution files with the generated font when redistributing it. The source masters and their original licenses live in [fonts](../fonts/).
