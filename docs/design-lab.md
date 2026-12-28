# Design lab

Open a project and choose **System → Design lab**. The selected version stays unchanged as you inspect it. **Ask Codex to review** adds a comment to the current version. It never sends a prompt to an outside service. Read comments in Codex and check the proposed change in Forma.

## Test three ways to make a decision

In **Explore**, choose a task screen. Forma uses the state goal, acceptance criteria and next actions to outline three alternatives. Try the most important action first, a comparison before committing, and a preview that changes as inputs change. Use these as prompts, or replace them if the product calls for a different approach. The current path counts come from declared transitions. Confirm real interactions separately.

Ask Codex to build the strongest ideas as interactive directions with the same data. Compare the first meaningful choice, how the person recovers and what is saved. For an enhancement, preserve the agreed shell. For a redesign, include the original experience as a baseline.

## Compare what actually rendered

1. Have Codex check the project. In **Review**, choose the state and an optional earlier version, then **Review screens**. Click the state name below an example to open it on the canvas.
2. Use **Grayscale** to inspect hierarchy and **Blur** to compare visual weight. Switch back to **Original** and **Actual size** to check the words, type, alignment and focus affordances. Look for repetition that makes two alternatives effectively the same.
3. At the same size, locale, theme and text scale, Forma counts changed pixels across versions and identifies added or cleared check messages. A missing baseline image stays unverified. If an earlier check failed, inspect its recorded view before concluding that a problem has gone away.
4. Describe one change and its intended effect in a comment. Ask Codex to repair it, rerun the same views and inspect the result. Preserve the parent version.

Across directions, the comparison groups starts, shared requirements or direction-relative state keys. Confirm that they really represent the same decision. Edge overlap compares horizontal and vertical detail in a 12 × 16 grid. Similar placement can be intentional, and a large visual change can still leave a task confusing. The tool does not score taste or predict a winner.

The default review samples 12 states. Choose a task screen to put it first. Each state uses one checked view, prioritizing failures. Later spot checks take precedence at the identical target. The asset inventory covers source files and declared provenance. Check individual glyphs and rendered components before inferring where these assets appear.

## Discover interruptions and collect human evidence

**Recovery** runs an isolated Chromium test on up to eight states of the selected direction. It tries controls, interrupts a flow and records evidence on return. Changed values are leads. Confirm intentional resets, rerun the reported steps and add important cases to simulation.json. Requires a local Chrome or Playwright Chromium installation. See [Journey Lab](journey-lab.md).

**Blind comparison** creates individual offline pages for two to six checked alternatives. Give each reviewer a different participant.html and keep private.json local. Inspect text and imagery for identifying details before sharing. Codex can also add a matching local PNG exported from another design tool. The results measure reported preference and first actions on still screens. Use actual task observation for interaction success. See [comparison packs](comparison-pack.md).

## Use Codex

The CLI and MCP accept the same operations. Replace PROJECT, SHA and PARENT with values from the project history.

```sh
F=./skills/forma/scripts/forma
"$F" product-review PROJECT --revision SHA --key screen/state --baseline PARENT
"$F" journey-lab PROJECT --revision SHA --direction DIRECTION --limit 12
"$F" studio-asset PROJECT --revision SHA --ticket UUID --checksum CHECKSUM
```

From **Creative tools**, export a kit and select **Share with Codex**. The resulting project comment contains an export ticket and checksum. The CLI checks the project, revision, receipt and content hashes. Treat the recipe as data. Import only reviewed, licensed assets into a draft. A shared recipe never changes the project by itself.

| Need | Tool |
|---|---|
| Inspect the existing identity and create themed assets | [Brand studio](assets.md) |
| Choose or draw icons | [Icon studio](icons.md) |
| Create light and dark SVGs with editable paths | [Illustration studio](illustrations.md) |
| Shape Arabic and Latin text with a named variable font | [Type studio](type-studio.md) |
| Design an interactive Rive scene with a reduced-motion version | [Motion studio](motion.md) |
| Import explicit production mappings into a review draft | [Design sync](design-sync.md) |
