# Designing from Codex

Start in a Codex conversation with the Forma skill enabled. The app on this Mac shares its project library with the skill. No additional model service, API key or always-on process is needed by Forma. Your Codex account and other tools you choose to use have their own access requirements.

> $forma Design a family reading app for web and iOS. Parents and children should be able to share a reading list without spoiling the ending. Show three ways to pick tonight’s story. Handle an offline device. Make a recommendation after testing.

For a redesign, include the path to a checkout you can share, a task to improve and anything that must keep working. For a focused change, identify a screen or pin a comment on it. The desktop **New project → App design** form is an optional place to save a brief.

For a worked example of how Codex explores alternatives, checks type weights, tests a setback and learns from feedback, see [creative review](creative-review.md).

For a poster or video, choose **New project → Graphic** or **Motion video**. Open the editor’s **Codex** menu to work on a selected layer or frame. See [the media workflow](media.md#edit-with-codex).

## What you do

1. Give Codex the brief. Open **More → Codex activity** in Forma to see what the team learned, what it checked and what needs a decision. Expand a report to inspect its evidence. **More → Project brief** and **System** describe the current design.
2. At the first checkpoint try each direction under **Compare**. Use **Blind comparison** to hide the recommendation. Try the same task and the same setback in each version. Choose a direction and pin any changes.
3. Continue with `$forma Resume my reading app, address the pins and finish the chosen journey.` The agent can also notice a decision while actively watching. The studio never starts a new Codex conversation on its own.
4. Review the expanded flow. Approve the exact revision for handoff when satisfied. A new design revision needs another handoff approval. Codex can export the work, bind states to an app checkout and import results from the app’s actual test runs.

![Review activity for the Sera example](process.png)

## Try the included example

Ask Codex `$forma Show me Sera (service) at its current checkpoint and explain the differences. Leave my decisions open.`

A host needs to seat four guests for 45 minutes and keep 15 minutes free for a reset. Try a longer visit, enter a guest name and recover when another booking takes the preferred table. Look for lost details and check when the table becomes free.

The [planning reports](../evaluation/workflow/sera.json) compare the booking entry points described in [Resy’s reservation guide](https://helpdesk.resy.com/en_us/how-to-book-a-reservation-in-resyos-app-rJxfGvXIu) and spatial grouping in [Square’s floor plan guide](https://squareup.com/help/gb/en/article/6427-building-your-floor-plan). The walkthrough compares three design priorities. A map emphasizes nearby tables, a ledger emphasizes turnover and a preference-led approach emphasizes the guest’s wishes. The [independent AI critique](../evaluation/workflow/sera-critique.json) records observations from all twelve states, including ambiguity about whether an earlier booking includes cleanup time. No human decisions are prefilled.

## How the agent works

The [Codex skill](../skills/forma/SKILL.md) is the operating guide. The Codex session coordinates people’s instructions, agents, tools and writes. The CLI, optional MCP server and reviewer all read the same persistent project. Run these commands from the repository with dependencies installed.

```sh
F=./skills/forma/scripts/forma
"$F" list
"$F" run service
"$F" journal service --kind research
"$F" context service --key room-conflict/ready
"$F" why service --key room-conflict/ready
```

The following exercise uses an isolated library and leaves existing projects alone.

```sh
export FORMA_HOME="$(mktemp -d)/library"
"$F" brief shelf --name Shelf --role "Family readers" --task "Choose the next story together" --mode new --platforms web,ios --request shelf-start
"$F" run shelf
```

Each packet names the current phase, revision and next task. Assignment schemas describe the required report. Codex writes each report to a short-lived working file, then passes it as `--report @file.json`. The journal survives closing Codex. Do not copy Sera’s findings into another project.

| Phase | Codex work and evidence |
| --- | --- |
| Discovery | Compare relevant references and plan the journey in parallel. Separate facts, observed behavior and assumptions. Define the happy path, a setback, recovery and acceptance checks. For redesigns, capture an [app inventory](sync.md) first. |
| Concepts | Choose different strategies for the same problem. A new product or redesign needs at least three concepts. An enhancement may keep the current design. |
| Build | Different agents can work in separate drafts. One lead integrates their results against the current revision. Use [FDL](fdl.md) for reusable layout and interaction rules, or React, CSS and SVG for bespoke behavior. |
| Verify and repair | Advance runs the browser checks and [rendered audit](audit.md). Address failures, then publish a new revision. Targeted checks cover their own subset. A later full verification requires a fresh critique. |
| Assess and present | Inspect rendered choices before revealing the recommendation. A separate critic can return specific repairs or a recommendation to present. A solo pass must say so. Advance publishes the invitation. |
| Direction | The human chooses an approach. New feedback takes priority. Use the exact pin and saved version, test changes and attach a reply. |
| Expand | Finish edge cases and reconcile the design system. Record all selected state keys and outstanding limitations. A final assessment and invitation apply to the exact selection. |
| Handoff | The human approves the revision in the viewer. Export the approved design and [track implementation](sync.md). Prototype checks and release evidence remain separate. |

For example, replace the placeholders below with packet values. Use only the operation that corresponds to the current phase.

```sh
"$F" contribute shelf --revision "$REV" --report @journey.json
"$F" run shelf --revision "$REV" --mode advance
"$F" show shelf --revision "$REV"
"$F" watch shelf --cursor "$CURSOR" --seconds 60
```

`run` reads the next assignment. Advance runs verification or submits an invitation when those steps are ready. It never supplies a human decision. `show` sends a short-lived focus request to the studio. Open the app on the same Mac within 90 seconds. Open comment dialogs take priority. `watch` returns on change or timeout. A later Codex turn can always re-read the project.

Direct project imports and earlier design-only libraries retain manual review until a work report starts the managed process. Existing projects are left in place when adding missing samples. The standalone Roster, Wayfare, Tidelog and Paper Post examples can be reviewed directly. Sera illustrates a managed run. The bundled reports describe this example only.

## Creative tools and proof

- Use [reference comparison](references.md) on supplied PNGs, with a matching task and viewport. Codex supplies the research and judgment.
- Create a [brand kit](assets.md) with custom icons, illustrations and a display font. Use [Rive motion](motion.md) for a two-state interaction. Review both reduced and animated states.
- Compare [the FDL and React editing experiment](authoring-experiment.md), [native sample evidence](mobile.md), [performance and checks](verification.md) and the [participant study](study.md). A test can show whether details survived an error. Human preferences still require observation.
