# Verify a web behavior in a disposable project

From the Forma directory, with dependencies and Playwright Chromium or Chrome installed, run

```sh
node --import tsx scripts/web-evidence.ts
```

Set `FORMA_CHROMIUM` to a local browser executable if needed. This exercise uses a new temporary store regardless of `FORMA_HOME`. It runs no mobile devices and needs no studio session.

## What the check proves

The [test build](../evaluation/web-evidence/stay.html) is an independent, single-page web app for Wayfare’s `map-checkout/sold-out` state. It uses fictional inventory and a simulated sellout. It has no production booking service.

1. The [runner](../scripts/web-evidence.ts) imports the Wayfare design into the temporary store. Linking the web file establishes **linked** coverage only.
2. An ephemeral HTTP server serves that file on loopback. Playwright checks the served bytes against the file, changes both dates and requests late arrival. It checks that the dates and request remain visible during the sellout and after choosing Kastro Suites.
3. After those checks pass, the runner imports the sold-out PNG with a **passed** behavior record through the same `record` operation used by the CLI. It verifies the saved bytes using their SHA-256 digest. The build ID identifies the tested HTML. The screenshot documents the interaction. Visual parity and release remain untested.
4. A new design revision requires showing the total price difference. The web result becomes **stale** for that revision. The original revision keeps its pass and screenshot. iOS and Android stay **unknown** throughout.

A successful run prints the build, browser environment, PNG digest, byte count and status changes. A failed assertion exits with an error. The temporary database and screenshot are removed after the run. This verifies one behavior on a test web build only.

## Native import contract

Run the companion [storage test](../tests/store.test.ts) separately to check how synthetic Android and iOS reports are kept apart from web results.

```sh
node --import tsx --test --test-name-pattern 'synthetic native' tests/store.test.ts
```

Native verification requires evidence from a real app build. The synthetic reports exercise the import format only.
