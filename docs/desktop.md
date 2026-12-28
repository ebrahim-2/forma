# Forma desktop for macOS

## Work from Codex

Start a [design run](workflow.md) with `$forma`. The desktop window uses a single layout at 1200 × 680 or larger. Resize it to give the board more room. A browser window narrower than this scrolls the same workspace. Preview width, platform and accessibility settings apply to the product being designed.

Published designs open on the [canvas](canvas.md). Use **More → Codex activity** to inspect the latest steps. [Codex can list pages and focus an artboard](canvas-authoring.md) at the current revision without recording a choice. Codex can inspect feedback and poll for decisions during the active conversation.

Use [System](design-system.md) to inspect a design direction and sample a rendered screen in light, dark, English or Arabic settings. The viewer measures the preview locally. The [Codex query](system-authoring.md) reads the published library, including documented variants and patterns.

## Save an optional brief

Double-click **Forma.app**. In the latest source build, select **New project → App design** on Home. In the signed 2.4.0 download, **New project** opens the brief directly. Save the brief and paste the generated request into Codex. To recover the request, open **Saved briefs** on Home.

The source build also offers **Graphic** and **Motion video**. Choose a size and a template, then choose **Codex** in the editor to request an edit. [Home](studio.md#open-a-project) opens each saved project in the right workspace.

The active agent reads the ticket, saves a working brief and records its assumptions, product decisions and requirements. A reviewable discovery draft is visible under **More → Project brief**. Once the agent publishes the first concepts, select the project and double-click a screen in **Canvas**. Compare alternatives under **Compare**. Check **More → Screen connections** for missing journeys. Use **Blind comparison** for an initial review without direction names or recommendations. Reveal the options to choose one. Approving a later handoff is a separate choice.

The desktop app and the authoring tools use a common local library. An agent only sees what it reads through the library and what you provide in chat. A transient selection or text field in a live prototype is not shared back automatically. Pin a comment to identify the control and describe what happened. The CLI can reproduce a named state and inspect the DOM after recorded interaction steps.

## Desktop tool locations

Reviewing examples and pinning comments work offline. To edit labels or request drafts from the Mac app, [connect a source checkout](../README.md#connect-codex) and keep it in place. Only direct AI requests require a signed-in Codex CLI.

The app uses a fixed search path for authoring tools. It checks the default fnm directory (`~/.local/share/fnm/aliases/default/bin`), `/opt/homebrew/bin` and `/usr/local/bin` before the bundled ChatGPT tool directories and system paths. The first Node installation must be version 24.13 or newer. If you use a shell-only version manager, run `command -v node` and `command -v codex` in Terminal to compare their locations. Use a supported installation location or start the [browser studio](../README.md#quick-start) from that Terminal.

## Runtime

- Rust opens the shared database and serves project snapshots, images and reviewer operations on worker threads. The review window runs the local React bundle in Apple WebKit. Offline review needs no listening server, shell or Node process. Explicit authoring actions invoke a fixed Node worker in the locally installed skill. [Connection and draft workflow](codex-canvas.md).
- Each revision's interactive HTML is compiled by the authoring tools before review. The window uses a separate sandboxed frame per active direction. A preview receives its own route, display settings and local assets. The top-level window owns the review session. No general filesystem, shell or OS plugin is enabled.
- A revision has a Git snapshot and a SQLite catalog entry. Approvals, comments, replies and implementation evidence have separate event records. Save conflicts use the exact revision. The viewer checks the current revision every three seconds when visible and refreshes on focus. The project list refreshes every ten seconds and on focus.
- Screen connections use saved images. The viewport drives which tiles mount. Only the active concepts run as live previews. HTML generation and browser QA occur outside the desktop process.
- The CLI and MCP share validated operations. The agent owns drafting, rendering and checking. Human direction and handoff approval are studio actions. Use trusted local project sources and test data.

## Data and migration

By default macOS stores the library in `~/Library/Application Support/dev.forma.studio/Library`. New installations copy the seven example projects on first launch into a missing library. If a CLI session creates the library first, run `./skills/forma/scripts/forma seed` to add missing examples and `check` for any standalone examples without reports. Sera includes a managed invitation. Rechecking it requires a new assessment before presentation.

```sh
F=./skills/forma/scripts/forma
"$F" list
"$F" inbox
"$F" desktop-sync
"$F" run service
```

`desktop-sync` repairs derived HTML across revisions. `check` refreshes the state images and QA report on the named revision. `npm run desktop:import -- /path/to/old/.forma` copies projects with verified backups and skips occupied IDs. The old directory remains intact. See [storage and recovery](storage.md).

To use an isolated library, set an absolute `FORMA_HOME` for every process. Launch the executable directly from the same environment. A custom library starts without built-in projects. Shell variables set in Terminal may be absent when opening through Finder.

## Build, verify and distribute locally

Use the Mac prerequisites in the [README](../README.md). Run from the source folder.

```sh
npm ci
npm run check
npm test
npm run desktop:seed
npm run desktop:ui
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --release --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml --release
npm run desktop:check
npm run desktop:build
codesign --verify --deep --strict src-tauri/target/release/bundle/macos/Forma.app
```

`desktop:seed` stages checked-in samples and checks every default state. Real projects stay outside the package. Rebuild the notices after dependency or asset changes with `node --import tsx scripts/desktop-notices.ts`.

`desktop:check` compiles a test-only WebKit probe. It uses a private copy of the packaged resources and refuses to run without a marked test library. This command and the release build use the same target folder. Run the normal `desktop:build` last before copying the app.

The [Mac download](../README.md#get-forma-for-mac) for Apple silicon is signed with Developer ID and includes a stapled Apple notarization ticket. Forma has no automatic updater. Get new versions from [GitHub Releases](https://github.com/ebrahim-2/forma/releases). See the [release guide](release.md) for verification steps.

## Scope

The tool supports web, iOS, Android and macOS in a project brief, platform notes and per-state evidence. A prototype is a browser execution. It cannot confirm native gestures, VoiceOver or TalkBack behavior, safe areas or device performance. The [brand tools](assets.md) can generate SVGs and a printable ASCII display font. The [motion writer](motion.md) produces a focused subset of Rive. Native [sample evidence](mobile.md) covers a single conflict task on each mobile platform. Human design evaluation and physical device checks remain separate.
