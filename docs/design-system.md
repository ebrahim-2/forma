# Inspect a design system

Select **System** in the desktop window. Choose a direction on the left and an artboard above the overview. The banner links to the saved design on the canvas. The sections beneath it combine published tokens with a sample of the selected screen.

![Sera design system overview](system.png)

## How to review a change

1. Choose **Tokens** and search for a value or a purpose. Expand **Compare directions** to see how the same name changes across alternatives. **Export tokens** copies the active direction as JSON or CSS custom properties. JSON preserves all names. CSS replaces dots with hyphens and reports keys or values it cannot represent.
2. Under **Color**, choose a text and background pair. The calculation uses opaque sRGB values and unrounded [WCAG 2.2 contrast thresholds](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). Check the actual text size, weight and background, including any transparency or imagery, before relying on the result.
3. Under **Typography**, compare the first declared family, size, weight and computed line height. Select an example to open the preview at that location. **Spacing & shape** shows observed gap and padding values, corner radii and box shadows. **Icons & controls** lists visible inline SVGs and controls with dimensions. Try the theme and language switches to see how this particular screen renders.
4. Select **Components**. Search a component name, compare its documented variants and inspect its examples. **In context** shows the matching element on the screen when Forma can locate it. **All directions** includes uses across alternatives. Choose **Open in Canvas** to inspect that screen, or **Try prototype** to interact.
5. Check **Patterns** for related screens and authored flows. Read the direction rationale and project decisions in **Guidelines**. **Checks** highlights missing documentation and current preview findings. For evidence from an implemented app use **More → Implementation status**.

## Share and inspect reusable parts

**Libraries** compares another local project's saved version with this direction. Choose **Preview impact** to see the incoming values and which states need rechecking. Clear unwanted changes and recheck the impact. **Keep current** discards the draft. **Adopt version** pins a local copy in a new project revision. Other projects keep their own versions.

**Components** also accepts a self-contained React module for an existing component. Record the export, origin and license. The module becomes visible in a prototype once that prototype imports it. **Assets** shows where files came from and which screen bundles import them. [Library versioning, module limits and Codex commands](system-authoring.md#reuse-a-local-version) cover the complete workflow.

## What Forma knows

- **Published** values come from the selected revision. A component declaration describes intended usage. A variant can point to a particular state and an optional element anchor. A guide can explain anatomy, interaction, accessibility, usage and code. See [authoring and Codex queries](system-authoring.md).
- **Measured** styles are a sample of up to 240 visible elements in one isolated prototype viewport at 100% font scale. Forma closes the measuring preview after reading it. A CSS family declaration does not prove the exact font used for every glyph. A measured style does not automatically become a token.
- **Examples** use a matching checked screenshot when available. Crops approximate element bounds when browser engines render fonts differently. If a matching capture is unavailable, the viewer can show labels, a screen preview or the available measurements. A missing anchor leaves the full screen visible.
- **Existing projects** can be inspected without rewriting their source. Authored rules, component examples and implementation notes require project-specific decisions. Ask Codex to propose those changes and review the diff.

## Work from Codex

> $forma Inspect the system and the screens using the primary action. Compare the buttons in default, busy and disabled states. Document when to use each, the required accessible label, keyboard behavior and which tokens should apply. Show the gaps and propose a library update with real examples. Run checks and open the examples together on a canvas page.

The structure draws on [Carbon’s component guidelines](https://carbondesignsystem.com/components/button/usage/) and [style specifications](https://carbondesignsystem.com/components/button/style/), [Atlassian’s tokens](https://atlassian.design/foundations/tokens/) and the [GOV.UK button guide](https://design-system.service.gov.uk/components/button/).
