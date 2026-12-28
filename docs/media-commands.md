# Graphics and motion from Codex

Codex can compose a graphic or silent movie on the same Mac as Forma. Ask Codex to save editable layers and render a proof. You can review the result locally or share a copy with a teammate. No app project, service account or running server is required.

> $forma Start a new movie called Opening credits from the Phase template. Change the first title to Orbit in purple (#4425cc). Show me the frame at two seconds before exporting the video.

Run these examples from the repository after [installing the dependencies](../README.md). The CLI and desktop app share the local library. Set `FORMA_HOME` to a new directory before your first command for a separate test library. PNG, SVG and video exports need a local Chrome or Playwright Chromium installation. Rendering runs offline. Reading, editing and exchanging copies work without a browser.

## Start from a movie

```sh
node --import tsx src/cli.ts projects --type motion
node --import tsx src/cli.ts media-list
node --import tsx src/cli.ts media-create orbit --template phase --title "Opening credits"
node --import tsx src/cli.ts media-read orbit
node --import tsx src/cli.ts media-edit orbit --base 1 --changes '[{"id":"phase","set":{"text":"Orbit","fill":"#4425cc"}}]'
node --import tsx src/cli.ts media-export orbit --version 2 --format png --seconds 2
node --import tsx src/cli.ts media-export orbit --version 2 --format video
```

Inspect the PNG before committing to a full movie render. Every export returns a fresh local `path`, byte count, version and extension. The video encoder selects MP4 or WebM according to local codec support. Nothing is uploaded.

| Template | Starting point |
| --- | --- |
| `phase` | Animated lettering and vector rings, 1920 × 1080, six seconds |
| `movie` | Empty 1920 × 1080 timeline, six seconds |
| `afterglow` | Illustrated 1200 × 1500 poster |
| `print` | Square typographic print |
| `blank` | Empty 1080 × 1080 graphic |

## Supply your own design

Save this as `signal.json`. Layers paint from first to last.

```json
{
  "format": "forma.media/1",
  "id": "signal",
  "title": "Signal",
  "width": 1200,
  "height": 1500,
  "duration": 0,
  "background": "#20225c",
  "layers": [
    { "id": "sun", "kind": "ellipse", "name": "Sun", "x": 185, "y": 140, "width": 830, "height": 830, "fill": "#ff673d" },
    { "id": "word", "kind": "text", "name": "Headline", "text": "Signal", "size": 298, "x": 80, "y": 1040, "width": 1040, "height": 360, "fill": "#f5efe3" }
  ]
}
```

```sh
node --import tsx src/cli.ts media-create signal --document @signal.json
node --import tsx src/cli.ts media-export signal --format svg
node --import tsx src/cli.ts media-history signal
```

Set `duration` to a positive number of seconds for a movie. Add an ordered array of `keyframes` to a layer. For example, a sun beginning at `y: 140` can rise from below and settle into place over 1.5 seconds.

```json
[
  { "time": 0, "y": 960, "opacity": 0 },
  { "time": 1.5, "y": 140, "opacity": 1, "easing": "ease-out" }
]
```

- IDs contain up to 64 lowercase ASCII letters, digits and hyphens. Start with a letter or digit. Each layer and note needs a unique ID within the document.
- The [document schema](../src/media-model.ts) defines fields for `text`, `rect`, `ellipse`, `path` and `image`. Use embedded static PNG, JPEG or WebP data URLs. Keep a saved document within 10 MiB and a render within 60 MiB.
- Movies use even dimensions, 24, 30 or 60 fps, and durations from 0.1 to 120 seconds. Keyframes animate x, y, rotation, opacity and scale. Easing belongs to the destination keyframe. An end time of zero means the end of the composition.

## Edit and recover

`media-read ID` gives a compact overview with layer IDs and keyframe counts. For a complete document, run `media-read ID --detail full`. Use its `doc` field alone for `media-save ID --base N --document @updated.json`. The ID must match the destination. Preserve lineage when editing shared work.

For targeted changes, `media-edit ID --base N --changes @changes.json` takes an array of objects with a layer `id` and a `set` object. Each layer may appear once. Omitted properties survive. Arrays such as `keyframes` are replaced in full. Use `media-save` for layer creation, deletion, reordering or canvas settings.

Both write commands require the current version number. A conflict leaves every version intact. Read the latest document and reconcile edits before retrying. To recover an older version, take the `doc` from `media-read ID --version N --detail full` and save it against the latest base. This appends a new version.

Forma stores each distinct embedded image once per composition in the local `media.sqlite` file. Moving a photo or editing a caption reuses those bytes across saves. Earlier inline snapshots remain readable. Full reads and editable copies still include the original images, so recipients need no access to your library.

## Exchange an editable copy

```sh
node --import tsx src/cli.ts media-export orbit --format share
```

The resulting `.forma.json` contains the selected composition, embedded assets and comments. Review it before sending it through your own channel. Other projects and earlier snapshots stay on disk. On the recipient’s machine, run `node --import tsx src/cli.ts media-import --from orbit-v2.forma.json` using the received file’s actual path. The import keeps its ID and starts a new local history. Return an edited copy with `media-export ID --format share`. When an ID already exists, use the desktop’s sharing controls to compare and merge.

## MCP

The same operations are registered on the existing stdio server. Prefix each command name with `forma_`, keeping its hyphens. For example, call `forma_media-edit` with the following arguments.

```json
{ "id": "orbit", "base": 1, "changes": [{ "id": "phase", "set": { "text": "Orbit" } }] }
```

Use JSON objects and arrays directly in MCP. A `forma_media-import` source must be inside `FORMA_WORKSPACE`, which defaults to the library’s `workspace` directory. Export files go into unique folders under the local library’s `exports` directory.
