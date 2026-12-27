# Project history and app evidence

Forma keeps each project's runnable design in a separate bare Git repository. SQLite stores the catalog, feedback, approval history and app evidence. Desktop, CLI, MCP and browser review share `~/Library/Application Support/dev.forma.studio/Library` on macOS. Other systems default to `.forma` under the source tree. The inbox holds unsent project briefs separately from revision history. Beginning the same ticket again returns its first project ID, including simultaneous retries with different names. Include the inbox when backing up the entire library. Derived HTML in `previews` can be rebuilt with `desktop-sync`. Set `FORMA_HOME` to use a different private directory.

## Work with a specific revision

Keep each command's full revision ID. Use a distinct request ID for each new design change. If you lose a command's response, repeat the same arguments with the same request ID. Forma returns the original result even when the design has advanced. A different change must use a new request ID and the latest base revision.

```sh
npm run forma -- create --from examples/wayfare --request init-wayfare
npm run forma -- resume wayfare
npm run forma -- checkout wayfare --revision "$REV" --out ./draft
# Edit the draft in a coding session.
npm run forma -- propose wayfare --revision "$REV" --from ./draft --message 'Keep dates while choosing another room' --request dates-1
npm run forma -- history wayfare
npm run forma -- restore wayfare --revision "$LATEST" --to "$EARLIER" --request restore-1
```

Restore creates a new Git commit. Original source, comments, replies and checks remain addressable. A stale write cannot overwrite another session's draft. A comment can refer to an older revision and remains anchored to that version, including its state, element ID, location and viewport when supplied. Use the original version to inspect a removed or ambiguous element. The studio flags changed states for another look.

To review, choose a direction on the local site. The selection guides subsequent revisions while its ID exists. Use `propose --reopen` when changing design identity or navigation. It retains the approval history and requires a new direction choice before handoff, even for the same direction ID. Ask for handoff approval on the exact revision before export. A later direction choice cancels the active handoff approval. The agent's command interfaces do not grant approvals.

## Import observed app results

Use `npm run forma -- record PROJECT --revision "$REV" --rows @observations.json`. A batch is atomic. Results refer to one known screen/state in the specified app. The following example shows the format only. Replace the sample values with observed results from the actual build.

```json
[
  {"key":"rooms/empty","platform":"web","kind":"link","status":"linked","build":"418","artifact":"src/rooms.tsx"},
  {"key":"rooms/empty","platform":"web","kind":"behavior","status":"passed","build":"418","artifact":"case-412","environment":"Chromium, desktop, English","at":"2026-12-01T10:00:00Z"},
  {"key":"rooms/empty","platform":"android","kind":"visual","status":"failed","build":"419","artifact":"screen-81","image":"artifacts/rooms-android.png","environment":"Android 16, Arabic, large text"},
  {"key":"rooms/empty","platform":"ios","kind":"behavior","status":"missing","build":"423","artifact":"audit-15","note":"No way back to results"}
]
```

- Use platform names exactly as listed in the project. The timestamp defaults to import time. Supply the original ISO timestamp when importing prior checks.
- A result identifies a build or commit and a stable artifact ID, file reference or public HTTPS URL without credentials or query parameters. Forma never follows artifact URLs. Keep secrets and customer data out of all inputs.
- An optional PNG image up to 16 MiB is stored once per project by content hash. Its `sha256:` reference becomes the artifact. Keep any other locator you need in the note. Use a sanitized local file with the CLI.
- `link` records source location. `behavior` records task outcomes. `visual` records appearance. `release` records independent release evidence. A passing behavior or visual check requires an environment. A link alone cannot pass.
- Absence of a check is unknown. Use `missing` for a confirmed gap, `failed` for a failed check and `excluded` with a reason for a case outside the required coverage. Use `stale` to flag a relevant app or environment change that requires a new check.
- Each state and platform has its own history. The latest timestamp wins per kind. A newer tested build marks earlier behavior, visual and release checks for that state and platform stale. A current failure takes precedence over a pass. Select **More → Implementation status** to inspect the overall decision and its separate inputs.
- Behavior is always required. Projects may require visual and release evidence by platform. For example, add `"verification": {"web": ["behavior", "visual"], "ios": ["behavior", "visual", "release"]}` to the manifest. A stale or absent required check cannot verify a row. A current failure or confirmed gap blocks verification even on an optional dimension. A passing row describes the configured checks only. Read the release column separately before making deployment claims.
- The CLI and MCP preflight compute signatures for each state's source dependencies. A relevant design change makes prior evidence stale. The store falls back to broad invalidation on arbitrary source edits when it lacks this dependency information. A passing simulation never generates implementation evidence.

## Share a client review

Choose **More → Checks → Client review**. Select up to 24 passed captures, in order, and preview the exact images. Save the HTML locally and use **Show in Finder** on macOS. The native app saves under `Review exports` inside the library. The browser downloads a file instead. This export is available for design feedback before engineering handoff. It includes only numbered screenshot pixels and offline styling. It excludes scripts, project identifiers, source files, other captures, comments and the brief. Review every image for visible personal or private information. Once copied, the file cannot be revoked. No one is contacted automatically.

## Developer handoff and recovery

```sh
npm run forma -- handoff wayfare --revision "$REV" --out ./wayfare-handoff
npm run forma -- backup wayfare --out ./wayfare-backup
FORMA_HOME=./recovery npm run forma -- recover --from ./wayfare-backup
FORMA_HOME=./recovery npm run forma -- resume wayfare
```

Choose a new directory outside the project records. Use developer handoff only with trusted engineering recipients. Handoff includes the approved direction, selected component guides and bindings, state goals, actions, acceptance steps, available reference images, app links and evidence in `handoff.json`. The `source` folder preserves the exact design, including shared code and alternate directions. Only the selected direction is approved for implementation. If no render was saved, the handoff notes that references are missing.

A backup contains a consistent SQLite snapshot, a Git bundle pinned to that snapshot, saved reports and images for the recorded revisions, and SHA-256 checksums. Temporary rendering caches stay behind. Recovery verifies file checksums, SQLite integrity, Git objects, every source revision and uploaded asset digests. It refuses to replace an existing project. Treat backups as private, trusted local files. The checksums detect damage and do not authenticate a sender.

Project writes use SQLite transactions. The database names the visible Git commit. If a write stops between Git and SQLite, the last committed database revision remains readable. The next change starts from that revision. Avoid editing the internal database, repositories and report folders by hand.
