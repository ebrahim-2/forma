# Compare local design references

Use this command when you have supplied screenshots of comparable products or your own earlier concepts. Choose a matching task, state, locale and viewport. Comparing a loading screen against a completed checkout says little about the design.

Create a JSON array of one to twelve PNGs. For example, a fictional entry for a file in the current working directory might look like this.

```json
[
  {
    "product": "Example travel search",
    "image": "references/available-stays.png",
    "url": "https://example.org/search",
    "notes": "The supplied image shows three prices next to a map.",
    "tradeoff": "A persistent map may make side-by-side comparison harder."
  }
]
```

Provide product, image and notes for every source. URL and tradeoff are optional. Use public attribution URLs without tokens or credentials. The URLs are never opened. Local image paths on the CLI resolve from the process working directory. MCP uses its configured workspace. Supply regular, single-link, non-interlaced PNGs, 96 to 10,000 pixels per side, up to 16 MiB and 12 megapixels per file and 48 megapixels per request.

```sh
npm run forma -- references wayfare --revision "$REVISION" \
  --key map-search/ready --sources @sources.json
```

Set `REVISION` to a saved project revision. The optional flags `--width`, `--height`, `--theme`, `--locale` and `--fontScale` describe the design view. The corresponding MCP tool is `forma_references`. The operation renders that exact revision in the offline QA browser. It leaves the project, review status and source files unchanged.

## Interpret each comparison

The version 1 response includes `target`, `design`, `comparisons`, `suggestedContribution` and `limitations`. Each comparison separates supplied fields from measured reference statistics, records the PNG checksum and includes evidence and a suggested next investigation.

* `samePixels` compares dimensions and decoded RGBA hashes. An identical image is a reason to check the source and provenance. A density-scaled version can have different raw pixels but very similar composition.
* `paletteOverlap` measures the shared fraction of pixels after quantizing each RGB channel into 16 bins. The displayed palette lists the six largest bins and their mean colors. White backgrounds often dominate. `accentOverlap` isolates bins whose mean channel range is at least 32. It is null when either image has less than 1% of these colors.
* Each image is averaged onto a 96 × 96 grid over white. `meanChannelDelta` is the mean absolute channel difference across that grid on a 0–255 scale. `edgeDensity` is the fraction of cells that differ by at least 24 in a channel from a neighbor below or to the right. `dominantRegions` reports the three highest edge concentrations in a three-by-three grid. These reflect local detail. A photograph can outweigh the primary button.
* `compositionOverlap` compares the distribution of edges over twelve rows and twelve columns. Fewer than twelve edge samples on either image yields null. Both palette and composition overlap sum the smaller mass in each corresponding bin. A shared distribution gives 1. If the larger aspect ratio is at least 1.15 times the smaller, compare matched crops before interpreting any placement differences.

There is no overall originality score. High overlap can reflect common controls, shared content or similar framing. Low overlap can result from changing a photograph. When edge overlap reaches 0.78, inspect the interaction model and hierarchy side by side. Try moving the main decision to a different step and reasoning from your own constraints. Independently compare what happens when the user makes a mistake.

## Use the draft responsibly

`suggestedContribution` passes the work journal’s research schema. Each source is a local observation. The draft records checksums and measurements, keeps product labels and attribution URLs unverified, and treats supplied tradeoffs as hypotheses. Free-form notes stay under `comparisons[].supplied`. Inspect the files, verify provenance and add actual product research separately before relying on claims about another product or its users. Retain uncertainty as an assumption.

Review the draft against the current discovery assignment. When that assignment is open, save only the revised contribution object and use `contribute PROJECT --revision SHA --report @research.json`. The comparison command never submits a contribution or grants approval.
