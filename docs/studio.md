# Reviewing designs in Forma

## Open a project

Home combines app designs, graphics and motion videos in the [latest build](../README.md#quick-start). Select a project or press **⌘K**, type part of its name and press **Enter**. Filter by type, sort by name or last edit, or select **Starred**. If names match, paste an exact Codex project key such as `app:orbit` or `media:orbit`.

![The three project types on Home](projects-home.png)

App designs open on their canvas. A project still in discovery opens its brief. A graphic opens in the layer editor and a motion video opens with its timeline. A graphic gains a timeline when you choose **Animate design** and keeps the same star. A missing preview never blocks opening a project.

For a new design choose **New project** and select **App design**, **Graphic** or **Motion video**. To bring in a teammate’s editable graphic or video, use **Open a copy**. See [graphics and motion](media.md) for the export and review steps.

## Review an app

The three main tools are **Canvas**, **Compare** and **System**. A single design uses **Preview** in place of Compare. The **…** menu is labeled **More**. It keeps extra information out of your way until you need it.

| When you want to know | Open in More |
| --- | --- |
| Who the design is for and what it should do | Project brief |
| Whether the screen previews passed their checks | Checks |
| Where each button takes the user | Screen connections |
| Which screens have been built and tested in the actual app | Implementation status |
| What Codex researched, changed or still needs from you | Codex activity |

## Reach a tool quickly

From a project, choose the magnifier or press **⌘⇧P** (**Ctrl+Shift+P** on other keyboards). Search for a view, a studio, a review action or an appearance setting. Use the arrow keys and Enter to choose, or Escape to leave. **⌘K** keeps its existing job of searching artboards on Canvas and projects on Home.

On Home, use **Getting started** to bring back the guide. Star your active projects and use **Starred** when the library grows. Home’s appearance control and **More → Appearance** change the workspace. The sun or moon in a prototype toolbar changes that preview independently.

## Start a project

Begin with `$forma` in [Codex](workflow.md). Use **More → Codex activity** to see the current decision, open research and critique entries, and continue a run across conversations.

### Optional desktop intake

On Home, choose **New project → App design**. Give Codex a product name, the audience, a task, target platforms and the kind of change. For redesigns, describe what people already depend on and what should stay intact. Save the brief, then use **Copy for Codex** in a Codex conversation. Use **Saved briefs** to return to any earlier prompt. Saving creates an item in the local inbox. It does not start an agent or send the brief anywhere.

## Check the goal

**More → Project brief** connects the brief to the design. A discovery draft opens here. Read the audience, intended outcome and art direction, then expand a requirement to see its acceptance criteria, sources and related screens. Use **Discuss this requirement** to attach its statement to the first linked state. Expand a decision to see why it was made and any recorded alternative.

The review column flags missing context and lists the latest preview evidence. A complete brief still needs design judgment and user testing. Projects without structured product notes show the underlying brief and identify missing context.

## Review the design canvas

Published screens open on **Canvas**. Select **All screens** and press **⌘0** for an overview. Choose a page, double-click an artboard to interact and press **C** to pin a comment. See the [canvas guide](canvas.md) for page creation, search, placement and playback. [Codex](canvas-authoring.md) can also open a specific page or screen directly.

## Trace a design rule

Open [System](design-system.md) to compare named tokens and measured properties on a screen. Choose **Components** to inspect real usage and published examples. **Patterns** and **Guidelines** connect these to the product’s behavior. **Checks** shows missing documentation and current preview results.

## Try the alternatives

**Compare** runs up to three interactive designs at once. In Wayfare, open **Compare a task** and choose the sold-out state. Follow the recovery flow independently in each design. Use **Reset prototypes** to return to the start. On wide desktop layouts, **Enlarge** switches which design gets the most room.

**Blind comparison** shuffles the visible directions, hides the recommendation and shows lettered options. You can still pin a comment. **Reveal** restores the original order and names before you choose. Both actions restart the prototypes. This is a way to reduce first-impression bias. Prototype content, existing comments and history can still identify a direction.

For agents, matching depends on stable screen and state IDs. If every visible direction has a screen named `<direction-id>-checkout` and a state named `sold-out`, the shared task is `checkout/sold-out`. Start states and tasks missing from any visible direction stay out of the list.

Use **Explore** to open a live state. **Why this state?** shows the task, linked requirements, evidence, decisions and incoming paths. Try a different preview size, theme, language or text scale. The prototype determines how each setting affects its layout and content.

## Trace a journey

**More → Screen connections** groups states by direction and flow. Search by screen or state ID, name, task goal or component. When a direction has already been selected, switch to **All directions** to see the alternatives.

- Drag the background to pan, or scroll. Use the zoom controls or hold Control or Command while scrolling.
- With the board focused, `+` and `-` zoom, `0` fits the width and `1` restores 100%.
- Hover or focus a tile to highlight its connections. Dashed arrows run back through the layout. The fork button lists incoming and outgoing actions even if a filter hides the other state.
- Choose an action to jump to the connected tile. A target outside the current filter opens in the interactive viewer.
- Select a tile to open the live design. Tiles use snapshots from the latest checks when available. At dense zoom levels or without a snapshot, they show task goals. The map only mounts nearby tiles and runs no live prototypes.

## Review a change

**Pin comment** identifies an element in the design. **Comments** reopens the saved state and version. Use **Version history** to compare a shared state against another revision. Check **System** for components and tokens, **More → Implementation status** for implementation records, and the checks control in the footer for preview findings. Choosing a direction and approving handoff are separate decisions.
