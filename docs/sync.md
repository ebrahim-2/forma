# Bring an existing app into Forma

Start with the app folder that owns the UI. Forma reads local files, finds candidate screens and navigation, and compares that inventory with the design. It never builds the app, installs its dependencies, executes its scripts or fetches URLs.

## Inspect a project before redesign

Run from the Forma repository with its dependencies installed. This example uses an isolated library and a supplied test checkout. The same commands work with an existing project by pointing `FORMA_HOME` at its library, substituting its ID and changing `--from`.

```sh
work="$(mktemp -d)"
export FORMA_HOME="$work/library"
forma_cli() { node --import tsx src/cli.ts "$@"; }
forma_cli inventory --from evaluation/web-evidence --platform web --out "$work/before.json"
forma_cli create --from examples/wayfare
rev="$(forma_cli resume wayfare | node -pe 'JSON.parse(require("node:fs").readFileSync(0)).revision')"
forma_cli inventory wayfare --revision "$rev" --from evaluation/web-evidence --platform web
```

The first command works before there is a design project. Read `files`, `flows`, `totals` and `digest`. For this checkout, `stay.html` contains a form, inputs and a recovery section. Its inferred route is `/stay`. In a redesign, write down behaviors that must survive the change in `product.preserve` and attach testable requirements to the new states. For example, the dates and late-arrival selection must survive a sold-out response. Choose which existing routes and controls to keep based on the actual product.

| Platform | Static signals |
| --- | --- |
| `web` | HTML files and controls, Next pages, JSX, route definitions, links, Vue and Svelte files, CSS variables |
| `ios`, `macos` | SwiftUI views, UIKit controllers, navigation destinations, named color constants |
| `android` | Activities, fragments, Compose declarations and routes, XML layouts, color and dimension resources |
| `flutter` | Dart widgets, named routes, GoRouter declarations, navigation calls and color literals |

Shared TS, JS and Dart source can also be scanned under a native target. Use the same platform ID as the design. Detected flows link an originating file to a destination and candidate files. Drawing the complete route graph from arbitrary code is impossible. Dynamic route factories, aliases, indirection, native resources and generated files may need explicit bindings. Inspect any ambiguous or unresolved candidates. Names and file paths are heuristic hints. Declarations and comments may include false positives.

## Connect design states to real files

The supplied `evaluation/sync/wayfare.json` maps a recovery state to a specific source file and a test title. Another example follows.

```json
{
  "version": 1,
  "bindings": [
    {
      "key": "room-conflict/ready",
      "file": "Sources/Reservation.swift",
      "symbol": "Reservation",
      "dependsOn": ["Sources/Availability.swift"],
      "tests": ["testKeepParty", "testBackFromConflict"]
    }
  ]
}
```

Paths are relative to the app folder. The symbol, additional dependencies and tests are optional. A unique `// forma: room-conflict/ready` annotation also establishes a source link. Manual bindings take priority. An ambiguous annotation or a name match yields a suggestion only. A missing declared symbol, source or dependency marks the link missing. Supply the complete binding list when replacing bindings. Otherwise Forma reuses the last applied list for surviving states.

```sh
sync_wayfare() {
  forma_cli sync-app wayfare --revision "$rev" --platform web --build checkout-1 \
    --from evaluation/web-evidence --mapping evaluation/sync/wayfare.json "$@"
}
sync_wayfare
sync_wayfare --mode apply
forma_cli app-baseline wayfare --platform web --out "$work/original.json"
forma_cli app-baseline wayfare --platform web --mode latest
forma_cli coverage wayfare --platform web --key map-checkout/sold-out
```

The default preview lists proposed evidence without changing the design library. Apply writes the snapshot and evidence together under the current design revision. It cannot grant a design approval. The first applied inventory is preserved for each project and platform, even after a restore or a later sync. `sinceBaseline` compares with that original, and `sinceLast` compares with the previous applied inventory. Both report file changes, affected and retired states, and route and token differences. A project backup includes these records and imported PNGs. Keep the original source in the app's version control. Forma stores metadata, hashes and evidence rather than a copy of the app.

A change to a mapped file, its inferred imports or declared dependencies invalidates previous checks. Changes to shared token files conservatively affect all mapped states. Removing a binding or source marks it missing. Restoring a file still requires a new test. Build changes invalidate previous check results. Explicit exclusions are preserved. Source links alone cannot establish passing behavior, visual parity or a production release.

## Import results from the app's own test runner

Run the trusted app test job separately. Capture its build ID, current design revision, environment, and the inventory digest **before testing**. Write these into a result envelope alongside the runner output. The following example is a template. Replace all illustrative values using the real job.

