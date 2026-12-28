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
FORMA_CANVAS_ENGINE=webkit node --import tsx --test tests/canvas-release.test.ts tests/home-ui.test.ts
```

- For desktop changes, follow the [macOS build and acceptance instructions](docs/desktop.md#build-verify-and-distribute-locally). Run the normal build last to replace the test probe.
- For sample changes, run `npm run matrix` and check [the release fixtures](docs/release.md#protect-example-data). Review any new source, asset licenses and generated output.
- For agent operations, test both the CLI and MCP paths. Keep direction choices and implementation approvals in the reviewer's hands.

## Open a pull request

Keep each PR focused. Explain what changed, list the checks you ran and flag anything untested. For visible changes, include a small screenshot using fictional data. Leave local libraries, exports, credentials and build products out of the commit.

The [CI workflow](.github/workflows/ci.yml) runs quick checks on Linux. The macOS suite follows on pull requests, public main pushes, version tags and manual runs. Only version tags produce temporary packages for review. Publishing is a separate [maintainer step](docs/release.md).
