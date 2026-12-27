# Compare the design workflow

This is a local study kit. It prepares masked assignments and scores facilitator observations. It sends no prompts and contacts no AI providers. No real comparison has been run with this kit. The synthetic records in the automated tests exercise the arithmetic only.

## Set up a study

```sh
npm run benchmark -- pilot ./study 6
npm run --silent benchmark -- score ./study > ./study/private/result.json
```

Use a new private directory. An empty study scores as `unavailable`. Keep the whole directory away from participating agents. Only the facilitator should see `private/`, including the random mapping in `runs.json` and the final result. Share the relevant task and anonymous alternatives with each participant. Never expose model names, source repositories, timing records or the mapping during review.

The six tasks in [briefs.json](../evaluation/briefs.json) cover a ferry reservation, an Arabic return, parcel dispatch, a disconnected field inspection, a print portfolio and choir registration. The [two revision tasks](../evaluation/revision-briefs.json) cover a Roster redesign and a focused Sera enhancement. Use matching copies of [Roster](../examples/roster) and [Sera](../examples/service) for all three tools. Freeze their version, capture the same baseline screens and identify the existing behaviors to preserve before starting. Keep them out of development and tuning. Use fresh sessions without access to the evaluation directory. If a system has already seen or trained on a brief, mark the comparison internal and replace the affected brief before a future study.

The older `benchmark init` command still prepares the six-task comparison against Claude Code. The protocol format fixes the comparator, required tasks and number of runs. Keep these studies separate. Existing version 1 studies retain their four-of-six threshold.

## Observe people creating designs

Before recruiting participants for blinded comparisons, run six to eight separate creation sessions. Recruit founders, designers and engineers. Invite Arabic speakers and people who use keyboards or assistive technology. Preserve the first six identities in order, including unsuccessful attempts. Slots C007 and C008 can be appended using the same fields.

1. Start with a clean installation and a disposable, fictional example. Ask the participant to connect Codex and open the restaurant prototype. Start the clock at launch.
2. Give them the Sera change request, preserving the other screens. Observe whether they can select the correct element, send a scoped request, inspect the draft and keep it unaided. Record seconds from launch to a usable screen and the first correct retained revision. Use null for an event that never occurred. Count a verbal hint as assistance.
3. Have the participant undo the change. Record failed restoration, lost inputs, wrong targets, unintended data disclosures and false verification badges separately. Watch for interaction issues that timing cannot describe.
4. Record only anonymous observations in `private/creators.json`. Use zero for events that were checked and absent. Leave unobserved fields null. The scorer reports `creatorPilot` independently of the masked comparison. Five of the first six participants must finish the targeted edit unaided. A wrong target, lost input, disclosure, false pass or broken undo blocks pilot clearance. Unobserved safety fields prevent a pass.

A small formative pilot can expose usability problems. It does not establish superiority over a competing product. Stop and repair any serious issue before a broader trial.

## Prepare the 24 designs

1. In `private/protocol.json`, set the common time limit and number of feedback rounds before starting. The suggested budget is 30 minutes and one round per design. Use the same supplied assets, target device and task for each condition within a brief. Keep the original briefing and screenshots in private study records.
2. For each brief, run Codex with Forma, Claude Design and Codex alone independently. Use the same Codex model and settings for both Codex conditions. Share only the brief, task, setback and three matched data variants. Ask each system to deliver a working journey with the same recovery case. Reserve the `change` instruction for the first review. Apply the same change request and feedback budget to all three.
3. In `private/runs.json`, keep the generated identifiers and labels. Record the tool version, exact model, elapsed seconds, feedback round count, common asset set ID and location of the submitted design. Record usage as text and cost in USD when available. Leave those two fields null if unavailable. Use measured time for review effort. Count regressions and inconsistencies after the change. Record whether it was applied and describe each failure or critical blocker in its array. Use empty arrays for observed zero and null for missing information. Keep failed attempts in the sample.
4. Present the submitted journeys under the letters in the private mapping. The same letter can refer to different tools on different briefs. Remove identifying marks and tool chrome without changing the designs. If masking or a fair comparison cannot be achieved, keep the relevant attestation false.

## Collect observations

The facilitator fills each `review/P###.json` in its assigned order. One pilot packet covers eight briefs and three alternatives per brief. Alternate the order of briefs between participants. Each participant tries the three versions of a task using equivalent variants. Reset sample data between trials. Groups of three participants balance position and variant exposure. Groups of six also balance every presentation order. Six is a scheduling example, not a statistically validated sample size.

- Record independent completion, recovery from the setback and how many inputs were lost. A completed task includes recovery. Record elapsed seconds for successful unaided attempts only. Leave the time null on a failed attempt.
- Record critical blockers in `blockers`. A critical blocker prevents the task from being finished. Use an empty array when none was observed. Distinguish participant difficulty from a failure that made a prototype unusable.
- After the three attempts, ask which design the participant prefers visually and why. Rank the three alternatives from 1 (best) through 3. Equal ranks are ties. Record the reason for this brief. Keep preference separate from observed task success.
- Use anonymous IDs and sanitized notes. Record how participants represent the intended audience under `recruitment`. Mark `representative`, `blind` and `comparable` true only if those conditions held. Explain departures in `notes`. The scorer relies on these attestations. It cannot verify recruitment, masking or fairness on its own.

## Interpret the result

Run the score command again after saving the records. The JSON includes raw runs, observations, reasons, sample size, per-brief and overall metrics, and any issues. An incomplete or unbalanced study with observations is `internal`. It has no pass decision. The scorer rejects altered assignments and contradictory timing records.

A complete comparison meets the target only when all three conditions hold.

- Forma has zero reported critical blockers.
- Its total unaided completions reach or exceed Claude Design's over the same tasks and participants.
- More than half of all participants rank Forma ahead of Claude Design on at least five of the eight briefs. Ties count toward the denominator and never count as wins.

Each brief also shows preference versus Codex alone and the number of changed votes that would erase a majority. The same people try multiple tasks. Treat these results as paired observations and report small margins, missing costs, repeated failures and limitations. The decision applies only to the measured tasks, settings and participants.
