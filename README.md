# Forma 2.3

**Home** opens with your projects ordered by their latest design change. Click a preview to open it, or press **⌘K** to find a project. The included examples appear separately. Choose **Home** in the upper left to return.

![Projects and examples on Home using a demonstration library](docs/home.png)

Start in Codex. Describe the product, the people who will use it and the outcome you care about. Codex researches the task, coordinates the design work and tests interactive alternatives. **Forma.app** is a desktop workspace for trying the results, pinning feedback, choosing a direction and approving a revision for implementation.

> $forma Design a field notebook for birdwatchers on iOS and Android. People need to capture a sighting outdoors with one hand and retain it through a network outage. Research the task, explore three interactive approaches and show me the tested choices in Forma.

Read [Designing from Codex](docs/workflow.md) for the complete workflow. Forma runs on this Mac with a local library. It does not require a separate model server. Design work happens during an active Codex turn. Saving a brief or comment alone never wakes a model.

Open the [design canvas](docs/canvas.md) to see complete screens. Use **Pages** to compare alternatives or ask [Codex to publish a page](docs/canvas-authoring.md) for a particular journey.

![Sera on the Forma canvas with four full artboards and the page list](docs/canvas.png)

## Try a change in a private draft

1. For offline review, open **Forma.app**. For authoring, first run **Connect Forma.command** from a trusted, extracted copy of the source. Setup checks Node.js 24.13+, Git and a browser, installs missing project dependencies and registers the Forma skill. Keep the source folder in place.
2. Open a project and choose **Codex → Start with the latest Sera example**. This makes a new project, preserving your earlier samples. Play the floor plan, choose **Ask about an element**, then pick the bottom button.
3. Try “Change this label to Review booking.” Choose **Review request → Send to Codex** with a signed-in Codex CLI, **Use existing chat** to continue in Codex, or **Edit label locally** to skip model usage. Compare both previews. Try **Keep change** and **Undo**.

![Comparison of Sera’s original button and a proposed label](docs/codex-draft.png)

Read [What Codex receives](docs/codex-canvas.md) and [Release checks and limits](docs/release-2.3.md). The Apache-licensed app runs locally. Requests to a model can use your account allowance or incur costs.

## Start on this Mac

Open **Forma Desktop → Forma.app** from the outputs folder, or launch **Open Forma.command** from the source folder. The desktop window has one layout with a minimum size of 1200 × 680. The product prototypes inside can target any supported platform. The review window runs offline, even when no terminal or design agent is running. **Open Forma.command** looks for the bundle inside the adjacent **Forma Desktop** folder first, then beside the source folder. Quit an older version after saving any unfinished work before switching.

1. Choose **Sera** on Home. Press **⌘0** to see all 12 artboards. Double-click an artboard to play it, or open **Compare** to compare all three alternatives. Seat four guests using a floor plan, a reservation ledger or an illustrated preference picker. Try to reserve the suggested table and recover from a competing booking. Use **Blind comparison** to hide the recommendation and shuffle the alternatives.
2. Use **Canvas** to explore the screens, **Compare** to try alternative designs or **Preview** to play a single design. [**System**](docs/design-system.md) shows reusable components and styles. The **…** menu holds optional project tools.
3. **Pin comment** attaches a request to an element, screen, state, revision and viewport. A direction choice guides further work. **Approve handoff** records a separate decision for an exact revision.
4. Try **Wayfare** for hotel booking, **Roster** for keyboard scheduling, **Tidelog** for an FDL field journal and **Paper Post** for an animated confirmation. All five examples use fictional data. Nothing gets booked or published.

Read the [review guide](docs/studio.md) and [Sera design study](docs/service.md).

## Continue a design

Try `$forma Resume Sera (service), read my pins, revise the chosen direction and show me what changed.` Use the same project ID across sessions. You can also save a brief under **New project** and choose **Copy for Codex**. The [skill](skills/forma/SKILL.md) resumes from the recorded step. A design run pauses when the reviewer needs to choose a direction and again at handoff.

| Need | Guide |
| --- | --- |
| Investigate a task or redesign an app | [References](docs/references.md) · [Source inventory and app evidence](docs/sync.md) |
| Inspect the design system | [System in the desktop app](docs/design-system.md) · [Authoring component guides](docs/system-authoring.md) |
| Organize screens | [Design canvas](docs/canvas.md) · [Codex page queries and edits](docs/canvas-authoring.md) |
| Design with reusable components | [FDL v2](docs/fdl.md) · [Editing experiment](docs/authoring-experiment.md) · [Focused edits](docs/intelligence.md) |
| Generate assets | [Brand kits and fonts](docs/assets.md) · [Rive animation](docs/motion.md) |
| Check the work | [Rendered audits](docs/audit.md) · [Native sample tests](docs/mobile.md) · [Human comparison study](docs/study.md) |
| Package the tool | [Local release and verification](docs/release.md) |

## Build or move Forma