```json
{
  "version": 1,
  "source": "app",
  "revision": "DESIGN_REVISION",
  "sourceDigest": "INVENTORY_DIGEST",
  "platform": "web",
  "build": "checkout-1",
  "environment": "Chromium on Linux · UTC",
  "report": { "format": "playwright", "file": "playwright.json" },
  "screenshots": [
    {
      "key": "map-checkout/sold-out",
      "file": "sold-out.png",
      "width": 390,
      "height": 780,
      "locale": "en",
      "theme": "light",
      "fontScale": 1,
      "scale": 1
    }
  ]
}
```

Report and image paths resolve beneath the envelope's directory. Use Playwright's JSON reporter or `{"format":"junit","file":"report.xml"}` for a conventional JUnit testsuite. The JUnit parser accepts a restricted subset with named testcases, failure, error and skipped elements. DTDs, custom entities and namespaces are unsupported. Playwright matches unique spec titles. A flaky retry, skipped or incomplete run cannot create passing evidence. Duplicate titles are rejected. A failing bound test fails that state. All tests bound to a checked state must pass for it to pass. A report that never exercises a state makes no new claim about it.

A trusted native runner may replace `report` with a normalized list such as `"tests":[{"name":"testKeepParty","status":"passed","artifact":"reports/case-42"}]`. Each relative artifact reference is retained as metadata. The runner owns the logs. Test reports and screenshots can also be supplied separately. Keep a new build ID for every tested build. The CLI validates `sourceDigest` when present. The CI helper requires it. Imported data remains an assertion by the named runner, with no cryptographic attestation. Restrict write access to trusted jobs. Never pass design checks off as app results.

Generate the corresponding Forma preview and then import the real envelope.

```sh
forma_cli check wayfare --revision "$rev" --targets '[{"key":"map-checkout/sold-out","width":390,"height":780,"locale":"en","theme":"light","fontScale":1}]'
sync_wayfare --results "$work/results.json" --mode apply
```

For visual comparison, Forma needs a passing preview for the exact revision, state, logical viewport, locale, theme and text scale in its current QA report. It compares decoded RGBA pixels, averaging native captures at integer density `scale` 2–4 to logical pixels. A difference reports the changed pixel count and fails the visual check. Missing matching previews leave visual status stale. Native rendering differences often require review. Each sync accepts one capture per state. Original PNGs remain accessible by their evidence hash, independently of behavior.

## Keep Codex and CI synchronized

Once a project exists, let Codex run this command in the trusted Forma checkout. Keep `FORMA_HOME` set to the intended local library. Replace the paths and IDs for each app.

```sh
node evaluation/sync/monitor.mjs once wayfare web evaluation/web-evidence evaluation/sync/wayfare.json
node evaluation/sync/monitor.mjs watch wayfare web evaluation/web-evidence evaluation/sync/wayfare.json
```

`once` applies a source scan. `watch` polls every 15 seconds, using the latest design revision and previous build label. It updates changed mappings and dependencies, logs affected states, and stops with Ctrl+C. It does not run app code. A useful Codex instruction is “Read the latest inventory and feedback, inspect changed states and preserve the existing journey. Request new app evidence for stale checks. Never infer a passing test from the design.”

In CI, serialize jobs for one library, project and platform. Use a protected persistent library or a recovered backup in a disposable workspace. For each change, fetch `resume` and `inventory`, run the existing app job against that checkout, then pass its pinned envelope to the monitor.

```sh
node evaluation/sync/monitor.mjs ci wayfare web evaluation/web-evidence evaluation/sync/wayfare.json checkout-1 "$work/results.json"
```

The helper invokes only the local Forma CLI. It exits nonzero on stale input, missing explicit links, an empty matched test set, unverified explicit test bindings or supplied visual drift. Failing results still reach coverage. A green run covers configured tests and supplied screenshots only. Use `coverage` to inspect remaining states. For an offline demonstration, `node --import tsx --test tests/sync.test.ts` runs a disposable Chromium checkout, changes it, observes stale evidence, records a failed interaction and verifies the fix.

## Boundaries

Use a focused UI source folder. Hidden folders, common dependencies, test directories, generated outputs and linked files are skipped. A scan is limited to 50,000 entries, 6,000 files, 2 MiB per file and 48 MiB of source. Large or minified lines may contribute only their hash. External references must be safe relative paths. The result envelope and mapping are limited to 4 MiB each, runner reports to 16 MiB and non-interlaced PNGs to 16 MiB and 12 million pixels each. Image batches are capped at 48 MiB and 48 million pixels. Avoid storing customer data, credentials or sensitive screenshots.

Use `--offset` and `--limit` for pages of files, mappings, navigation and actions. `--out` writes a new full JSON file outside the source directory and protected library folders. MCP exposes `forma_inventory`, `forma_sync-app` and `forma_app-baseline` inside its configured workspace. No repository hooks, device sessions or background services are installed.
