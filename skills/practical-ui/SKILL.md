---
name: practical-ui
description: Design or critique product interfaces by checking what people can see, decide, do and recover from. Use for new screens, workflow redesigns, form and navigation reviews, or visual consistency across web, desktop, iOS and Android. Applies with or without Forma. Skip unrelated code and noninteractive graphics.
---

# Practical UI

Start with the person, the job and the cost of a mistake. Use the requested tool, medium and scope. Preserve existing product rules, accessibility needs and platform behavior. A critique stays read-only. Use synthetic data and isolated prototypes for risky actions.

## Design the decision

- Identify the most frequent or costly decision. Write down what the person needs to see before acting, what should stand out first, and what should survive an interruption. Ground those expectations in the brief or existing flow. Mark assumptions.
- Design the decisive moment and a plausible setback before expanding. If comparing concepts, hold content, state and device constant. Change how the person chooses, compares or recovers. Check a second, less glamorous task to see whether the idea travels.
- Give the product a recognizable detail with a job. Try a meaningful image crop, an expressive heading, a precise data mark or custom icon. Check what it contributes after repeated use. Preserve space for the task. A tool for experts can be dense. A reading view can be quiet. A choice between peers can be visually equal.
- Reuse the product’s system and reflect intentional changes in the relevant role, component or state. Avoid imposing a signature palette, typeface, grid or corner radius across projects.

## Review real evidence

Use the relevant pass below. Read its short reference for examples, exceptions and source pages. With a brief alone, walk through a proposed interaction, label the assumptions and describe what to verify once it runs.

- [Hierarchy and craft](references/visual.md) for layout, typography, color, artwork, icons, RTL and system consistency. Predict an order, check it at small size, hide color cues, then check the intended rendering at actual size. For local PNG, JPEG or WebP captures, optionally run `python3 scripts/compare.py --out review.html screen-a.png screen-b.png` from this skill's directory. Open the offline sheet and inspect all relevant views. It embeds the input images, so keep private evidence local.
- [Choices and recovery](references/behavior.md) for labels, forms, controls, prevention and feedback. Play a common path and an interruption. Record observed state before and after. A screenshot supports a visual observation only.

If implementation is in scope, fix the highest-impact cause, render again and compare the same task and surrounding states. Preserve useful differences. For a small change, test just the affected decision and its immediate neighbors. For a system change, sample other consumers, themes, scripts and input methods in scope.

Communicate what was observed, what it costs the person, the smallest useful change and how to verify it. Separate tested results from predictions. Never invent a usability score, human preference or task timing. A successful automated check covers only what it exercised.

These checks are an original application of ideas in Adham Dannaway’s *Practical UI* (2022), extended with workflow and localization tests. The skill works without a copy of the book.
