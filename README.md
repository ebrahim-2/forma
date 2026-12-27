# Forma

A local design studio for AI-authored apps. Codex builds runnable designs and uses a project’s history to revise them. People try the work, leave comments and decide which direction to take.

![Three interactive approaches to the same booking task](docs/wayfare.png)

## Try it on this Mac

Open [Forma](http://127.0.0.1:4318/). If the local server has stopped, double-click **Open Forma.command** in this folder and keep its Terminal window running. The tool binds to loopback.

1. In **Wayfare**, try the price map, the shortlist and the guided search. Change the dates, choose a hotel, request late arrival and confirm a sample stay. The first stay sells out. Compare how the three directions get you to an alternative.
2. Use **Pin comment** to identify a particular control. Click or use Tab, Enter and Escape. Choose a direction when ready. Other directions remain available. A choice guides further work. **Approve handoff** records a separate decision for that exact revision.
3. Open **Flow map** for searchable, linked states, **System** for tokens and decisions, or **Coverage** for evidence from implemented apps. The footer opens the latest preview report. Version history lets you compare saved revisions.
4. Use the project name at the top left to switch to **Roster**. Move around the schedule with arrow keys, assign a shift with 1–3, undo and review the week. This is a desktop example with its own design system.

Everything in the two demos uses fictional data. No booking, payment, schedule publication or production app change takes place.

## Start a real design task

The reusable [Forma skill](skills/forma/SKILL.md) gives Codex the project workflow and command line. A fresh conversation can use a brief like this.

> $forma Design an app that helps volunteers find a nearby food collection shift. The main risk is arriving after a shift fills up. Show three interactive approaches and recommend one.

For an existing project, name it. For example, `$forma Resume Wayfare, read my pinned comments, revise the selected journey and show what changed.`

The AI creates the design in the active conversation. The review site stores comments immediately. It does not wake an idle AI session. On the next turn the agent reads the queue, checks the relevant screens and links replies to a new revision. The person retains the two creative checkpoints. A material change to navigation or identity uses `propose --reopen` for another direction choice.

## Run a separate installation

Use Node.js 24.13 or later, Git and local Chrome or Playwright Chromium. From this directory run the following.

```sh
npm ci
npm start
```

On a fresh store, startup creates both samples and prepares thumbnails in the background. If Chrome is unavailable, install Playwright Chromium with `npx playwright install chromium` or set `FORMA_CHROMIUM` to an existing compatible browser executable. For a blank studio, use `npm start -- --empty` with a new `FORMA_HOME`.

On this Mac the skill is linked from the user's Codex skills folder. On a different installation, link the whole `skills/forma` folder into the local Codex skills directory so the launcher can locate the studio. Keep this folder in place while the link is active. Restart Codex if the skill list has not refreshed. The CLI works independently of skill discovery.

## Agent interface

```sh
F=./skills/forma/scripts/forma
"$F" help
"$F" list
"$F" resume wayfare
"$F" inspect wayfare --key map-checkout/sold-out
"$F" inspect wayfare --component primary-action
"$F" feedback wayfare
"$F" snapshot wayfare --key map-search/ready
"$F" coverage wayfare --platform android --status unknown
```

- **Source** lives in a draft folder with `project.json`, React entries, CSS and local assets. Run `schema` for the authoring contract. Use `create` for new projects and `checkout` then `propose` for revisions. Both write methods validate source and compile before publication. Use the full base revision and a unique request ID. Retries with the same request and content are idempotent.
- **Review** uses `check`, `report`, `review`, `feedback` and `reply`. Read the JSON `ok` value even when the command finishes successfully. A targeted run covers only its specified targets. Return to a full run before presenting the project. For large results use `--offset` and `--limit` on the report.
- **Handoff** uses `handoff` on an approved revision. Import observed implementation results with `record`. Unknown, linked, failed, missing, stale and excluded are distinct from verified behavior. Visual and release evidence have their own fields.
- **MCP** uses the same operations prefixed with `forma_`. Configure a trusted stdio client with the absolute path to `skills/forma/scripts/forma` as the command and `["mcp"]` as its arguments. The optional `FORMA_WORKSPACE` limits file input and output to a dedicated working directory, defaulting to `workspace` in the store. `forma_snapshot` sends PNG content directly. Both interfaces share all local projects in the same store. Neither offers an approval operation.

## Records and boundaries

The default store is `.forma` inside the studio. It holds a separate Git history and SQLite records for each project. Set an absolute `FORMA_HOME` consistently for the site, CLI and MCP to use another store. Back up each project before moving or replacing this folder. A source archive excludes local records, credentials, dependencies and render caches.

Use trusted local inputs and fictional sample data. The compiler and browser restrict project assets, network requests and access to the host. This is a single-user review tool. Its local session credential and iframe isolation do not provide hostile-code isolation or multi-user access control. Code from a new revision can still fail at runtime. Use preview checks and history to diagnose and restore it.

A pin stores the original version, state, element ID when supplied, excerpt, position and display settings. It can include a matching saved state preview. That image represents the named example and may differ from transient form input. A unique element can be located again when reopening the original. Ambiguous matches need review.

## Verification and further reading

| Run | What it exercises |
| --- | --- |
| `npm run check` | TypeScript across the tool, scripts, UI and tests |
| `npm test` | Review loop, CLI and MCP, state storage, sample journeys, regression detection, recovery and evaluation logic |
| `npm run matrix` | 25 sample states in nine browser configurations, including RTL, dark mode, narrow layouts and enlarged text |
| `npm run scale` | 100 screens and 300 states, byte-for-byte selective versus full redraw |
| `npm run ui-scale` | 30 warm browser trials of overview, filtering and search |
| `npm run web-evidence` | An independent sample web build with a recorded behavior check and stale evidence after a design change |
| `npm run native-evidence` | An offscreen AppKit shift editor on macOS with Swift and the macOS SDK |

See [verification results](docs/verification.md), [preview checks](docs/qa.md), [storage and recovery](docs/storage.md), [the independent web example](docs/web-evidence.md), [the native Mac example](docs/native-evidence.md) and [the six-brief comparison kit](docs/benchmark.md). Asset attribution is in [Wayfare](examples/wayfare/CREDITS.md) and [Roster](examples/roster/CREDITS.md).
