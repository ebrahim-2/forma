# The design canvas

Open **Forma.app**, pick **Sera** in the project menu and select **Canvas**. Projects with published designs open here. A discovery draft opens in **Review → Product** so you can check the brief first.

![Sera on the design canvas](canvas.png)

## Walk through the design

1. **All screens** contains one artboard for every named screen state. The first view shows the first few artboards at a readable size. Press **⌘0** to see the entire page. Select a direction in **Pages** to focus on one alternative.
2. **⌘F** searches the current page by title, flow, direction or stable state key. Enter locates the first result. Select an artboard to read its goal, design decisions, interaction links, components, implementation status and open comments. **Copy for Codex** includes its project, page, state and revision.
3. Double-click an artboard or use **Play** to interact with the prototype in place. **Restart** returns to its initial state. **Stop** restores the artboard. **Explore** opens the larger viewer with display settings. Use **Canvas → Compare** for a simultaneous or blind comparison.
4. Press **C** and click anywhere on a screen to pin feedback. During playback use the comment tool to pick a live element. Open **Comments** to follow the thread. In Codex ask `$forma Read my pinned feedback, update the affected states, run the checks and show me the revised page.`

## Ask for a change

Pick **Ask Codex** on an artboard or use **Ask about an element** during playback. Inspect the included states, describe what must stay the same and choose the [draft workflow](codex-canvas.md). Hold Shift or ⌘ while selecting to include multiple frames. A camera movement alone shares nothing.

## Organize pages

Use **+** beside **Pages** to name a review page. Filter the screen list and check the artboards to include. A selected artboard starts checked. You can also start empty. Use the pencil to change the name or membership. Use the page menu to duplicate any page or to move or delete a review page. Removing a review page preserves the product screens and comments.

Drag a title above an artboard to change its position, holding **Shift** to snap to eight design pixels. Zoom in to expose titles. Use the current page menu and **Reset layout** to restore the published positions or the automatic arrangement. The viewer remembers the last page and the view on each page locally. Select the active page again to return to its starting view.

Use [Codex authoring](canvas-authoring.md) to publish new screens or pages that belong in the project source. For example, ask the following in Codex.

> $forma Add a page called Booking recovery to Sera. Put the three conflict states side by side, give each a short label, and open the page so I can compare them.

Review pages collect references to existing screen states. Their positions and membership live in the local project library. A second window cannot silently overwrite a newer layout. Changing review organization leaves design revisions, test evidence and approvals intact. Historical revisions are read-only. Codex can query the saved pages and open a specific artboard, but it cannot see a transient cursor or text you are typing in a prototype. A comment alone does not start a Codex run.

## Navigation

| Action | Control |
| --- | --- |
| Pan | Trackpad scroll, drag empty space, middle drag, or hold Space and drag |
| Zoom at the pointer | Pinch or ⌘/Ctrl and scroll |
| Zoom at the center | + or − |
| Find any page or artboard | ⌘K while on the board |
| Undo or redo a page or placement change | ⌘Z or ⌘⇧Z outside playback and text fields |
| Fit the page | ⌘0 or Shift+1 |
| Fit the selection | Shift+2 |
| Actual size | ⌘1 |
| Select, hand, comment, play | V, H, C, P |
| Leave a tool or preview, clear selection | Esc |
| Jump around the page | Toggle the minimap beside the zoom controls, then click or drag |

Checked artboards use the saved rendering for the named state. Only the nearby portion of the board mounts at normal zoom. At lower zoom large boards show named groups with counts and sample previews. Select a group to inspect its states. The navigator keeps only nearby rows mounted. Layout history belongs to this session. A concurrent edit requires reloading the latest organization before continuing. A state with no saved rendering can use a limited static preview until checks produce its image. Only one canvas prototype plays at once.
