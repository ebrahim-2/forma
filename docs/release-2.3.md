# Forma 2.3 for Apple silicon

## Home and simpler navigation

Open Forma to see your projects. The latest design changes appear first. Press **⌘K**, type a name and press **Enter** to open the first match. Use **Home** in the upper left to come back. Unchanged examples have a separate section.

Choose **Canvas** to see your screens, **Compare** to try alternatives and **System** to inspect styles and components. With a single design, **Preview** takes the place of Compare. The [workspace guide](studio.md) explains the optional tools under **…** and how to start a project from a brief.

Home uses saved previews from the current design version. A missing preview leaves the project available. Opening a project from a Codex request still takes you directly to the requested screen. The underlying project format is unchanged.

## Verification

- [Home tests](../tests/home-ui.test.ts) cover an empty library, search in Arabic, sorting, keyboard selection, returning Home and receiving a Codex request. The gallery loads without running prototypes. The Home and canvas cases passed in Chromium and WebKit.
- The [native Tauri run](results/desktop-2.3.json) used a separate library with six projects. It opened Wayfare, checked the canvas and design system, reviewed a Codex request, compared a local draft, kept the change and undid it. This run did not send a new request to a model.
- The [300-state Chromium run](results/ui-scale-2.3.json) mounted at most ten artboards. Across 30 warm canvas trials, the 95th percentile was 31.9 ms in Chromium and 50 ms in the native run. These are local measurements.

This build uses a local ad hoc signature. Public distribution still requires Developer ID signing and notarization. See [release steps](release.md) and [previous release checks](release-2.2.md).
