# Contributing to Forma

Reproduce the problem on a bundled example when possible. Include the Forma version or commit, the platform, what you tried and what you expected. For a new feature, describe the design task and the point where the existing workflow gets in the way. Follow [the security policy](SECURITY.md) for sensitive reports.

## Try a change locally

Use Git and Node.js 24.13 or newer. From the repository root, start with an isolated library so a development run leaves your usual designs alone.

```sh
export FORMA_HOME="$(mktemp -d)"
npm ci
npx playwright install chromium webkit
npm start
```

Open the local address printed in the terminal. Stop the server with **Ctrl+C**. Keep the same terminal for the checks below so the library stays isolated.

## Choose the right checks

Run the fast checks after a code change. These also work without installing browsers.

```sh
npm run check
node --import tsx --test tests/canvas-camera.test.ts tests/canvas-layout.test.ts tests/work-retry.test.ts
```

Run `npm test` for the full application suite. Add a regression test for a bug. For Home or canvas changes, check WebKit too.

```sh
FORMA_CANVAS_ENGINE=webkit node --import tsx --test tests/canvas-release.test.ts tests/home-ui.test.ts tests/unified-home.test.ts
```

- For desktop changes, follow the [macOS build and acceptance instructions](docs/desktop.md#build-verify-and-distribute-locally). Run the normal build last to replace the test probe.
- For sample changes, run `npm run matrix` and check [the release fixtures](docs/release.md#protect-example-data). Review any new source, asset licenses and generated output.
- For agent operations, test both the CLI and MCP paths. Keep direction choices and implementation approvals in the reviewer's hands.

## Open a pull request

Keep each PR focused. Explain what changed, list the checks you ran and flag anything untested. For visible changes, include a small screenshot using fictional data. Leave local libraries, exports, credentials and build products out of the commit.

The [CI workflow](.github/workflows/ci.yml) runs quick checks on Linux. The macOS suite follows on pull requests, public main pushes, version tags and manual runs. Only version tags produce temporary packages for review. Publishing is a separate [maintainer step](docs/release.md).

## Find your first change

| Area | Start here | Focused check |
| --- | --- | --- |
| Home, keyboard access or denied permissions | [Home](ui/Home.tsx), [project types](src/project-cards.ts), [Quick actions](ui/QuickActions.tsx), [feedback](ui/Feedback.tsx) | `node --import tsx --test tests/{home-guide,unified-home,quick-actions,feedback}.test.ts` |
| Canvas navigation | [Canvas](ui/Canvas.tsx), [camera](ui/canvas-camera.ts) | `node --import tsx --test tests/canvas-release.test.ts` |
| An interactive example | [Meridian](examples/meridian/), [Relay](examples/relay/) | `npm run matrix` with an isolated library |
| A Codex operation | [CLI](src/cli.ts), [MCP](src/mcp.ts), [skill](skills/forma/SKILL.md) | `node --import tsx --test tests/codex-studio.test.ts` |
| Static website | [HTML, CSS and JS](site/), [website checks](scripts/site-check.mjs), [offline tour](scripts/site-offline.mjs) | `npm run site:check` |

Home and Codex share [project metadata and search rules](src/project-cards.ts). Keep app revisions and media versions separate. Cover overlapping IDs and a graphic gaining a timeline in tests. If you change the media renderer or either demo template, run `node scripts/site-studies.mjs` to rebuild [the tour samples](site/studies.js). Run `npm run site:check` to verify that the poster and movie downloads still open as Forma projects.

For web-only edits, serve the static directory with `python3 -m http.server 8080 --bind 127.0.0.1 --directory site`. No app build or account is required. The [Pages workflow](.github/workflows/pages.yml) publishes only the contents of that directory on changes merged to main. Keep links relative to the project site. Confirm the Mac download target and use only English captures from an isolated example library.

Add a high-value test with your change. For example, reproduce a denied clipboard in a test context, prove the text remains selectable and check that the project revision has not changed. Run `npm run doctor` for a disposable sample render before debugging setup problems.

Fork the repository, branch from main and open a pull request against `ebrahim-2/forma`. You can contribute to the React studio, examples and docs without signing credentials. Changes to the Rust host should pass `cargo fmt --manifest-path src-tauri/Cargo.toml --check` and the desktop checks above. Include asset origins and licenses with new artwork, fonts or icon sets.
