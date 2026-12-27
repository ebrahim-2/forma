# Forma

Forma is a local design studio for people who direct an AI design process. The agent designs a product, makes alternatives you can try, reviews its own work, and keeps track of what changed and why. You supply the brief, try real interactions, pin feedback, choose a direction and approve the final revision.

![Sera in Forma with three interactive ways to seat a party](docs/sera.png)

## Start on this Mac

Open **Forma.app** next to the source folder. The review window runs offline, even when no terminal or design agent is running. **Open Forma.command** also launches the adjacent app when available.

1. Open the project menu in the upper left. Choose **Sera**. Seat four guests using a floor plan, a reservation ledger or an illustrated preference picker. Try to reserve the suggested table and recover from a competing booking. Use **Blind comparison** to hide the recommendation and shuffle the alternatives.
2. Use **Flow map** to follow a journey, **Product** to see acceptance criteria and tradeoffs, **System** for the design vocabulary and **Coverage** for evidence from implemented apps. The footer opens the latest preview report. Version history lets you compare revisions.
3. **Pin comment** attaches a request to an element, screen, state, revision and viewport. A direction choice guides further work. **Approve handoff** records a separate decision for an exact revision.
4. Try **Wayfare** for hotel booking with a sellout or **Roster** for keyboard scheduling. All three examples use fictional data. Nothing gets booked or published.

Read the [review guide](docs/studio.md) and [Sera design study](docs/service.md).

## Design a product

Choose **New project** from the project menu. Describe the user, desired outcome, constraints, platform and whether this is a new product, redesign or focused improvement. Choose **Save brief**, then **Copy for Codex** and paste in a Codex conversation. **Saved briefs** restores that prompt later. Or start directly with the installed [Forma skill](skills/forma/SKILL.md).

> $forma Design a field notebook for birdwatchers on iOS and Android. People need to capture a sighting outdoors with one hand and retain it through a network outage. Establish the requirements, explore three interactive directions, stress-test them and recommend one.

To continue, try `$forma Resume Sera (service), read my pins, revise the chosen direction and show me what changed.`

The desktop app runs the review. A connected agent performs design work during an active turn. A saved brief or comment stays local until an agent reads it. No service wakes an idle model. Forma includes no model subscription or external AI usage credits.

The agent links requirements to testable states, explores different approaches to the same task, and checks actual renders. After you choose, it can expand the selected design system and journeys. Changes to navigation or identity can reopen the direction choice. A developer can export the approved revision and attach implementation evidence to individual states and platforms.

## Build or move Forma

Use Node.js 24.13 or later, Git, Chrome or Playwright Chromium for authoring and browser checks. For the desktop build use an Apple silicon Mac with Rust, Cargo and Apple command line tools. From the source folder run the following.

```sh
npm ci
npm run desktop:build
open src-tauri/target/release/bundle/macos/Forma.app
```

The Tauri app is built for local use with an ad hoc signature. The desktop release is tested on Apple silicon macOS. The browser studio is also available with `npm start` at [127.0.0.1:4318](http://127.0.0.1:4318/). For a blank studio, use `npm start -- --empty` with a new `FORMA_HOME`. Install a QA browser with `npx playwright install chromium` if needed or point `FORMA_CHROMIUM` to an existing browser.

To connect a separate Codex installation, link the whole `skills/forma` folder into its local skills directory. Keep the source folder and dependencies in place while using that link. Open a fresh Codex conversation to discover the skill. The CLI and MCP work independently of skill discovery.

## Architecture

| Layer | Technology and responsibility |
| --- | --- |
| Desktop | Tauri 2, Rust, macOS WebKit. Read project snapshots, serve precompiled sandboxed prototypes and write reviewer events without a Node server. |
| Studio | React 19, TypeScript, CSS and SVG. Render visible graph tiles and up to three live concepts. |
| Project | SQLite event records, Git source snapshots, stable state IDs and local assets. Per-project revision checks guard updates. |
| Agent | Node.js, Zod, CLI, MCP and a Codex skill. FDL v1 expresses typed JSON design edits. React, CSS and SVG let authors implement custom behavior and visuals. |
| Checks | esbuild, Playwright Chromium, axe-core, pixelmatch and PNG comparison. A separate AppKit sample exercises native evidence import. |

See [intent and typed edits](docs/intelligence.md), [observing prototypes](docs/perception.md), [local creative tools](docs/creative.md) and [the desktop build](docs/desktop.md).

## Agent interface

```sh
F=./skills/forma/scripts/forma
"$F" help
"$F" list
"$F" inbox
"$F" resume wayfare
"$F" context wayfare --key map-checkout/sold-out
"$F" why wayfare --key map-checkout/sold-out
"$F" observe wayfare --key map-search/ready --steps 4 --element alternative-0
"$F" impact wayfare --token brand --direction map
"$F" critique wayfare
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

On macOS the shared library lives in `~/Library/Application Support/dev.forma.studio/Library`. Other systems use `.forma` inside the source tree. Use `npm run desktop:import -- /path/to/old/.forma` to copy earlier projects into unoccupied slots. The original stays in place. It holds a separate Git history and SQLite records for each project. Set an absolute `FORMA_HOME` consistently for the site, CLI and MCP to use another store. Back up each project before moving or replacing this folder. A source archive excludes local records, credentials, dependencies and render caches.

Use trusted local inputs and fictional sample data. The compiler and browser restrict project assets, network requests and access to the host. This is a single-user review tool. Its local session credential and iframe isolation do not provide hostile-code isolation or multi-user access control. Code from a new revision can still fail at runtime. Use preview checks and history to diagnose and restore it.

A pin stores the original version, state, element ID when supplied, excerpt, position and display settings. It can include a matching saved state preview. That image represents the named example and may differ from transient form input. A unique element can be located again when reopening the original. Ambiguous matches need review.

## Verification and further reading

| Run | What it exercises |
| --- | --- |
| `npm run desktop:check` | A packaged WebKit acceptance build, an isolated review and brief round trip, and a 300-state board |
| `npm run check` | TypeScript across the tool, scripts, UI and tests |
| `npm test` | Review loop, CLI and MCP, state storage, sample journeys, regression detection, recovery and evaluation logic |
| `npm run matrix` | 37 sample states in nine browser configurations, including RTL, dark mode, narrow layouts and enlarged text |
| `npm run scale` | 100 screens and 300 states, byte-for-byte selective versus full redraw |
| `npm run ui-scale` | 30 warm browser trials of overview, filtering and search |
| `npm run web-evidence` | An independent sample web build with a recorded behavior check and stale evidence after a design change |
| `npm run native-evidence` | An offscreen AppKit shift editor on macOS with Swift and the macOS SDK |

See [verification results](docs/verification.md), [preview checks](docs/qa.md), [storage and recovery](docs/storage.md), [the independent web example](docs/web-evidence.md), [the native Mac example](docs/native-evidence.md) and [the six-brief comparison kit](docs/benchmark.md).

## License

Forma source is offered under [Apache 2.0](LICENSE). Third-party code, images and fonts retain their own terms. See [bundled notices](src-tauri/Third-Party.txt) and the credits for [Sera](examples/service/CREDITS.md), [Wayfare](examples/wayfare/CREDITS.md) and [Roster](examples/roster/CREDITS.md).
