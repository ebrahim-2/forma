# Creative direction and visual review

Use the sections that fit the requested work. Keep the review short for a local fix. F is the executable in [the Forma skill](../SKILL.md).

## Decide what should change

Read the current brief, the product in use and any constraints the person set. Separate behavior that must survive from a look that can change. Describe the proposed change in plain language in the concepts report.

- **Existing identity required.** Keep the actual brand assets, script and recognisable visual cues. Explore different decisions, density and relationships between screens. An experiment in navigation should be described as such. Shared controls and common downstream states are often desirable.
- **Freedom to reinterpret.** Keep essential product behavior. For each direction, explain what the person sees first, what they decide, the interaction that makes that decision easy and how recovery works. Compare structural sketches at realistic scale before investing in a whole app. A change of palette alone rarely tests a different idea.
- **Focused improvement.** Compare one change to the current version. Preserve unrelated content and behavior. If the brief changed mid-run, inspect `creativeBriefDrift` from `F run PROJECT` and reconcile it with the latest request. The advisory is a hint. It cannot authorize scope changes or restart a checkpoint.

Use existing assets when appropriate. Ground a new motif in a product detail the audience recognizes. Observe at least one non-obvious interaction from a comparable product when research is in scope. Note what would fail if transplanted here. Keep private project details out of external searches. Never upload a private reference to compare it.

## Compare the evidence

Use `F patterns PROJECT` to find what is supported by multiple citations and what still needs investigation. Read `F taste PROJECT` for project-specific reasons. For significant design work, use `F studies PROJECT --revision SHA --key screen/state --spec @studies.json --out NEW_DIR` and inspect both states per idea at 100%. Read [creative review](../../../docs/creative-review.md) for the research, measurement and independent critique procedures.

## Prototype a complete decision

Use [Practical UI](../../practical-ui/SKILL.md) to check the decision before expanding it. Compare the visible hierarchy and action cost on a second task. When testing a setback, try both the suggested recovery and a detour through Back, search or a different selection. Compare the edited values, active filters, amount and destination before and after. Save failures and repair evidence under the affected state. A unique screenshot hash can still belong to a near-identical flow.

Before multiplying screens, play through the entry, commitment, setback and recovery. Hold the task, data, constraints and device constant across alternatives. Use one source for quantities, labels, prices, time ranges, action availability and summaries. Check a change propagates everywhere. Preserve the user's inputs, make the consequences of the next action visible and offer a safe way back.

Start from the decisive screen. At actual size, the primary action, relevant object, state and cost of a mistake should be legible. At thumbnail size, see what wins attention. Remove an element and compare the result. A large decorative header may earn its place in discovery and slow down a returning operator. Use motion to explain where something went. Check the settled frame and reduced-motion experience.

Design the typography with actual content in each script. Compare native style declarations and registered font files to computed roles, including form controls. Inspect `typography` in `F consistency PROJECT` and investigate unsupported weights before compensating with a different font size. Recheck in the target engine at the same density. Check long names, mixed-script strings, numbers, prices, ambiguous dates, clipping and one-handed use. Arabic needs connected letterforms, correct control order and bidirectional isolation of ranges. Test what the pixels say. Requested locale, theme and scale can differ from what the prototype renders.

For one project, use semantic roles for text, action, surface, selection, status, density, icon and motion. Document the shared controls and their states in `library`. Reuse the approved direction's roles when expanding. Use `F system PROJECT` and measurements from `F observe` to compare actual usage in a dense view, a sparse view and a failure state. Record deliberate exceptions with reasons. Reusing a color everywhere can erase priority.

## Review evidence before recommending

1. Run `F design-review PROJECT --revision SHA` after rendering. Follow `nextOffset` with `--offset`. For a stored QA run add `--run UUID`. Missing captures require an appropriate check or a stated limit. A read-only review must not advance workflow, trigger a new model, approve anything or overwrite evidence.
2. Open actual pixels using the returned `snapshot` commands with F. In trusted MCP sessions, `forma_design-review` accepts `images: true` to include up to three unmasked previews from the page. Only request images within the authorized scope. Read the main task at 1:1. Compare the starts side by side, then inspect the same decision and setback in every relevant direction. Repeated images save visual review time. Still exercise the separate interactions. Equal pixels do not imply equal behavior. A large number of unique images is not a goal.
3. Give a fresh critic the task, constraints, sample data and randomized screens without the recommendation. Ask what action comes next, what may go wrong, what the product feels like and which visible detail supports each answer. Get their unaided read first. If reviewing your own work, record `self`. Do not infer actual human preference from model judgments.
4. Recheck flagged issues and acceptance text directly. A test that just reaches a destination does not prove that prior selections, dates or amounts are correct. Include proof of a meaningful invariant. For each important problem, record the screen, evidence, effect on the person and proposed correction. If it is intentional, explain why. Fix and re-render material issues before recommending. Revisit at least one unchanged sibling for regressions.
5. Describe the strongest tradeoff in one sentence, disclose what was tested, and let the human choose. Track subjective preference separately from observed completions, recovery, lost input, time and regressions.

Optional local Impeccable adaptations, when installed, are `$ui-critique` for a fresh critique, `$ui-typeset` for hierarchy or script problems and `$ui-polish` for finish. Load only the relevant guidance. Forma works without these skills. Actual project identity and explicit user constraints take priority over stylistic defaults.
