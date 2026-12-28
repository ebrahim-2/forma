# From a brief to a decision

Use the [Forma skill](../skills/forma/SKILL.md) in Codex. A useful first request is “Show three ways to reserve the last court. Keep the player’s name if someone else takes the time. Let me try the alternatives before I choose.”

The desktop stays focused on the canvas and comments. Codex follows the next assignment from `forma run PROJECT`. The CLI and MCP tools work with the same local library. Replace PROJECT and SHA with the project ID and full current revision. Use a new destination for each export.

## Start with evidence

1. Inspect the current product, feedback and constraints. Use `forma taste PROJECT` to see prior choices, pin history and active design tokens. Check added, removed or changed token values against the approved revision. A direction choice by itself says little about individual type sizes or colors.
2. Research the same decision and failure in other products using authorized sources. Capture the behavior, downside, original adaptation and acceptance test. [Patterns](patterns.md) separates citations from hypotheses. [Reference images](references.md) let you compare composition and color locally. Forma never fetches attribution links.
3. Render two to eight [studies](studies.md) of a task and its setback. Use the same data for each. For trusted drafts set `interactive` to true to try the alternatives side by side. The shortlist checks action evidence and visual differences. A designer still needs to judge hierarchy, fit, originality and accessibility. Translate the strongest options into separate working journeys in the project.
4. Give one direction a coherent family of assets. Use original icon paths, an illustration vocabulary, a photography brief and a motion curve with a reduced-motion alternative. The framing guide describes the intended shot. Use licensed or original photographs.
5. Check the actual [rendered roles and component states](consistency.md) and replay an [interrupted task](simulation.md). Add critical task specifications to the root of the draft as a JSON array in `simulation.json`. At verification, `run --mode advance` checks every saved task. A failed invariant sends the draft back for repair. The separate `check` command reports preview QA alone.

## Check typography before changing the brand

Inventory the actual app fonts and their registered weights. Match each role, script and size at the intended viewport. Inspect the text at 100% and at native pixel density. Check text inputs and button labels as well as headings. A browser can choose a neighboring weight when the requested face is missing. Nested bold elements can also raise the computed weight.

Use `forma consistency PROJECT` and inspect `typography`, `font-weight-fallback` and the reported selectors. For a multilingual design, repeat with explicit locale and theme targets. Load the matching faces and test with synthetic weight disabled. Check the result again in the target engine. A count of zero only covers the custom faces the probe could measure. It cannot establish exact native glyph rendering.

## Get a fresh critique

After a full check, the lead exports a neutral task and a local folder of full, unmasked screenshots.

```sh
forma art-review PROJECT --revision SHA --task "Reserve a court and recover from a lost time." --out review-01
```

Give a fresh reviewer **only the contents of review-01**. Use an isolated agent without inherited planning context when available. Avoid names and recommendations in the task and folder name. The letters are shuffled. Each number labels a sample within a direction. The PNGs are re-encoded without original filenames or text chunks. Product names and private content visible in the image remain visible. Keep this folder local and use synthetic data.

By default the set includes up to four views per active direction, prioritizing entry, likely setbacks and outcomes. Inspect the remainder with `design-review`. For exact coverage provide `--targets @keys.json` with an array of one to six state keys per direction, and repeat the same option when decoding. All views must use comparable capture settings. The reviewer fills in `response.json` following `REVIEW.md`. Record a real reviewer name or role. Use `--method self` if no independent review happened.

```sh
forma art-review PROJECT --revision SHA --method independent --reviewer "Second design reviewer" --spec @review-01/response.json > decoded.json
node -e 'console.log(JSON.stringify(require("./decoded.json").report))' > assessment.json
```

Read the decoded report. Confirm the evidence against the interaction and the stated task. A missing frame, changed capture, new check, stale revision or mismatched response requires a new review. The checksums detect changes. Reviewer identity, independence and actual inspection are self-reported. Decoding saves nothing. When the current assignment is assessment, submit the reviewed report explicitly.

```sh
forma contribute PROJECT --revision SHA --report @assessment.json
```

A revision request returns to repair. A presentation request still needs the review invitation and a human choice. An AI critique cannot select a direction, approve handoff or stand in for a user test.

## Learn from human feedback

Studio approvals, notes and pinned comments are already available. Start a pin with `Keep:` or `Avoid:` to make the intent explicit. Arabic prefixes `احتفظ:` and `تجنب:` work too. Other comments stay neutral. Author replies and unselected options cannot create dislikes. The latest 24 local draft decisions are listed separately. Their proposal descriptions came from the author. These transient decisions stay outside backups.

Only record a comparison when you have an actual, anonymous report. The following JSON illustrates the format with fictional counts. Keep examples out of real projects.

```json
{
  "task": "choose-court",
  "source": "Moderated comparison, session group one",
  "reason": "The grid made parallel availability visible. The agenda made the chosen time easier to confirm.",
  "options": [
    {"direction": "grid", "votes": 5, "attempts": 8, "completed": 5},
    {"direction": "agenda", "votes": 3, "attempts": 8, "completed": 7}
  ]
}
```

```sh
forma learn PROJECT --revision SHA --mode record --request round-one --spec @observations.json
forma taste PROJECT --task choose-court
forma learn PROJECT --revision SHA --mode withdraw --request round-one
```

Supply either votes or paired attempts and completions, or both. Include each measured field for every option. Use a fresh request ID for each independent group. Reusing the same ID and payload is safe. Never combine overlapping participants, unrelated protocols, AI rankings or browser simulations. Forma pools totals only for the same task ID, revision and exact option set. If preferences and completion disagree, try the preferred treatment with the more successful interaction. Ties remain open. Results are descriptive and have no automatic effect on selection or approval.

Withdrawal removes the observation from recommendations across snapshots. The project event log and backups retain the original record. Avoid identifying details. Set `FORMA_TASTE=off` for the CLI or MCP process to suppress preference summaries and recording. Ordinary feedback and active human decisions still apply. Learning is project-local and does not train a model.
