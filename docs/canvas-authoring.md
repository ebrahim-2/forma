# Design pages in Codex

Ask Codex to organize a project around the decisions you need to make.

> $forma Show Sera’s reservation conflict in the time ledger. Then compare the three ways to recover on one page. Keep the original review decisions open.

A page holds references to existing artboards. Each artboard displays a screen state identified by a stable `screen/state` key. Reusing a state on several pages keeps the UI, comments and implementation evidence connected. Changing its label or position affects only the page.

## Find and show artboards

From the Forma source directory, run the following against a library that contains Sera.

```sh
F=./skills/forma/scripts/forma
"$F" pages service
"$F" pages service --key book-conflict/ready
"$F" pages service --page direction:book --offset 0 --limit 12
REV=$("$F" pages service | node -pe 'JSON.parse(require("node:fs").readFileSync(0)).revision')
"$F" show service --revision "$REV" --page direction:book --key book-conflict/ready
```

Open the studio on the same library to see the request. A page alone focuses that page. A key alone uses **All screens**. Supplying both requires the state to be on the requested page. Invalid requests and requests for an older revision leave the previous focus untouched. A focus request never records approval. A request starts queued. Use the returned nonce with `review_status` to distinguish delivery from a pending or deferred request. With **More → Follow Codex** off, the viewer chooses when to open the request. See [Selection and draft commands](codex-canvas.md).

The CLI and MCP (`forma_pages` and `forma_show`) share page IDs. Use the IDs returned by the library so that translated or duplicate names remain unambiguous.

| Page kind | How it works |
| --- | --- |
| `all` | A generated page with ID `all` includes every state. It works on older projects without a migration. |
| `authored` | Codex saves named pages, order, labels and optional placements with a design revision. |
| `direction` | A project with several alternatives has one generated page per direction, such as `direction:book`. |
| `review` | A reviewer can organize states in the studio. The library assigns each page a stable `review:` ID. Review organization is separate from design source. |

Without a page ID, `pages` returns page summaries. With a page ID it returns frames with dimensions, direction, flow, state, goal and open comment count. A key filters the matching pages or frames. The canvas and query use the same geometry. Every frame has resolved x and y coordinates, placement (automatic, authored or override) and overlap information. The page includes bounds and the layout version. Offset starts at zero. The default limit is 24 and the maximum is 100. Add `--revision SHA` to inspect an earlier version.

## Author a comparison page

Save this example as `pages.json`. All three frames show the same setback from different directions. Each references a state in the Sera example.

```json
[
  {
    "id": "recovery",
    "name": "When a table is taken",
    "description": "Compare the next action and which guest details survive.",
    "frames": [
      { "key": "room-conflict/ready", "name": "From the floor plan", "x": 0, "y": 0 },
      { "key": "book-conflict/ready", "name": "From the ledger", "x": 470, "y": 0 },
      { "key": "match-conflict/ready", "name": "From guest preferences", "x": 940, "y": 0 }
    ]
  }
]
```

Preview the change first. **Applying the command replaces the complete authored page list** and creates a new design revision. Keep existing pages by carrying their definitions forward from `project.json` or `design.fdl.json`. Use an isolated copy of the project when experimenting. Generated pages and reviewer pages are maintained separately.

```sh
"$F" set-pages service --revision "$REV" --pages @pages.json \
  --message "Compare conflict recovery" --mode preview
```

To publish the change, rerun the command with `--mode apply` and a unique `--request` ID. Reuse that request ID only to retry the same change against the same base. Run `"$F" run service` to continue the review workflow for the new revision. Verify the design before asking for a decision. A page rearrangement alone rarely changes a screen’s rendering, so the preview can report an empty `affected` list.

Use `forma_set-pages` over MCP with a JSON array in the `pages` field. In a complete draft, use the same array as the optional top-level `pages` property of the manifest or the FDL v2 document. FDL recompilation keeps the page definitions and any custom slots together.

- Use lowercase letters, digits and hyphens for authored page IDs, starting with a letter or digit. The ID `all` is reserved.
- Each authored page needs a name and at least one existing state. Use a given state only once per page. An empty page list removes the authored pages.
- Provide both `x` and `y` in canvas pixels, each between −1,000,000 and 1,000,000, or omit both for automatic arrangement.
- When a state changes ID or is removed, update its page references in the same design revision.
- `handoff.json` limits canvas frames to the selected direction. The source directory retains the complete design history’s approved snapshot, including the remaining alternatives.
