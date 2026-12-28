# <img src="ui/mark.svg" width="36" height="36" alt=""> Forma

**Forma is a local-first design studio built for Codex.** Give Codex a brief and ask for three working app designs, a layered poster or a motion video. Try the flow, mark a layer or pause on a frame. Codex can read the exact project and revision behind your feedback.

**[Download Forma 2.5.0 for Apple silicon](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/Forma-2.5.0-macOS-arm64-notarized.zip)** to open app designs, graphics and motion videos from one Home. Explore seven examples, review saved work and export media offline. Codex is the only integrated AI assistant. [Connect the Forma skill](#connect-codex) to design from a Codex chat.

[Mac requirements](#get-forma-for-mac) · [Try all three projects](https://ebrahim-2.github.io/forma/#projects) · [Offline tour](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/Forma-tour.html) · [Run locally](#quick-start) · [Connect Codex](#connect-codex) · [How Codex queries the canvas](#how-codex-queries-the-canvas) · [FDL](#forma-design-language) · [Architecture](#how-it-works) · [Contribute](CONTRIBUTING.md)

[![Forma Canvas with the Meridian project open. Four artboards show the walk selection, a sold-out Saturday, Sunday availability and the final pass. The left sidebar lists pages and artboards.](site/canvas.png)](site/canvas.png)

*Meridian, one of seven bundled projects. Move the second artboard anywhere on the canvas and Codex can still find it by its stable key, `guide-trail/full`.*

## Why I built Forma

I wanted to give Codex a product brief, let it explore several approaches and come back when there was a real design decision to make. That only works if a fresh session can tell which screen I mean, what we tried and why we chose one behavior over another.

Take the screen above. Saturday has sold out. The button says **Switch to Sunday**. The pixels show the answer, but the important part is the [decision behind it](examples/meridian/project.json#L32-L48). Sending two hikers back to the trail list would make them start over. Offering the same walk at the same time on Sunday lets them change just the date.

I wanted that decision to live alongside the screen. So I built Forma with Codex around a shared project model. The agent can look up the decision, change the interaction, run the journey and bring back a draft. I can try it on the canvas, point to the exact element that feels wrong and decide what to keep. The next session can pick up from that revision.

## One Home for every project

[![Home with an Afterglow poster, a six-second Phase Shift movie and Meridian app designs alongside the bundled examples](docs/projects-home.png)](docs/projects-home.png)

Choose [**New project**](docs/project-picker.png) once. When you come back, select a thumbnail or press **⌘K**, type a name and press **Enter**. Forma opens the workspace for the saved project.

| Project type | What to ask Codex | Where you review it |
| --- | --- | --- |
| App design | “Design three ways to book this walk. Show me what happens when Saturday sells out.” | Start with a brief. Open the canvas to compare working screens and pin feedback. |
| Graphic | “Make a mountain poster with a bold title. Keep the sky, ridges and lettering on separate layers.” | Inspect the layers and export PNG or SVG. |
| Motion video | “Turn the booking screens into a six-second demo. Hold the final pass long enough to read it.” | Scrub the timeline, comment on a frame and export silent MP4 or WebM. |

[Try the examples in your browser](https://ebrahim-2.github.io/forma/#projects). Compare the same booking flow in three designs, change the poster palette or play the title sequence. Bring a downloaded poster or video into **New project → Open a copy**.

### How Codex finds your work

Ask Codex `$forma Find my latest motion video. Tell me its dimensions and duration before making any changes.` The [project catalog](src/project-cards.ts) gives Home and Codex the same names, types and search rules. Codex can use `forma_projects` over MCP or run the corresponding CLI command.

```sh
./skills/forma/scripts/forma projects --type motion --limit 1
```

An app and a graphic can share an ID. The catalog distinguishes `app:orbit` from `media:orbit`. A graphic keeps its ID, version history and star when you add a timeline. The catalog reports its new type as `motion` without loading the artwork into the Codex response.

<a id="query-the-canvas"></a>
<a id="how-your-ai-queries-the-canvas"></a>

## How Codex queries the canvas

Once you [connect Codex](#connect-codex), try asking about the screen above in a fresh conversation.

> $forma In Meridian, why do we offer Sunday when Saturday is full? What did we rule out?

Codex can trace `guide-trail/full` to the recorded decision, `next-day`. It can explain why returning to the trail list would make both hikers choose their walk again, even if the original conversation is long gone.

| What you ask about Meridian | Query Codex can use | What Forma returns |
| --- | --- | --- |
| Where is the sold-out screen? | `pages` | The position, size and open comment count for **Saturday full**, one of 12 artboards. |
| Why do we offer Sunday? | `why` | The incoming action, the `recover` requirement, the `next-day` decision and the rejected alternative. |
| What must stay the same when the hikers switch dates? | `context` | The pass must keep the same trail, time and two hikers. The requirement links to `guide-trail/full` and `guide-trail/pass` in the Field guide. |
| What could change if we update the action color? | `impact` | Four candidate states in the Field guide. Codex can compare renders to check which ones actually changed. |

### What Codex runs

Forma exposes the artboards as a graph of states, requirements, decisions and tests. These are the read-only CLI calls behind the questions above. To reproduce them, start the [local studio](#quick-start) once to load the examples and open another terminal at the repository root.

```sh
F=./skills/forma/scripts/forma

"$F" pages meridian --page all --key guide-trail/full
"$F" why meridian --key guide-trail/full
"$F" context meridian --requirement recover --direction guide
"$F" impact meridian --token action --direction guide
```

The canvas and the query engine call the same [geometry function](src/canvas-geometry.ts). Here's part of the first result on an untouched board.

```json
{
  "key": "guide-trail/full",
  "name": "Saturday full",
  "x": 466, "y": 0, "width": 390, "height": 806,
  "goal": "Find the closest open day without losing the trail or the party size.",
  "openComments": 0
}
```

Codex can also use the [Model Context Protocol server](src/mcp.ts). It shares **typed operations** with the [CLI](src/cli.ts) through one [operation registry](src/core.ts) and Zod input schemas. To answer the Sunday question over MCP, Codex calls `forma_why` with `{"id":"meridian","key":"guide-trail/full"}`. Configure a stdio client to run `./skills/forma/scripts/forma mcp` from this checkout. See the [agent interface](docs/developers.md#agent-interface) for file access and pagination.

## Forma Design Language

Codex can write a screen in **FDL v2**, Forma’s JSON design language for reusable components, variants, layout, state and transitions. This button comes from the [Field Notes source](examples/field-notes/design.fdl.json).

```json
{
  "use": "action",
  "variant": "solid",
  "id": "edit",
  "text": "Edit sighting",
  "on": { "go": "journal/write" }
}
```

`use` resolves the shared component. `id` gives the rendered control an anchor for feedback. `go` declares the next state. The [compiler](src/fdl-compile.ts) builds the project graph and React entries from the same document. Preview the complete example without saving a revision.

```sh
./skills/forma/scripts/forma fdl --from examples/field-notes --mode preview
```

For custom interactions, Codex can use React, CSS and SVG. Field Notes combines FDL with a [hand-coded bird illustration](examples/field-notes/Plate.tsx). [Meridian](examples/meridian/) uses React and `project.json` directly. Both paths support the same queries, comments and checks. [Read the FDL guide](docs/fdl.md).

## How it works

| Layer | Stack | Design choice |
| --- | --- | --- |
| [Canvas](ui/Canvas.tsx) | React 19, TypeScript, CSS, SVG | Mount artboards near the viewport, reuse [cached thumbnails](ui/CanvasImage.tsx) and run interactive designs in sandboxed frames. A large board can stay navigable without running every screen. |
| [Desktop](src-tauri/src/main.rs) | Tauri 2, Rust, macOS WebKit | Serve compiled previews locally and move reads off the UI thread. Offline review needs no Node server. The same [studio](ui/transport.ts) can use HTTP in a desktop browser. |
| [Project store](src/store.ts) | SQLite and [bare Git](src/store-history.ts) | Keep source snapshots in Git and query comments, reviews and evidence in SQLite. Writes check the base revision. Retrying an identical request returns the existing result. |
| [Authoring](src/studio-worker.ts) | Node.js, TypeScript, Zod, CLI, MCP | Validate operations at the boundary. The desktop invokes a fixed worker for explicit authoring actions. Agent tools cannot approve their own work. |
| [Rendering and QA](src/qa.ts) | esbuild, Playwright, Chromium, axe-core, pixelmatch | Compile the prototype, replay actions and compare the result. [Dependency fingerprints](src/qa-graph.ts) include reachable screens for scripted journeys so a change downstream can invalidate an earlier check. |

### What happens when you click Ask Codex

1. Forma [resolves the selection](src/shared-selection.ts) against the current revision and layout. You review what the app will send.
2. The [Codex runner](src/codex-run.ts) checks that the reviewed payload still matches. It runs an ephemeral, read-only Codex CLI session and requires a structured answer.
3. Forma stages a [draft](src/proposals.ts) for comparison. **Keep change** verifies the draft checksum before committing. **Undo** creates a restore revision, so the intervening work stays in history.

That sequence describes in-app requests. The CLI and MCP also support complete project authoring. See [what is shared](docs/codex-canvas.md#what-is-shared) and [how revisions work](docs/storage.md).

### Design system and implementation

Inspect [live typography, colors, spacing and SVG paths](docs/design-system.md). Try [Google Fonts](docs/google-fonts.md), choose [open-source icons](docs/icons.md), or build [illustrations](docs/illustrations.md), [type specimens](docs/type-studio.md) and [Rive motion](docs/motion.md). [Implementation evidence](docs/sync.md) tracks each platform separately. Passing a Chromium test leaves native iOS and Android behavior unverified.

## Graphics and motion

[![Forma editing a six-second motion study with a layer stack, canvas and timeline](docs/media-workspace.png)](docs/media.md)

Choose **New project → Graphic** or **Motion video** in the Mac app. To start from a prompt instead, try this in Codex with the [Forma skill connected](#connect-codex).

> $forma Make a six-second title sequence for Orbit using the Phase template. Show me a still at two seconds before exporting the movie.

Select the new video on **Home** to inspect its layers and scrub through the timeline. The desktop app works offline without a Forma account. Send a teammate an editable copy when you want feedback. Review the returned changes by layer and time before accepting them.

The [same document](src/media-model.ts) drives the preview, standalone SVG, PNG and silent MP4 or WebM. [Mediabunny](https://github.com/Vanilagy/mediabunny) packages the movie on the device. The [SQLite library](src/media.sql) keeps local versions, and [eight Codex tools](docs/media-commands.md) read and edit those versions without starting the app.

[Try a movie or a poster](docs/media.md) · [CLI and MCP examples](docs/media-commands.md)

## Get Forma for Mac

[Download Forma 2.5.0 for Apple silicon](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/Forma-2.5.0-macOS-arm64-notarized.zip) · [Release notes](https://github.com/ebrahim-2/forma/releases/tag/v2.5.0) · [Matching source ZIP](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/Forma-2.5.0-source.zip)

**Developer ID signed and notarized by Apple.** Check the ZIP against [SHA256SUMS](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/SHA256SUMS). Quit any running copy of Forma, unzip the download and drag **Forma.app** to Applications. Open **New project** to choose your workspace.

| What you want to do | What you need |
| --- | --- |
| Try the [website demo](https://ebrahim-2.github.io/forma/) | A browser. The demo uses fictional data and saves no projects. |
| Review designs or create and export graphics and videos | An Apple silicon Mac, macOS 13 or newer and room for a 1200 × 680 window. The app includes the media editor and video encoder. |
| Run the full browser studio | Git, Node.js 24.13 or newer, npm and Chrome or Playwright Chromium. Use a desktop browser. |
| Design with Codex | The source folder, browser prerequisites and Codex access. Direct requests from the app also need a signed-in Codex CLI. |
| Build the Mac app | The browser prerequisites plus Rust, Cargo and Xcode Command Line Tools on macOS. |

## Quick start

Run the latest studio locally from a checkout of `main`. Exploring it needs no API keys. For AI design, [connect Codex](#connect-codex) after setup.

```sh
git clone https://github.com/ebrahim-2/forma.git
cd forma
npm ci
npx playwright install chromium
npm start
```

Open [localhost on port 4318](http://127.0.0.1:4318) on the same computer. An empty library starts with seven examples. Preview images finish loading in the background. Press **Ctrl+C** to stop the server. Run `npm run doctor` for a local setup check that renders a sample in a temporary library.

Open **Meridian → Canvas**. Double-click **Saturday full**, move the hikers to Sunday and check the pass. Press **C** on the canvas to pin feedback. **⌘K** locates artboards and **⌘⇧P** opens Quick actions.

The [interactive website](https://ebrahim-2.github.io/forma/) also works as a [downloadable HTML tour](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/Forma-tour.html). Open the downloaded file in a browser if GitHub Pages is unavailable.

## Connect Codex

If you installed the Mac app, unzip the [matching source](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/Forma-2.5.0-source.zip) in a permanent folder. If you already have a checkout, use that folder. Install Git, Node.js 24.13 or newer and npm. Run the setup command there and open a fresh Codex conversation.

```sh
./Connect\ Forma.command
```

The script checks the authoring tools and links the [Forma skill](skills/forma/SKILL.md) into `~/.codex/skills/forma`. Use `./Disconnect\ Forma.command` from the same folder to remove the link. Your projects stay on disk.

**If setup works in Terminal but the Mac app cannot find Node or Codex**, check the [desktop tool locations](docs/desktop.md#desktop-tool-locations). You can also use the local browser studio from the same checkout.

> $forma Design an app for finding a quiet place to study. Show three interactive directions. Let me try a full venue, a denied location request and a lost connection. Wait for me to choose a direction.

To resume later, give Codex the project name and ask it to read the latest pins. To start from Home instead, choose **New project → App design**, save your brief and choose **Copy for Codex**. Saving a brief or comment alone never starts a model.

Forma is free and open source. Reviewing the examples, leaving comments and running local checks require no model account. Codex usage depends on your plan. Projects live in `~/Library/Application Support/dev.forma.studio/Library` on macOS and `.forma/` in the checkout elsewhere. Set an absolute `FORMA_HOME` to isolate a test library.

### Build the Mac app

After completing the browser setup and installing the Mac prerequisites, run these commands from the checkout.

```sh
npm run desktop:build
open src-tauri/target/release/bundle/macos/Forma.app
```

Read the [desktop guide](docs/desktop.md) for upgrades and the [release guide](docs/release.md) for package verification.

## Contribute

Start with a [small change and a focused test](CONTRIBUTING.md). New example projects, keyboard improvements and better recovery from failed actions are welcome. Use fictional data in screenshots and issue reports.

[Workspace guide](docs/studio.md) · [Architecture](docs/developers.md) · [What changed in 2.5](docs/release-2.5.md) · [Security reports](SECURITY.md)

## License

Forma is licensed under [Apache 2.0](LICENSE). Fonts, images and dependencies retain their own licenses. See the [bundled notices](src-tauri/Third-Party.txt) and credits for [Meridian](examples/meridian/CREDITS.md), [Relay](examples/relay/CREDITS.md), [Sera](examples/service/CREDITS.md), [Wayfare](examples/wayfare/CREDITS.md) and [Roster](examples/roster/CREDITS.md).
