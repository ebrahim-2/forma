---
name: forma
description: Design new apps, explore interactive UI and UX directions, revise a Forma project, respond to pinned feedback, or check implemented screen coverage in the local Forma studio. Use for app design and design reviews. Skip unrelated development and tasks that specify another design tool.
---

# Forma

Use the adjacent executable `scripts/forma` by absolute path. In these examples F means that executable. The current working directory determines relative paths. For an isolated exercise set FORMA_HOME to a new directory before the first command. Each project has a separate store. Never edit that store by hand.

## Resume first

Run `F list`. For a new project skip resume. For a returning project run `F resume PROJECT`. Match the project explicitly. Inspect just the needed flow with `F inspect PROJECT --flow 'Flow name'` or one `--key screen/state`. Use `F feedback PROJECT` for full threads. Page long lists with --offset and --limit. Check the chosen direction, decisions and most recent feedback before each batch and before requesting review.

## Author a new product

1. Capture the task, user, product character, practical constraints and biggest UX risk. Study appropriate references only when available and authorized. Use plausible fictional data. Keep this project's assets and identity separate from other projects.
2. For a new creative exploration make three distinct directions, each with a small token set and 3–5 connected screens. Try different ways of solving the same task with the same inputs and at least one realistic setback. Vary hierarchy, copy, visual language and interaction together. If the user asked for a specific change, preserve the selected direction.
3. Write a clean draft folder. Run `F schema` for the manifest and component props. A project needs project.json and App.tsx. Use `F read wayfare --file project.json` for an example if the sample exists. Use lowercase kebab IDs, unique screen IDs across directions and stable data-id attributes for important controls. Use the screen components array to index shared controls for `F inspect PROJECT --component ID`. Give each state a goal, relevant next edges with action, destination (to), optional when and outcome, and reproducible steps. Steps accept CSS selectors for click, fill, or expect, plus value or press. Declare requiredStates per screen for coverage. Give each direction a rationale and recommend one based on the task.
4. Export a default React component accepting screen, state, direction, tokens, locale, theme and go. Use go(screenId,stateId) for transitions, including errors and recovery. Every named state must open directly with sensible defaults. Retain input across transitions. Mounting a different entry resets local state. Use local CSS and assets, React, React DOM and lucide-react only. The sandbox blocks external services and real form submissions. No secrets, tracking or production data.
5. `F create --from DRAFT --request UNIQUE-ID`. Use a consistent request ID for retries. For updates, use `F checkout PROJECT --revision FULL_SHA --out NEW_FOLDER`, edit that folder and run `F propose PROJECT --revision FULL_SHA --from NEW_FOLDER --message 'Reason for the change' --request UNIQUE-ID`. A stale draft requires a fresh resume and reconciliation before reapplying edits.

## Critique and review

- Run `F check PROJECT` or add `--baseline PREVIOUS_SHA`. For focused checks add `--targets '[{"key":"screen/state","width":340,"locale":"ar","theme":"dark","fontScale":1.25}]'`. Read the JSON ok field and findings even if the process exits successfully. Use `F snapshot PROJECT --key screen/state` or inspect actual images at the returned directory plus each screenshot name. Review the task as a journey, then layout, content, keyboard paths, motion, accessibility and failure recovery. Test other applicable viewports and themes. Recheck affected states after fixes. A subset run covers only those targets. Finish with a full check.
- In a fresh critique pass compare rendered results to the user task before reading the design rationale. Record observable problems and user impact. Fix, retest and keep unresolved issues visible after two unsuccessful rounds. Do not flatten intentional design differences to make a check pass.
- Use `F review PROJECT --revision SHA --note 'What to try and why'`. Start `F serve` if the local studio is offline. Use the displayed URL with ?id=PROJECT. People choose directions and approve handoff in the review site. Never issue or simulate a human approval. Wait for a chosen direction before expanding a project, and use `propose --reopen` to require a fresh direction choice when navigation or identity changes materially.
- A pinned request applies to its example unless it asks for a shared change. For an older or ambiguous anchor, inspect the original revision and related element before changing anything. After testing, link your response with `F reply PROJECT --comment ID --revision NEW_SHA --note 'Change and evidence' --resolve`. Leave conflicting or unresolved feedback open. Comments remain queued until an agent reads them.

## App evidence

`F coverage PROJECT --platform web` separates observed app results from prototype checks. Use `F record PROJECT --revision SHA --rows @observations.json` only for actual app evidence. Each row needs key, platform, kind (link, behavior, visual, release), status, build, artifact and for a passing check its environment. Include optional at, note or image. Unknown means no evidence. Never call an approved mock or linked file verified. Use `F handoff PROJECT --revision SHA --out NEW_FOLDER` after an exact handoff approval. Treat implementation in a target repository as its own authorized task.

Use `F help` for the remaining operations. CLI and MCP use the same store and checks.
