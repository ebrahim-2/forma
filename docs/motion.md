# Authoring a Rive interaction

Use **System → Motion studio** for interactions such as a theme switch, a confirmation or a media control. Choose a preset and click its artwork or named controls to try each input. Play, pause, reverse or scrub the combined timeline. The SVG preview rounds to 60 fps. The reduced motion switch snaps between poses, and a system preference for reduced motion takes precedence.

Tune colors, duration and easing or open **Edit JSON** to import a Forma scene, add layers and define controls. Drafts are local to the project, version and direction. **Export Rive** verifies both binaries before publishing a new folder. After export, **Share with Codex** adds the export reference to a project comment.

Codex can also generate motion directly from a preset or an authored scene.

```sh
npm run forma -- motion --preset switch --color '#2451A3' --out ./nightfall
npm run forma -- motion --scene @examples/motion/launch.json --out ./flight
```

Each destination must be new. The same arguments work with the MCP tool `forma_motion` using a scene object and a destination inside the Forma workspace. Available presets are `switch`, `bookmark`, `confirm`, `player`, `steps`, `favorite` and `menu`. Omit both `preset` and `color` when supplying a custom scene.

## Try Paper Post

The [example](../examples/motion) includes the [scene recipe](../examples/motion/launch.json), [animated file](../examples/motion/motion/animation.riv), [reduced file](../examples/motion/motion/reduced.riv) and a working Forma prototype. To add it to the current library, run the following from the Forma directory.

```sh
npm run forma -- create --from examples/motion
npm run forma -- check paper-post
```

Open **Paper Post** and choose **Send sample**. The folded plane crosses the card. **Replay postcard** returns it to the start. Nothing leaves the device. Switch the operating system to reduced motion to see immediate changes.

## What to use

Copy the generated `motion/` folder into a Forma project. Keep the outer `scene.json` as the editable recipe and `manifest.json` as the integration record. Open `preview.html` to review the frame samples and links to the exported files.

| File inside motion/ | Use |
| --- | --- |
| `animation.riv` | Load the artboard and play the **Interact** state machine in the app’s Rive runtime. |
| `reduced.riv` | Same machine and inputs, with immediate changes. Choose this file when the host requests reduced motion. |
| `idle.svg`, `active.svg` | Static fallbacks without a runtime. |
| `Motion.tsx` | Self-contained React and SVG companion for Forma’s sandbox. |

Each input is Boolean and initially false. The primary input defaults to `active`, or `sent` in Paper Post. Set it to true to play **On**, then false to play **Off**. **Idle** holds the initial appearance. The `player` preset adds `playing` and `muted` as separate controls. The `steps` preset supports independent progress for three steps. Refer to `manifest.inputs` for the exact order and associated states. The host owns the state and the accessible control. Keep the label or confirmation meaningful even without the illustration.

```tsx
import Motion from './motion/Motion'

export default function Saved({ saved, toggle }) {
  return (
    <button aria-pressed={saved} onClick={toggle}>
      <Motion active={saved} />
      Save
    </button>
  )
}
```

For multi-input components, pass one value per control in manifest order. For example, `<Motion values={[playing, muted]} />` drives the player. Passing `active` alone sets every control together.

The companion uses SVG and the browser’s Web Animations API. It follows `prefers-reduced-motion` and accepts `reducedMotion={true}` to force static poses. It uses the same layer geometry and keyframes as the Rive export. Interpolation, rasterization and interrupted transitions can differ across players. In particular, the Rive machine restarts a one-shot timeline from its authored first pose on reversal. The companion can reverse in place.

## Draw a custom scene

```json
{
  "name": "Signal",
  "input": "connected",
  "width": 160,
  "height": 80,
  "durationMs": 320,
  "ease": "smooth",
  "layers": [
    { "name": "track", "shape": "rect", "width": 144, "height": 64, "radius": 32, "x": 80, "y": 40, "fill": "#D5E7DF" },
    {
      "name": "dot", "shape": "ellipse", "width": 48, "height": 48, "x": 40, "y": 40, "fill": "#354941",
      "keys": [
        { "at": 0.5, "scaleX": 1.2, "scaleY": 0.84 },
        { "at": 1, "x": 120, "scaleX": 1, "scaleY": 1, "fill": "#13734D" }
      ]
    }
  ]
}
```

- The scene `input` applies to each layer unless a layer supplies its own `input` name. Use up to four distinct controls, including the primary one. Every control must visibly animate at least one layer on its own.
- Set dimensions from 8 to 1024 and duration from 80 to 3000 milliseconds. Easing can be `linear`, `smooth` or `out`.
- Draw 1–64 uniquely named layers, back to front. Place rectangles and ellipses by center. Polygons use 3–128 local `[x,y]` points relative to the layer pivot.
- Use `#RRGGBB` fills. Animate `x`, `y`, `rotation` in degrees, `scaleX`, `scaleY`, `opacity` and `fill`. Each property follows its own keys and holds its final value. Unspecified scales and opacity start at 1.
- Each layer accepts up to 32 ordered keys. Set `at` to a fraction greater than 0 and at most 1. Frames round to 60 Hz. Adjacent keys must land on distinct frames.

## Verification and limits

The default export uses the installed [official Rive Canvas runtime](https://www.npmjs.com/package/@rive-app/canvas-advanced) in offline Playwright Chromium. It toggles each input independently in both binaries, checks state names, compares every combination of endpoints and requires a distinct intermediate frame for the combined motion. With four inputs this checks all 16 combinations. Inspect the five PNGs under `renders/` and the runtime version and changed pixel count in the manifest. Very short or delayed motion can fall between the sampled frames. Adjust timing and rerun. Use `--proof skip` only when you want an unverified export. An unverified manifest records `proof: null`.

Forma writes an independent subset of the [RIVE 7 binary format](https://github.com/rive-app/help-center/blob/master/runtimes/advanced_topics/format.md) using [public runtime type definitions](https://github.com/rive-app/rive-runtime/tree/bf865e6df4cf57789504a84566627314322e210a/include/rive/generated). It supports one artboard, solid vector layers, transform and color keys, and one state machine with up to four independent Boolean layers. Editor projects, publishing, scripts, fonts, imported Rive files, bones, numeric inputs and triggers are outside this writer. The browser check covers the installed runtime. Verify native playback in the target app before shipping.
