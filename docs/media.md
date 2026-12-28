# Graphics and motion

This workspace ships in the main branch after 2.4.0. Use the [local setup](../README.md#quick-start) or build the desktop app. On a Mac the installed build includes its own fonts, renderer and video encoder. Creating, saving, opening a copy and exporting need no network connection or account. Using Codex itself requires its own setup.

## Make something

Choose **Home → New project → Graphic** or **Motion video**. Enter a name, choose the canvas size and pick a starting point. Try Phase Shift for a six-second animation, Afterglow for a poster or Open studio for a square post. Choose **Create graphic** or **Create video** to save a new local project. In the editor choose **Codex** to prepare a request for the connected Forma skill.

Select an existing design on Home to open its latest version. Videos open with their timeline. Move across a motion thumbnail to preview frames when reduced motion is off.

![Editing animated vector layers in Forma](media-workspace.png)

- **Canvas settings** changes the background, size or aspect ratio. Format presets fit the artwork without stretching it. Enter custom dimensions to change the frame around the existing artwork.
- Add text, rectangles, ellipses or local PNG, JPEG and WebP files. Drag a layer to position it, then use the inspector for precise values. Use the eye to hide a layer and the arrows to change the stacking order.
- From a product project, open **More → Graphics & motion**. In a composition, choose **Add app screen** to embed a checked screenshot. Screen images are snapshots. Later changes to that app do not silently change your movie.
- **Export** saves the current frame as PNG or SVG. The Mac app saves to a new folder in the local library and can reveal it in Finder. The browser uses its download settings.

## Make a screen reel

Inside an app project, open **More → Graphics & motion → Make a screen reel**. Select two to six checked screens in order. Review each caption, use line breaks for a long headline and pick a palette. Each screen gets three seconds. **Create reel** creates editable text, embedded still images, progress marks and animation keys. Change any of them, then use **Export → Export movie**.

## Animate a graphic

1. In canvas settings select **Animate design**. Set the length and frame rate. Changing an existing duration retimes keyframes and notes together.
2. Select a layer. Scrub to the start and choose **Add keyframe**. Move forward and change the position, rotation, scale or opacity. Forma adds a keyframe at that time. Change easing to control how the layer arrives.
3. Set the layer's start and end to make timed appearances. Use different ranges to stage a sequence. When you trim a clip its keys move proportionally inside the new range.
4. Preview with Play. Use the diamonds to jump to keys and the frame arrows for precision. Select **Export → Export movie**. The result is silent MP4 where supported or WebM with a compatible encoder. Keep Forma visible if it asks to record in real time. The real-time fallback can drop frames on a busy device.

This is a motion graphics editor. Its inputs are text, raster stills and vector geometry. It does not cut camera footage or mix audio. The separate [Rive tools](motion.md) produce interactive motion for app interfaces.

## Edit with Codex

Select a layer or the canvas and move to the relevant time. **Codex** prepares a prompt with IDs and the saved version. Review it before copying. Pasting that prompt into Codex shares the request with Codex. It can then read the design from your library. See [CLI and MCP examples](media-commands.md).

If a new version arrives while you work, you can reload it or keep your draft as a copy. A stale save cannot replace the newer version. Wait for **Saved locally** before closing the window. Undo and redo operate on the open editing session. **Local history** restores an older version by appending a new one.

## Invite a collaborator

You decide when to exchange files. There is no background sync, presence tracking or hosted room.

1. Choose **Share** to add a note at the current time on the selected layer. Reviewers enter their own display names. Forma does not verify identities.
2. Use **Export a copy**. The editable `.forma.json` contains the current design, including hidden layers, embedded images and all notes. Earlier versions stay in your library. Review the file and use a channel you trust. For a flattened proof send a PNG or movie instead.
3. Your teammate uses **Home → New project → Open a copy → Save to library**. A duplicate can be opened as a local branch. Try that to review a change on one computer. Each person works independently.
4. Your teammate exports a new copy. In your original choose **Share → Review a copy**. Review the changes, choose how to resolve any collisions, then apply. Forma checks the shared base against your saved version. If that base cannot be verified you choose each difference explicitly.

Product projects still use their own canvas, pinned comments and client review. Editable file merging covers graphics and motion designs.

## Local storage and limits

The CLI, browser server and Mac app point to the same Forma library when configured with the same home. By default the Mac library lives at `~/Library/Application Support/dev.forma.studio/Library`. Media history lives in `media.sqlite` alongside the app projects. The product project backup command does not include this library. Keep an editable export of each important design. To preserve full history, back up the library while Forma and writers are closed. Files on disk use the access controls of your computer.

A composition allows 256 layers, 240 keys per layer, 500 notes and 10 MiB including embedded images. Raster images are limited to 24 megapixels each and 48 megapixels combined. Stills support up to 16 megapixels. Movies require even dimensions up to 4K pixel count, 24, 30 or 60 fps and 0.1 to 120 seconds. Available resolutions depend on the device. The movie size limit is 60 MiB. Use a smaller canvas or shorter duration if an encoder cannot finish.
