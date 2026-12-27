# FDL v2

Forma Design Language describes a product, its reusable UI and the actions that move a person through it. The compiler produces an ordinary Forma project. Use `context`, `why`, `impact`, `check` and `observe` on the result. Reviewers can attach feedback to authored element IDs.

## Try it

[Field notes](../examples/field-notes/design.fdl.json) is a responsive bird journal. The species, count and note stay together across save and edit. [Plate.tsx](../examples/field-notes/Plate.tsx) draws the bird and changes its plumage in response to species selection.

```sh
F=./skills/forma/scripts/forma
"$F" fdl --from examples/field-notes --mode preview
"$F" fdl --from examples/field-notes --request field-start
"$F" check field-notes
"$F" observe field-notes --key journal/write --width 390 --height 844 --element spread
"$F" observe field-notes --key journal/write --steps 3 --element saved-note
```

The first command validates and builds without publishing. Omit `--mode preview` to save a revision. Use `--document @design.fdl.json` for a self-contained document. `--from` reads a directory containing `design.fdl.json` and optional top-level UTF-8 `.tsx`, `.ts` and `.css` files with simple names. `--files @files.json` adds a path-to-source-text map. Only include trusted project code. MCP equivalents are `forma_fdl`, `forma_fdl-edit` and `forma_fdl-schema`. Keep file imports inside the configured MCP workspace.

To promote an existing discovery brief, use the same project ID, preserve its requirements and supply the exact revision from `resume`. The following command replaces the product definition with the complete example. Use your own document for a real brief.

```sh
"$F" fdl field-notes --revision "$BASE" --message "Try illustrated identification" \
  --from examples/field-notes --mode preview
```

The previous revision retains its original files. Promotion removes untouched discovery placeholders. Existing custom files remain available.

## Author the interaction

Start from a manifest with `version: 2`. Keep the usual project, direction, screen and state metadata. Add one `ui` tree per state. The compiler assigns each screen's entry and component inventory, and derives transitions from `on.go`. Use the regular `next` array for any additional paths taken inside custom React components. The full contract is available with `forma fdl-schema`.

This minimal document can be saved and compiled as written.

```json
{
  "version": 2,
  "id": "draft",
  "name": "Draft",
  "brief": "Capture a line and check it before leaving.",
  "platforms": ["web"],
  "values": {"line": ""},
  "breakpoints": {"wide": 720},
  "directions": [{
    "id": "paper", "name": "Paper", "rationale": "Keep the writing surface quiet.",
    "start": "note/write", "width": 390, "height": 780,
    "tokens": {"ink": "#153d36"}, "accent": "#153d36"
  }],
  "components": {
    "sheet": {
      "tag": "main", "layout": "stack",
      "style": {"padding": "24px", "gap": "16px", "color": "$ink"},
      "at": {"wide": {"maxWidth": "680px", "margin": "auto"}}
    },
    "action": {
      "tag": "button", "style": {"padding": "14px"},
      "variants": {"primary": {"style": {"background": "$ink", "color": "white"}}}
    }
  },
  "screens": [{
    "id": "note", "name": "Field note", "flow": "Capture", "direction": "paper",
    "states": [
      {
        "id": "write", "name": "Write", "goal": "Describe the observation.",
        "ui": {"use": "sheet", "children": [
          {"tag": "h1", "text": "What did you see?"},
          {"tag": "input", "id": "line", "bind": "line", "label": "Observation"},
          {"use": "action", "variant": "primary", "id": "review", "text": "Review", "on": {"go": "note/read"}}
        ]}
      },
      {
        "id": "read", "name": "Review", "goal": "Read the captured note.",
        "ui": {"use": "sheet", "children": [
          {"tag": "h1", "text": "Observation"},
          {"tag": "p", "id": "result", "text": "{{line}}"}
        ]}
      }
    ]
  }]
}
```

- **Components.** Use `use` to inherit a named definition. A named `variant` changes presentation. Declarations merge in order from base to variant to instance. Instance children replace the template's children. Use a unique `id` at each feedback target in a state. IDs become `data-id` anchors. Repeated template children should omit fixed IDs.
- **Layout.** Choose `stack`, `row` or `grid`, or express layout directly with CSS. `at` applies named minimum widths in ascending order. `dark`, `hover` and `focus` set dark theme, pointer hover and focus-visible overrides. Styles accept camelCase or kebab-case properties, CSS values with explicit units and unitless numbers. Use `$ink` inside values such as `1px solid $ink`. Direction tokens are literal CSS values. Invalid CSS syntax can still be ignored by the browser, so measure the result.
- **State.** Declare field defaults in `values`. Bind an input, select or textarea to a string, or a checkbox to a Boolean. Use `{{field}}` in text, labels and placeholders. A condition such as `"when": {"field": "confirmed", "is": true}` renders a subtree only on an exact match. Actions support `set`, `toggle` and `go` in that order. A button fires on activation. A form with an action and a submit button validates locally before navigation. A human-readable `on.action` names the transition. Values are held in memory within a single direction and reset on preview reload.
- **Custom React.** Set `react` to a local file such as `Plate.tsx` and pass optional scalar `props`. Its default export receives `{preview, values, change, params, children}`. The wrapper owns layout, styling and the feedback anchor. Use `change({count: "2"})` to update shared values. `preview` supplies standard Forma props, including `go`, locale and theme. The fixed renderer evaluates no expressions from FDL strings. Custom React is executable prototype code.

## Revise with small edits

Use the latest revision as `BASE`. Preview the affected state list before publishing the same command with `--mode apply`.

```sh
"$F" fdl-edit field-notes --revision "$BASE" --message "Use rust for the main action" \
  --edits '[{"op":"variant","name":"action","variant":"solid","set":{"style":{"background":"$rust"}}}]' \
  --mode preview
```

| Edit | Target | Change |
| --- | --- | --- |
| `node` | State `key` and authored node `id` | `set` node fields |
| `component` | `name` | `set` a template shared by its instances |
| `variant` | Component `name` and `variant` | `set` presentation |
| `value` | Initial field `name` | Replace `value` |
| `token` | `direction` and token `name` | Replace `value` |

Style edits merge by property and breakpoint. Other properties, including child arrays and actions, are replaced. Edit inherited children at the component definition. Use a complete `fdl` replacement to restructure the project or remove declarations. Each direction shares a bundle to keep form state across screens, so a component change can require checking every state in its direction.

The original typed `patch` remains available for tokens, intent, state metadata, decisions and explicit links. Change a generated transition on its owning action with `fdl-edit`. Direct changes to `project.json` or `fdl-out/` through a generic proposal can cause divergence. Compact edits stop if generated files have drifted. Reconcile the full `design.fdl.json` and publish it against the current revision.

## Verify the compiler

Run `node_modules/.bin/tsx --test tests/fdl.test.ts`. The tests exercise declaration validation, component edits, safe revision handling, a discovery upgrade, browser resizing, custom SVG updates, native form constraints, keyboard submission and recovery of typed values. These checks validate the rendered web prototype. Native application evidence remains a separate step.
