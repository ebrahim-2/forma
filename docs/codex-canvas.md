# From a selection to a checked draft

## Set up once

Open **Forma.app** for local review. To let Codex or the local authoring tools prepare changes, clone the repository or extract the matching source ZIP to a permanent folder first. Double-click **Connect Forma.command** in that trusted folder. It checks Node.js 24.13 or newer, Git, SQLite, the compiler and a browser. It uses npm to install missing project dependencies and can download Chromium if Chrome is absent. The installer creates a link at `~/.codex/skills/forma`. For an existing conversation, open a fresh Codex chat if the skill is missing.

**Disconnect Forma.command** removes only the link to this checkout. It leaves your designs, installed dependencies and Codex sign-in alone. Disconnect the prior copy before switching source folders. Restart the desktop app after switching versions. Avoid changing the source folder during an active request.

The optional direct workflow requires a signed-in Codex CLI supporting the flags in [the runner](../src/codex-run.ts). **Codex** in the toolbar shows the project, sign-in status and installed version. It uses the CLI's current account. Check that account in Codex before sending if you have several. The studio does not store your login credentials. Model usage can count toward your plan.

## Try the first revision

1. From Home, open a project, then select **Codex → Start with the latest Sera example** to fork a working copy. An existing project called Sera keeps your current material, including any earlier version.
2. In **Canvas**, double-click the floor plan. Choose **Ask about an element** and select the bottom button. Ask “Change just the button label to Review booking.” Enter “Keep the table, arrival time and action” under **Keep unchanged**.
3. Expand the state count under **Apply to**. An element request defaults to its current instance. Multi-select artboards with Shift or ⌘. Broader scopes include selected frames, a flow or declared component uses. Confirm the keys and platforms, especially when another direction uses different markup.
4. Choose one of the routes below. When the draft arrives, play both versions, choose affected states and use **Locate change**. Switch language, theme and text size together. A display switch is an inspection aid. The checks panel identifies the tested settings.
5. **Discard draft** keeps the existing version. **Keep change** writes the reviewed design as a new revision and runs the full default checks. Inspect **More → Checks** for failures. **Undo change** restores the previous source as another revision. **Codex → Undo last change** also works if that kept revision is still current. Page positioning has separate undo and redo.

![Side-by-side review of an isolated Sera edit](codex-draft.png)

| Route | When to use it |
| --- | --- |
| **Edit label locally** | Preview a plain text replacement on a stable element. No model request. |
| **Review request → Send to Codex** | Ask for a label or supported style change. Inspect the outbound image and full prompt first. The local worker checks the content again before invoking a separate ephemeral CLI turn. Changing content requires a fresh review. |
| **Use existing chat → Copy request** | Send the selection reference to an existing Codex conversation. Share a frame for structural changes. This route can use typed edits or relevant source files, including shared components within scope. |
| **New project → App design** | Start a new product, redesign from a baseline or improve an existing task. Save assumptions, references and constraints. Give the brief to Codex for research, task mapping, interactive concepts and later approval. |

![The direct request includes a masked image and expandable prompt](request-preview.png)

## What is shared

A selection references a saved state, revision, layout version, page, viewer and requested changes. The image comes from a fresh rendering of that state. Forma masks form fields, editable text regions and elements marked `data-private`. It omits field values from element labels. A request can still expose visible names, images, product decisions, instructions, design tokens and other content. Prefer fictional data. Remove sensitive information from the source and brief before sharing. You can omit the image. The direct runner receives the displayed prompt and optional image, uses a read-only sandbox and accepts a limited JSON response. A general Codex chat has its own permissions.

Selections expire after one hour. Changes to source or page organization invalidate pending selections. **Cancel request** closes the handle and stops pending work when possible. Closing a panel can leave an active request running. Cancellation cannot retract data already transmitted. Local request records, draft HTML and cached images can remain on disk. Approved revisions are backed up with the project. Pending work is local to this library. See [storage and recovery](storage.md).

Give important controls unique, stable `data-id` values. Duplicate or missing matches require a different target. Region pins provide spatial context. For a region without a stable element, check the affected controls carefully. Local labels require one text node. Keep dynamic content, nested markup, complex interaction, translation and layout in source. Specify each intended locale and theme. A change made to English light mode does not automatically change Arabic or dark mode. Text under **Keep unchanged** guides the agent and reviewer. Verify those expectations with interaction tests.

## Selection and draft commands

From a checkout use the following sequence. Replace sample variables and values with the shared handle, exact keys, target and proposal returned by the previous call.

```sh
F=./skills/forma/scripts/forma
"$F" inspect_selection "$PROJECT" --selection "$SELECTION"
"$F" preview_change "$PROJECT" --selection "$SELECTION" \
  --message 'Clarify the primary action' \
  --changes '[{"key":"home/ready","change":{"element":"create","locale":"en","theme":"light","text":"Write a note","style":{"paddingInline":12}}}]'
"$F" show_proposal "$PROJECT" --proposal "$PROPOSAL"
"$F" review_status "$PROJECT" --nonce "$NONCE"
"$F" review_status "$PROJECT" --proposal "$PROPOSAL"
```

The corresponding MCP names start with `forma_`. The inspection operation returns the optional image inline over MCP and a local path over the CLI. For frame scope, use `--edits @edits.json` for state, link, unlink or token changes, or `--files @files.json` with a JSON map of in-scope paths to source text. Shared dependencies can affect more states. Review the impact before requesting wider scope. Keep other source changes separate.

A request to show a canvas location or proposal enters a queue for up to 90 seconds. **More → Follow Codex** is opt-in. A running prototype or local input can defer a jump. Choose **Open proposal** or open a pending draft from **Codex**. Queued and deferred requests are pending. Visible means the requested target was shown, with both previews loaded for a draft. Rejected and expired requests require a fresh invitation. The active agent can use `watch` for changes and `review_status` for details. Saving a comment never starts a turn.

The human review surface owns the decision. `apply_proposal` can finish or replay an accepted draft using its recorded checksum and base. It cannot grant approval. A direction choice and an implementation handoff remain separate decisions. For a client use [the screenshot-only export](storage.md) and inspect the pixels before sharing. Reserve the full developer handoff for trusted engineers.