Use Node.js 24.13 or later, Git, Chrome or Playwright Chromium for authoring and browser checks. For the desktop build use an Apple silicon Mac with Rust, Cargo and Apple command line tools. From the source folder run the following.

```sh
npm ci
npm run desktop:build
open src-tauri/target/release/bundle/macos/Forma.app
```

The Tauri app is built for local use with an ad hoc signature. The desktop release is tested on Apple silicon macOS. The browser studio is also available with `npm start` at [127.0.0.1:4318](http://127.0.0.1:4318/). For a blank studio, use `npm start -- --empty` with a new `FORMA_HOME`. Install a QA browser with `npx playwright install chromium` if needed or point `FORMA_CHROMIUM` to an existing browser.

For a different installation, run `./Connect\ Forma.command` from that checkout. Use `./Connect\ Forma.command --disconnect` in the original checkout first if switching copies. Keep the source folder and dependencies in place while using that link. Open a fresh Codex conversation to discover the skill. The CLI and MCP work independently of skill discovery.

## Architecture

| Layer | Technology and responsibility |
| --- | --- |
| Desktop | Tauri 2, Rust, macOS WebKit. Read project snapshots, serve precompiled sandboxed prototypes and write reviewer events without a Node server. |
| Studio | React 19, TypeScript, CSS and SVG. Render visible graph tiles and up to three live concepts. |
| Project | SQLite event records, Git source snapshots, stable state IDs and local assets. Per-project revision checks guard updates. |
| Agent | Node.js, Zod, CLI, MCP and a Codex skill. FDL v2 represents components, variants, adaptive layouts and interactions. FDL v1 remains available for focused edits. React, CSS and SVG let authors implement custom behavior and visuals. |
| Checks | esbuild, Playwright Chromium, axe-core, pixelmatch and PNG comparison. Separate AppKit, UIKit and Android examples exercise native evidence import. |

See [intent and typed edits](docs/intelligence.md), [observing prototypes](docs/perception.md), [local creative tools](docs/creative.md) and [the desktop build](docs/desktop.md).

## Agent interface

```sh
F=./skills/forma/scripts/forma
"$F" help
"$F" list
"$F" inbox
"$F" run service
"$F" journal service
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

- **Source** lives in a draft folder with `project.json`, React entries, CSS and local assets. Run `schema` for the authoring contract. Use `brief` for new managed projects, `create` for direct imports and `checkout` then `propose` for revisions. Both write methods validate source and compile before publication. Use the full base revision and a unique request ID. Retries with the same request and content are idempotent.
- **Review** uses `run`, `contribute`, `show`, `watch`, `feedback` and `reply`. Use `run --mode advance` with an exact revision for checks and invitations. The older `review` operation is for unmanaged imports. Read the JSON `ok` value even when the command finishes successfully. A targeted run covers only its specified targets. Return to a full run before presenting the project. For large results use `--offset` and `--limit` on the report.
- **Handoff** uses `handoff` on an approved revision. Import observed implementation results with `record`. Unknown, linked, failed, missing, stale and excluded are distinct from verified behavior. Visual and release evidence have their own fields.
- **MCP** uses the same operations prefixed with `forma_`. Configure a trusted stdio client with the absolute path to `skills/forma/scripts/forma` as the command and `["mcp"]` as its arguments. The optional `FORMA_WORKSPACE` limits file input and output to a dedicated working directory, defaulting to `workspace` in the store. `forma_snapshot` and image-enabled `forma_inspect_selection` include PNG content. Both interfaces share all local projects in the same store. Neither offers an approval operation.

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
| `npm run matrix` | 42 sample states in nine browser configurations, including RTL, dark mode, narrow layouts and enlarged text |
| `npm run codex:check -- --live` | An explicit model request on a fictional selection with review, comparison and discard. Uses the signed-in CLI and may incur usage |
| `npm run navigation:scale` | Synthetic pan, Fit and keyboard navigation with 12, 300 and 1,000 states |
| `npm run scale` | 100 screens and 300 states, byte-for-byte selective versus full redraw |
| `npm run ui-scale` | 30 warm browser trials of overview, filtering and search |
| `npm run web-evidence` | An independent sample web build with a recorded behavior check and stale evidence after a design change |
| `npm run native-evidence` | An offscreen AppKit shift editor on macOS with Swift and the macOS SDK |

See [2.3 results and limits](docs/release-2.3.md), [earlier verification](docs/verification.md), [preview checks](docs/qa.md), [storage and recovery](docs/storage.md), [the independent web example](docs/web-evidence.md), [the native Mac example](docs/native-evidence.md) and [the eight-brief comparison kit](docs/benchmark.md).

## License

Forma source is offered under [Apache 2.0](LICENSE). Third-party code, images and fonts retain their own terms. See [bundled notices](src-tauri/Third-Party.txt) and the credits for [Sera](examples/service/CREDITS.md), [Wayfare](examples/wayfare/CREDITS.md) and [Roster](examples/roster/CREDITS.md).
