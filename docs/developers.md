# Developer guide

[Quick start](../README.md#quick-start) · [Contributing](../CONTRIBUTING.md) · [Build the desktop app](desktop.md)

## Architecture

| Layer | Technology and responsibility |
| --- | --- |
| Desktop | Tauri 2, Rust, macOS WebKit. Read project snapshots, serve precompiled sandboxed prototypes and write reviewer events without a Node server. |
| Studio | React 19, TypeScript, CSS and SVG. Render visible graph tiles and up to three live concepts. |
| Project | SQLite event records, Git source snapshots, stable state IDs and local assets. Per-project revision checks guard updates. |
| Agent | Node.js, Zod, CLI, MCP and a Codex skill. FDL v2 represents components, variants, adaptive layouts and interactions. FDL v1 remains available for focused edits. React, CSS and SVG let authors implement custom behavior and visuals. |
| Checks | esbuild, Playwright Chromium, axe-core, pixelmatch and PNG comparison. Separate AppKit, UIKit and Android examples exercise native evidence import. |

See [intent and typed edits](intelligence.md), [observing prototypes](perception.md), [local creative tools](creative.md) and [the desktop build](desktop.md).

## Agent interface

Forma’s AI workflow is built for Codex. Start with `projects` in the CLI or `forma_projects` over MCP. This reads the same project types as [Home](studio.md#open-a-project) and returns names, keys and version metadata without loading images into the response. Filter by `--type app`, `--type graphic` or `--type motion`. The default page has 24 results. Continue with `--offset` and request up to 100 with `--limit`. Search names and IDs with `--query`. Exact keys such as `app:orbit` and `media:orbit` select one library. Use the bare ID for later operations.

For a graphic or motion video, read the version with [`media-read`](media-commands.md). For an app, Codex can [query the canvas](../README.md#how-codex-queries-the-canvas) through the CLI or MCP. When you ask why the app offers a different date, Codex can locate the state with `pages`, read the recorded decision with `why` and check related requirements with `context`. If there is no recorded decision, `why` returns `"rationale": "unknown"`.

To reproduce the calls below, start the [studio](../README.md#quick-start) once in an empty library to populate the sample projects. Run the commands from the repository root using the same library.

```sh
F=./skills/forma/scripts/forma
"$F" help
"$F" projects --query meridian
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
"$F" design-review wayfare --limit 6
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

## Visual review

The [creative review guide](creative-review.md) covers `patterns`, `studies`, `consistency`, `simulate`, `art-review`, `taste` and `learn`. Each has the same MCP name prefixed with `forma_`. The work packet exposes next steps by phase. During verification the audit reuses one set of browser measurements for peer comparisons and font coverage. Saved simulation tasks share compilation and a browser with fresh contexts per profile.

Use `design-review PROJECT --revision SHA` to prioritize a [visual critique](../skills/forma/references/visual-review.md) from the saved QA report. It reads one revision, groups identical decoded images and provides representative snapshot commands. Use `--offset` and `--limit` to page through groups or `--run UUID` for a particular archived report. Review the requested targets and the actual rendered text and theme. Compare the primary decision and recovery manually.

The MCP tool `forma_design-review` accepts the same query. It returns text by default. For trusted work, `{"id":"service","limit":3,"images":true}` also requests up to three **unmasked** saved previews (3 MiB total) from that page. The one-based `image` field links a group to its returned PNG. Oversized or unavailable images have no attachment. Check sharing permissions first.

Counts of inspected states come from the saved assessment. An image counts as represented when at least one state in its group is cited. There is no evidence that a specific viewport was seen. Possible setbacks and references to visual identity are inferred from labels, IDs and paths. These hints can miss cases. They never change approvals, evidence or progress.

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

See [2.3 results and limits](release-2.3.md), [earlier verification](verification.md), [preview checks](qa.md), [storage and recovery](storage.md), [the independent web example](web-evidence.md), [the native Mac example](native-evidence.md) and [the eight-brief comparison kit](benchmark.md).
