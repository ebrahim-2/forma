# Compare the design workflow

This is a local study kit. It prepares masked assignments and scores facilitator observations. It sends no prompts and contacts no AI providers. No real comparison has been run with this kit. The synthetic records in the automated tests exercise the arithmetic only.

## Set up a study

```sh
npm run benchmark -- init ./study 6
npm run --silent benchmark -- score ./study > ./study/private/result.json
```

Use a new private directory. An empty study scores as `unavailable`. Keep the whole directory away from participating agents. Only the facilitator should see `private/`, including the random mapping in `runs.json` and the final result. Share the relevant task and anonymous alternatives with each participant. Never expose model names, source repositories, timing records or the mapping during review.

The six tasks in [briefs.json](../evaluation/briefs.json) cover a ferry reservation, an Arabic return, parcel dispatch, a disconnected field inspection, a print portfolio and choir registration. Keep them out of development and tuning. Use fresh sessions without access to the evaluation directory. If a system has already seen or trained on a brief, mark the comparison internal and replace the affected brief before a future study.

## Prepare the 18 designs

1. In `private/protocol.json`, set the common time limit and number of feedback rounds before starting. The suggested budget is 30 minutes and one round per design. Use the same supplied assets, target device and task for each condition within a brief. Keep the original briefing and screenshots in private study records.
2. For each brief, run Codex with Forma, Claude Code alone and Codex alone independently. Use the same Codex model and settings for both Codex conditions. Share only the brief, task, setback and three matched data variants. Ask each system to deliver a working journey with the same recovery case. Reserve the `change` instruction for the first review. Apply the same change request and feedback budget to all three.
3. In `private/runs.json`, keep the generated identifiers and labels. Record the tool version, exact model, elapsed seconds, feedback round count, common asset set ID and location of the submitted design. Record usage as text and cost in USD when available. Leave those two fields null if unavailable. Use measured time for review effort. Count regressions and inconsistencies after the change. Record whether it was applied and describe each failure or critical blocker in its array. Use empty arrays for observed zero and null for missing information. Keep failed attempts in the sample.
4. Present the submitted journeys under the letters in the private mapping. The same letter can refer to different tools on different briefs. Remove identifying marks and tool chrome without changing the designs. If masking or a fair comparison cannot be achieved, keep the relevant attestation false.

## Collect observations

The facilitator fills each `review/P###.json` in its assigned order. One packet covers six briefs and three alternatives per brief. Alternate the order of briefs between participants. Each participant tries the three versions of a task using equivalent variants. Reset sample data between trials. Groups of three participants balance position and variant exposure. Groups of six also balance every presentation order. Six is a scheduling example, not a statistically validated sample size.

- Record independent completion, recovery from the setback and how many inputs were lost. A completed task includes recovery. Record elapsed seconds for successful unaided attempts only. Leave the time null on a failed attempt.
- Record critical blockers in `blockers`. A critical blocker prevents the task from being finished. Use an empty array when none was observed. Distinguish participant difficulty from a failure that made a prototype unusable.
- After the three attempts, ask which design the participant prefers visually and why. Rank the three alternatives from 1 (best) through 3. Equal ranks are ties. Record the reason for this brief. Keep preference separate from observed task success.
- Use anonymous IDs and sanitized notes. Record how participants represent the intended audience under `recruitment`. Mark `representative`, `blind` and `comparable` true only if those conditions held. Explain departures in `notes`. The scorer relies on these attestations. It cannot verify recruitment, masking or fairness on its own.

## Interpret the result

Run the score command again after saving the records. The JSON includes raw runs, observations, reasons, sample size, per-brief and overall metrics, and any issues. An incomplete or unbalanced study with observations is `internal`. It has no pass decision. The scorer rejects altered assignments and contradictory timing records.

A complete comparison meets the target only when all three conditions hold.

- Forma has zero reported critical blockers.
- Its total unaided completions reach or exceed Claude Code's over the same tasks and participants.
- More than half of all participants rank Forma ahead of Claude Code on at least four of the six briefs. Ties count toward the denominator and never count as wins.

Each brief also shows preference versus Codex alone and the number of changed votes that would erase a majority. The same people try multiple tasks. Treat these results as paired observations and report small margins, missing costs, repeated failures and limitations. The decision applies only to the measured tasks, settings and participants.
