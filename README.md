<div align="center">
  <img src="ui/mark.svg" width="60" height="60" alt="">
  <h1>Forma</h1>
  <p><strong>A local-first design canvas for Codex.</strong></p>
  <p>Give Codex a brief. Try several working designs. Pin feedback to the exact screen and review the change before you keep it.</p>
  <p>
    <a href="#quick-start">Quick start</a> ·
    <a href="#connect-codex">Connect Codex</a> ·
    <a href="docs/studio.md">Workspace guide</a> ·
    <a href="docs/developers.md">Developer guide</a> ·
    <a href="docs/release-2.3.md">What's new in 2.3</a>
  </p>
</div>

![Sera on the Forma canvas. Four screens show how a restaurant host can recover when another booking takes the selected table.](docs/canvas.png)

**Forma keeps design decisions attached to the screens they affect.** A project holds the brief, interactive alternatives, reusable components, comments and revision history. Codex can pick up the next task in another conversation. You choose the direction and approve the exact version for handoff.

## Quick start

Use Git, Node.js **24.13+** and npm. You can explore all five sample projects without a Codex account.

```sh
git clone https://github.com/ebrahim-2/forma.git
cd forma
npm ci
npx playwright install chromium
npm start
```

Open [the local studio](http://127.0.0.1:4318) in a desktop browser. On first launch, an empty library gets the examples. Screen previews finish loading in the background. You can skip the Chromium download if Chrome is already installed. Press **Ctrl+C** to stop the server.

### Build the Mac app

The desktop build has been tested on **Apple silicon**. You also need Rust, Cargo and Xcode Command Line Tools. After installing the dependencies above, run these commands from the checkout.

```sh
npm run desktop:build
open src-tauri/target/release/bundle/macos/Forma.app
```

The app runs offline for review and shares the Mac library with the CLI. The local build uses an ad hoc signature. [Build details and distribution limits](docs/desktop.md)

## Try a real design decision

Open **Sera** from Home. A restaurant host has promised a table to four people at 7 pm. Another booking takes that table. Which design makes it easiest to offer an alternative without losing the guest’s details?

1. **Canvas** — press **⌘0** to see every screen. Double-click the floor plan to play it. Try to reserve Table 4.
2. **Compare** — repeat the task with a time ledger and a preference picker. Use **Blind comparison** to hide the recommendation until you have a favorite.
3. **Pin feedback** — press **C** on the canvas and mark the control that needs work. The pin records the screen, state, revision and display settings.
4. **System** — inspect the components, type, colors and spacing used by the chosen design.

<details>
<summary>See Home and the design system</summary>

![Home groups recently edited projects above untouched examples in this demonstration library.](docs/home.png)

![The Sera design system shows type, color, spacing and components beside a rendered screen.](docs/system.png)

</details>

## Connect Codex

On macOS, keep the checkout in a permanent folder. Run the setup script from that folder and start a fresh Codex conversation.

```sh
./Connect\ Forma.command
```

Setup checks the tools and links the [Forma skill](skills/forma/SKILL.md) into `~/.codex/skills/forma`. To remove the link, use `./Disconnect\ Forma.command` from the same checkout. Your designs stay in the library.

**Start a project** by sending a brief like this one.

> $forma Design a field notebook for birdwatchers on iOS and Android. Let me log a sighting with one hand, even offline. Show three interactive approaches. Test each with a lost connection and wait for me to choose.

**Continue later** with the same project name.

> $forma Resume the field notebook. Read my pins, revise the chosen direction and show me what changed.

You can also choose **New project** on Home and use **Copy for Codex**. Saving a brief or comment by itself does not start a model.

### Review one change

In the Mac app, open a project and choose **Codex → Start with the latest Sera example** to make a practice copy. Double-click the floor plan, choose **Ask about an element** and select the bottom button. Ask for “Review booking” as the label. Compare the two versions, then **Keep change** or **Discard draft**.

![A proposed change to one button, shown next to the original with the rest of the screen preserved.](docs/codex-draft.png)

**Edit label locally** works without a model. **Send to Codex** uses your signed-in Codex CLI and may count toward your plan. Review the prompt and optional image before sending. [What Codex receives](docs/codex-canvas.md#what-is-shared)

## How it works

| Layer | What it does |
| --- | --- |
| Tauri 2, Rust and WebKit | Run the Mac review window and serve saved prototypes locally. |
| React and TypeScript | Draw the visible part of the canvas, play prototypes and compare alternatives. |
| SQLite and Git | Store each project’s decisions, comments and source revisions in its own library. |
| Codex skill, CLI and MCP | Give agents the same project state, screen IDs, design rules and review history. |
| Playwright, axe-core and pixelmatch | Exercise interactions, check accessibility and compare rendered screens. |

The desktop workspace supports windows of **1200 × 680** and larger. Designs can target web, iOS, Android and macOS. [Implementation evidence](docs/sync.md) tracks what was tested in the actual app separately from prototype checks.

### Project data

On macOS, projects live in `~/Library/Application Support/dev.forma.studio/Library`. Other systems default to `.forma/` inside the checkout. Use an absolute `FORMA_HOME` for an isolated library. Use trusted project sources and fictional data when sharing examples. See [backup and recovery](docs/storage.md) and [security reporting](SECURITY.md).

## Compare before committing to a direction

Ask Codex to show three ways to complete one task, then try what happens when it goes wrong. Forma can [group research by behavior](docs/patterns.md), [play early studies](docs/studies.md), [test a recovery](docs/simulation.md) and [compare rendered type and components](docs/consistency.md). A fresh critic can review shuffled screenshots before seeing the design rationale.

[Follow the creative review workflow](docs/creative-review.md) to use prior decisions and anonymous task results in the next design. Only a person can choose the direction and approve handoff.

## Explore further

- **Design with Codex** — [Workflow](docs/workflow.md) · [Canvas pages](docs/canvas-authoring.md) · [Design systems](docs/system-authoring.md) · [Forma Design Language](docs/fdl.md)
- **Create assets** — [Brand kits and fonts](docs/assets.md) · [Rive animation](docs/motion.md)
- **Verify a design** — [Creative review](docs/developers.md#visual-review) · [Visual audits](docs/audit.md) · [Preview checks](docs/qa.md) · [Native examples](docs/mobile.md)
- **Build on Forma** — [CLI and MCP](docs/developers.md#agent-interface) · [Contributing](CONTRIBUTING.md) · [Release process](docs/release.md)

## License

Forma is licensed under [Apache 2.0](LICENSE). Third-party software, images and fonts retain their own licenses. See the [bundled notices](src-tauri/Third-Party.txt) and credits for [Sera](examples/service/CREDITS.md), [Wayfare](examples/wayfare/CREDITS.md) and [Roster](examples/roster/CREDITS.md).
