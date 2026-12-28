# Design intent, reasoning and focused edits

Ask your AI what a screen is for, why a decision was made or which states a change might affect. It can [query the project](../README.md#how-your-ai-queries-the-canvas) through the local CLI or the matching MCP tools (`forma_why`, `forma_impact` and others). Each query runs on one project. Read commands accept `--revision FULL_SHA` to inspect a specific revision.

[FDL v2](fdl.md) adds component and layout authoring. This page covers focused edits and intent queries. Follow the [Codex workflow](workflow.md) to submit planning reports and request review.

## Start with the task

```sh
F=./skills/forma/scripts/forma
"$F" brief trail-sightings --name "Field notes" --role "Birdwatchers on a trail" \
  --task "Record a sighting and keep it through a network outage" \
  --mode new --platforms ios,android,web --request discovery-1
"$F" resume trail-sightings
"$F" critique trail-sightings
```

The resulting project has a working brief, an audience, an outcome and questions for the agent to investigate. It makes no claims about user research or the eventual visual direction. Use `redesign` or `enhance` for work on an existing experience. Record familiar behaviors and constraints to preserve. For a focused improvement, limit experiments to the affected journey.

Use `checkout` into an empty draft folder. Evolve the brief in `project.json`, replace the discovery direction and screen with real journeys, remove the temporary `Brief.tsx` and `brief.css`, and supply the actual React entry files. Publish with `propose` using the original revision and a unique request ID. Preserve review feedback. Keep exploratory concepts independent until the human chooses.

## Start from an existing product

Choose **Redesign** or **Focused improvement** in the desktop brief. Record the current product or revision in **Current experience**. Add each constraint on its own line under **What must stay intact?**. For a focused improvement, identify the screen, control or task under **Change only**.

The CLI accepts the same context through optional `--baseline`, `--preserve` and `--focus` strings. Baseline references are text. Saving a reference does not read local folders, access a URL or grant source access. The discovery packet includes the reference, exact scope and retained constraints. Redesign explores alternative directions. A focused improvement starts with one scoped proposal.

## Model the reasoning

The optional `product` section in [Wayfare](../examples/wayfare/project.json) shows the format. Existing projects without it remain usable.

- `mode`, `audience`, `outcome` and `thesis` describe scope and creative direction. Keep objective requirements separate from subjective ideas.
- `preserve` lists constraints and `questions` holds unresolved product issues. `platforms` maps each declared platform to specific interaction and layout considerations. These are design notes. Record actual implementation evidence separately.
- `references` label each insight as an `observation`, `reference` or `assumption`. Observations and references need an explicit source. A source label cannot establish authenticity.
- `requirements` link a statement and observable acceptance condition to one or more target state keys. `sources` links to references. An empty target list records a known gap.
- `decisions` record a choice, the reason and optionally a rejected alternative. Their `targets` connect the exact states the choice affects. `requirements` lists the rules behind the decision.

The compiler checks IDs, references, platform names, source labels and transition destinations. Changes to acceptance criteria through the agent interfaces flag older implementation results on the linked states for rechecking. Update the affected state descriptions or tests when behavioral changes also require a new preview.

## Retrieve only what matters

```sh
"$F" context wayfare --key map-checkout/sold-out
"$F" context wayfare --requirement recover --direction map --platform android
"$F" why wayfare --key map-checkout/sold-out
"$F" impact wayfare --component primary-action
"$F" impact wayfare --token brand --direction map
"$F" critique wayfare
```

`context` intersects its filters and pages the states with `--offset` and `--limit` (default 12). It includes the relevant direction tokens, goals, linked decisions, sources, open feedback, coverage and preview status. Get the full test steps with `inspect`, the rendered image with `snapshot` and all feedback with `feedback`.

`why` distinguishes documented rationale from unknown rationale. It returns incoming transitions, linked assumptions and evidence, direction choices and state change history. Avoid inventing a justification when a decision was never recorded.

`impact` counts declared dependencies and lists adjacent states. Token impact conservatively includes every state in directions defining that token. A baseline render determines which images actually changed.

`critique` separates gaps and advisory reviews. It combines brief readiness, graph errors, unresolved feedback, missing checks and actual preview findings. A true `reviewReady` means the mechanical checks permit a review. It cannot certify visual quality, usability, native behavior or human approval. Review the suggested questions against actual renders and task outcomes.

## Experimental Forma Design Language

The first language experiment uses typed JSON edits. A single request can change intent, controls, transitions and code together. It addresses objects by ID. The implementation lives in [language.ts](../src/language.ts), and `schema` returns the contract under `edits`. Existing arbitrary React, CSS and SVG implementations continue to work.

```sh
REV=$("$F" resume wayfare | node -pe 'JSON.parse(require("fs").readFileSync(0)).revision')
EDIT='[{"op":"token","direction":"map","name":"brand","value":"#28447C"}]'
"$F" patch wayfare --revision "$REV" --edits "$EDIT" --mode preview \
  --message "Try a cooler map accent" --request map-accent-1
```

Preview compiles and reports affected dependency signatures without publishing a revision. To apply, remove `--mode preview` and reuse the same request ID. Run `check wayfare --baseline "$REV"` after publishing. Inspect the changed screenshots and unresolved feedback. To reopen the creative decision for a material change, include `--reopen` in the publishing command.

| Edit | Data |
| --- | --- |
| `intent` | `set` partially updates non-graph fields. Creating intent requires mode, audience, outcome and thesis. |
| `requirement`, `reference`, `decision` | `value` inserts or replaces the full object with that ID. |
| `token` | `direction`, existing token `name`, and `value`. |
| `state` | `key` and `set` update selected fields of a state. Arrays replace the entire field. |
| `link` | `from`, `action` and `to` add or replace an edge, optionally with `when` and `outcome`. |
| `unlink` | `from` and `action` remove one matching edge. Ambiguous actions require a full state edit. |

Use `--edits @changes.json` for larger changes. Optional `--files @code.json` accepts a path-to-source-text map for the same revision. Changing the graph alone does not implement an event handler. For added screens, new directions, structural removals or binary assets use a complete checkout and proposal.

## Observed authoring experiment

In an isolated Wayfare store, the compact manifest measured 16,074 UTF-8 bytes. The context packet for `map-checkout/sold-out` after a full preview check was 3,024 bytes, including relevant evidence, constraints, navigation and coverage. The token edit above was 67 bytes for the edit array alone. Both impact analysis and dry run predicted six affected states. A baseline comparison found changed pixels on those six, reused 13 cached cases and passed all 19 checks. The test measured serialized data size and change scope. Model token use, creative quality and human preference were not measured.
