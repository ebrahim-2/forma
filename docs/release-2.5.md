# Forma 2.5.0 for Mac

[Download Forma for Apple silicon](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/Forma-2.5.0-macOS-arm64-notarized.zip) · [Try the interactive examples](https://ebrahim-2.github.io/forma/#projects) · [Verify the download](https://github.com/ebrahim-2/forma/blob/v2.5.0/docs/release.md#verify-a-mac-download)

Forma is a local-first design studio built for Codex. Version 2.5 brings graphics and motion videos into the same library as your app designs.

## What’s new

- **One Home.** Search, filter and star your projects. Each opens in its own editor. Codex finds the same projects with `projects` in the CLI or `forma_projects` over MCP.
- **Graphics.** Start with a template or a blank canvas. Combine text, shapes and local images, then export a PNG or SVG.
- **Motion video.** Animate layers with keyframes or turn two to six checked app screens into a reel. Scrub the timeline and export a silent MP4 or WebM, depending on the available encoder.
- **Offline collaboration.** Send an editable graphic or video as a `.forma.json` copy. Review returned changes and notes by layer and time before applying them. Nothing syncs automatically.

To try it, choose **New project → Motion video → Phase Shift → Create video**. Pause on a frame, select a layer and choose **Codex** to prepare an edit request.

## Install or update

You need an **Apple silicon Mac, macOS 13 or later** and space for a **1200 × 680** window. Quit Forma, unzip `Forma-2.5.0-macOS-arm64-notarized.zip` and drag **Forma.app** into Applications. Replace your previous app if prompted. Projects live separately in your local library.

The app is signed with Developer ID and includes a stapled Apple notarization ticket. You can review app projects and create, edit and export graphics and videos offline without Node.js or an account.

## Design with Codex

AI authoring requires **Codex**. Extract [Forma-2.5.0-source.zip](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/Forma-2.5.0-source.zip) to a permanent folder. Install Git, Node.js 24.13 or later and npm. Run **Connect Forma.command** from that folder. Setup uses Chrome or installs Playwright Chromium. Start a fresh Codex chat and try `$forma Find my latest video and describe its layers.` Direct app-design requests from Forma also require a signed-in Codex CLI.

If you are switching source folders, run **Disconnect Forma.command** in the previous folder first. [Setup and troubleshooting](https://github.com/ebrahim-2/forma/blob/v2.5.0/README.md#connect-codex) · [Graphics and motion guide](https://github.com/ebrahim-2/forma/blob/v2.5.0/docs/media.md)

## Release files

[SHA256SUMS](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/SHA256SUMS) covers both ZIPs and [release.json](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/release.json). [Forma-tour.html](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/Forma-tour.html) is a separate offline demo you can open in a browser.
