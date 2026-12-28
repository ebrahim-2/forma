# Forma 2.4

[Explore the demo](https://ebrahim-2.github.io/forma/) · [Mac and source requirements](../README.md#get-forma-for-mac) · [Contributing](../CONTRIBUTING.md)

## A first project you can play

Open **Meridian** and choose **Compare**. Try choosing Tenaya Lake by landscape, distance or departure time. Move a sold-out Saturday to Sunday and check the walk, party size and time on the pass. In **Relay**, change the time zone and handle a fictional launch delay. The reminder is a simulation. Nothing is scheduled on your computer.

New libraries include seven examples. Existing libraries keep their own work. To add missing examples to the library used by the CLI, run these commands from the source folder. The first command skips existing project IDs. Only run the two check commands for newly added examples.

```sh
./skills/forma/scripts/forma seed
./skills/forma/scripts/forma check meridian
./skills/forma/scripts/forma check relay
```

## What changed in the workspace

| When | What you will see |
| --- | --- |
| You open an empty library | A hands-on guide with a sample and a route to your first brief. Dismiss it and reopen it from **Getting started**. |
| You return to a project | Your own projects come first. Star a project or choose **Starred** to narrow the list. Sort and favorites stay local. |
| You need a tool | Open **Quick actions** with the magnifier or ⌘⇧P. Search by name, move with ↑ and ↓ and press Enter. **⌘K** still finds pages and artboards. |
| You change your workspace theme | Home and **More → Appearance** offer System, Light and Dark. The live design keeps its own theme, zoom and input. The macOS title bar follows the OS. |
| A read, save or export takes time | The active task has a visible status. Placeholders respect reduced motion. A slow project can finish loading across refresh intervals. |
| Access is denied | Read errors include a retry. A failed brief retains its fields. A blocked clipboard keeps the exact text available for manual copying. |
| A draft is awaiting a decision | Open **Codex** to see recent changes. A failed history lookup has a retry of its own. |

## A closer look at design systems

**Typography** shows selectable project text, identifies missing faces and offers trials from [Google Fonts](google-fonts.md). **Icons & controls** shows live SVG paths when the underlying vector can be extracted safely. Complex unsupported effects can be unavailable. **Icon studio** includes Hugeicons Free, Lucide, Tabler and custom artwork.

[Design lab](design-lab.md) brings together comparison, interruption testing and design-system updates. Create a [type specimen](type-studio.md), [illustration](illustrations.md), [motion study](motion.md) or [brand kit](assets.md) and share a verified export with Codex.

## Why the controls moved

We reviewed the route from opening a project to requesting a change, including empty libraries, slow reads, denied access and keyboard-only navigation. [Figma’s Actions menu](https://help.figma.com/hc/en-us/articles/23570416033943-Use-the-actions-menu-in-Figma-Design), [its private favorites](https://help.figma.com/hc/en-us/articles/360038511513-Star-your-favorite-files-and-folders) and [Sketch’s Command Bar](https://www.sketch.com/blog/command-bar-athens/) suggested two useful shortcuts. Frequent projects belong within easy reach. Infrequent tools should be searchable from the current design. Forma keeps the primary navigation focused on Canvas, Compare or Preview, and System.

This was a product review backed by automated checks. We still need feedback from first-time users on how quickly they can connect Codex, recover a draft and explain what will be sent. [Share an experience](https://github.com/ebrahim-2/forma/issues/new/choose) with fictional content.

## Distribution

Use [Forma 2.4.0 for Apple silicon](https://github.com/ebrahim-2/forma/releases/download/v2.4.0/Forma-2.4.0-macOS-arm64-notarized.zip) on macOS 13 or later. The app is signed with Developer ID and includes a stapled Apple notarization ticket. We tested the extracted app on the build Mac using a temporary home folder. We have yet to test a separate clean Mac. The [release guide](release.md) explains how to verify the download.
