<div align="center">
  <img src="ui/mark.svg" width="52" height="52" alt="">
  <h1>Forma</h1>
  <p><strong>A local-first design canvas for Codex.</strong></p>
  <p>Give Codex a brief. Try three working designs. Pin feedback to the exact screen and decide which changes to keep.</p>
  <p>
    <a href="https://ebrahim-2.github.io/forma/">Try the interactive demo</a> ·
    <a href="#get-forma-for-mac">Mac preview</a> ·
    <a href="#quick-start">Run from source</a> ·
    <a href="#connect-codex">Connect Codex</a> ·
    <a href="CONTRIBUTING.md">Contribute</a>
  </p>
</div>

[![Meridian in Forma. Compare a field guide, an interactive trail map and a departure schedule side by side.](site/compare.png)](https://ebrahim-2.github.io/forma/#tour)

## Why I built Forma

I wanted to give an AI a product problem and come back to something I could try. A screenshot can show a beautiful booking screen. It takes a working prototype to answer my next question. If Saturday sells out, can I move both hikers to Sunday without choosing their trail again?

I built Forma with Codex so I could try several answers side by side, point at the part that felt wrong, and see the proposed change before keeping it. The project remembers the brief, the screen, the decision and the version I reviewed. I can start a new conversation and pick up where I left off.

Forma is free and open source. The canvas, sample projects and local review tools work without an AI account. Using Codex requires your own access and can count toward your plan.

## Get Forma for Mac

[Download Forma 2.4 for Apple silicon](https://github.com/ebrahim-2/forma/releases/download/v2.4.0/Forma-2.4.0-macOS-arm64-local-adhoc.zip) · [Release notes and checksums](https://github.com/ebrahim-2/forma/releases/tag/v2.4.0) · [Source ZIP](https://github.com/ebrahim-2/forma/archive/refs/tags/v2.4.0.zip)

**Developer preview.** The app has a local ad hoc signature. Apple Developer ID signing and notarization are still pending. Unzip the archive and open **Forma.app**. If macOS blocks it, use the [browser setup](#quick-start) or [build locally](#build-the-mac-app).

| What you want to do | What you need |
| --- | --- |
| Try the [website demo](https://ebrahim-2.github.io/forma/) | A browser. The demo uses fictional data and saves no projects. |
| Review projects in the Mac app | An Apple silicon Mac, macOS 13 or newer and room for a 1200 × 680 window. The included examples work offline. |
| Run the full browser studio | Git, Node.js 24.13 or newer, npm and Chrome or Playwright Chromium. Use a desktop browser. |
| Design with Codex | The source folder, browser prerequisites and Codex access. Direct requests from the app also need a signed-in Codex CLI. |
| Build the Mac app | The browser prerequisites plus Rust, Cargo and Xcode Command Line Tools on macOS. |

## Quick start

Run the studio locally from a checkout. No API keys are needed to explore it.

```sh
git clone https://github.com/ebrahim-2/forma.git
cd forma
npm ci
npx playwright install chromium
npm start
```

Open [localhost on port 4318](http://127.0.0.1:4318) on the same computer. An empty library starts with seven examples. Preview images finish loading in the background. Press **Ctrl+C** to stop the server. Run `npm run doctor` for a local setup check that renders a sample in a temporary library.

### Try the two new examples

**Meridian** explores how people choose a walk. Open **Compare**, select Tenaya Lake, then choose a date. Saturday is full. Try switching to Sunday in each design. Check whether the pass keeps both hikers, the lake and the 4 pm departure. Turn on **Blind comparison** to hide the direction names.

**Relay** follows a fictional satellite launch. Switch from UTC to Eastern, follow the launch and respond to a weather hold. Pick a new window and check the reminder time. Everything is simulated.

![Relay’s flight tracker with an illustrated orbit and a local countdown in Forma Preview.](site/relay.png)

### Review one change

1. Double-click an artboard to play it. Press **C** on the canvas to pin feedback.
2. Choose **Ask Codex** on a selected element. Inspect what would be shared before sending. **Edit label locally** works without a model. Both actions in the Mac app require the [connected source folder](#connect-codex).
3. Compare the proposed draft with the original. Choose **Keep change** or **Discard draft**. [Review the data flow](docs/codex-canvas.md#what-is-shared).

Open **Quick actions** with **⌘⇧P** or **Ctrl+Shift+P** to jump to a studio, a review tool or an appearance setting. **⌘K** searches projects on Home and finds artboards on Canvas. Switch between System, Light and Dark without changing a prototype’s theme.

<details>
<summary>See the canvas, design system and keyboard navigation</summary>

![The Meridian booking journey from trail choice to pass.](site/canvas.png)
![Measured Meridian typefaces, colors, spacing and live SVG symbols.](site/system.png)
![Quick actions in dark mode showing Forma’s five creative studios.](docs/quick-actions.png)

</details>

## Connect Codex

Keep the checkout in a permanent folder. On macOS, run the setup command there and open a fresh Codex conversation.

```sh
./Connect\ Forma.command
```

The script checks the authoring tools and links the [Forma skill](skills/forma/SKILL.md) into `~/.codex/skills/forma`. Use `./Disconnect\ Forma.command` from the same folder to remove the link. Your projects stay on disk.

**If setup works in Terminal but the Mac app cannot find Node or Codex**, check the [desktop tool locations](docs/desktop.md#desktop-tool-locations). You can also use the local browser studio from the same checkout.

> $forma Design an app for finding a quiet place to study. Show three interactive directions. Let me try a full venue, a denied location request and a lost connection. Wait for me to choose a direction.

To resume later, give Codex the project name and ask it to read the latest pins. You can also choose **New project → Copy for Codex**. Saving a brief or comment alone never starts a model.

## How I built it

I split the work between a local review app and a set of authoring tools. A reviewer can open a saved design offline. An agent can address a specific state such as `guide-trail/full`, find the decision behind it and propose a change against the same revision.

| Design problem | Implementation |
| --- | --- |
| Let an agent and a reviewer refer to the same screen | A [typed design language](docs/fdl.md) gives pages, states, components and transitions stable IDs. Custom React, CSS and SVG handle unusual layouts and interactions. |
| Keep a large canvas usable | React and TypeScript render the visible artboards. Saved previews share an image cache. Active prototypes run in isolated frames. [Canvas guide](docs/canvas.md) |
| Keep decisions across conversations | SQLite records feedback and approvals. Each project has Git snapshots of its source. A new revision requires its own review. [Storage model](docs/storage.md) |
| Keep desktop review local | Tauri 2, Rust and macOS WebKit load saved prototypes. A Node worker handles explicit authoring tasks. The CLI and MCP server share validated operations. [Developer guide](docs/developers.md) |
| Check what the user will see | esbuild compiles the prototype. Playwright runs interactions. axe-core and pixelmatch help catch accessibility issues and visual changes. [Verification](docs/qa.md) |

### What else is inside

- **Design systems** — inspect rendered text, spacing, colors and actual SVG paths. Try [Google Fonts](docs/google-fonts.md), compare weights and see missing characters. The local catalog contains 1,946 families, including 59 tagged for Arabic.
- **Creative tools** — browse [open-source icons](docs/icons.md), draw custom vectors and create [brand kits](docs/assets.md), [illustrations](docs/illustrations.md), [type specimens](docs/type-studio.md) and [motion](docs/motion.md).
- **Design lab** — compare directions, [rehearse interruptions](docs/journey-lab.md), [prepare blind reviews](docs/comparison-pack.md) and [stage updates from a production design system](docs/design-sync.md).
- **Handoff** — [track implementation evidence](docs/sync.md) for each platform and screen independently of prototype checks. A browser preview alone cannot establish native behavior.

Projects live in `~/Library/Application Support/dev.forma.studio/Library` on macOS and `.forma/` in the checkout on other platforms. Set an absolute `FORMA_HOME` to use an isolated library. Google Fonts downloads selected files on demand. The sample text stays on the device. [Data and security](SECURITY.md)

### Build the Mac app

After completing the browser setup and installing the Mac prerequisites, run these commands from the checkout.

```sh
npm run desktop:build
open src-tauri/target/release/bundle/macos/Forma.app
```

Read the [desktop guide](docs/desktop.md) for upgrades and the [release guide](docs/release.md) for package verification.

## Contribute

Start with a [small change and a focused test](CONTRIBUTING.md). New example projects, keyboard improvements and better recovery from failed actions are welcome. Use fictional data in screenshots and issue reports.

[Workspace guide](docs/studio.md) · [Architecture](docs/developers.md) · [What changed in 2.4](docs/release-2.4.md) · [Security reports](SECURITY.md)

## License

Forma is licensed under [Apache 2.0](LICENSE). Fonts, images and dependencies retain their own licenses. See the [bundled notices](src-tauri/Third-Party.txt) and credits for [Meridian](examples/meridian/CREDITS.md), [Relay](examples/relay/CREDITS.md), [Sera](examples/service/CREDITS.md), [Wayfare](examples/wayfare/CREDITS.md) and [Roster](examples/roster/CREDITS.md).
