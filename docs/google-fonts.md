# Google Fonts in Forma

Open **System → Typography → Google Fonts** to try a family on this screen’s text. The **Google Fonts** shortcut in **Type studio** opens the same picker in Typography. Search by name or filter by script. For Arabic products, compare the actual heading, a sentence with joining and marks, Arabic and Latin numerals, and a mixed-script name. Inspect a long label at the smallest size. Script labels describe the family, while the character warnings check the selected file’s Unicode map. Check shaping and wrapping in the final app too.

- **Use font** saves your choice for this direction and version on this device. Toggle **Project fonts** to compare and **Clear choice** to remove the trial. Prototype files, design tokens and installed system fonts stay intact. The size and weight controls in the picker affect the specimen. The table preserves each original role’s requested weight and size.
- **Export font** writes local files. On desktop, **Show in Finder** opens the export. Open `preview.html` for a portable proof.
- **Share with Codex** saves an export and records its family, ticket and checksum in a project comment. Ask Codex to apply the family to specific roles in a draft. Inspect its text and review the changed screens before accepting a revision.

The local index includes 1,946 families from the [Google Fonts catalogue](https://fonts.google.com/metadata/fonts), including 59 tagged for Arabic. Forma selects fonts with matching TTF files, license documents and supported sizes in the [pinned Google Fonts repository](https://github.com/google/fonts/tree/d50d12f162efc7bde4ce60f64b03949c56c9f317). The index is a snapshot. It excludes 15 catalogue entries with no matching files, missing license text or oversized fonts.

## Loading and storage

Search works offline. Noto Sans Arabic and Noto Kufi Arabic ship with Forma. For other families the first load fetches only the selected font files and license documents from the pinned repository on raw.githubusercontent.com. The host sees those filenames. Forma sends no sample text, project names, screenshots or search queries. No API key is needed. Verified files are cached under `Google Fonts` in the local Forma library. Reopening the same selection works offline. Additional static weights or italic files may need a new download.

A variable font includes the full supported weight range. Static families load requested weights, choosing CSS matches when a weight is unavailable. The preview caps one selection at 24 MiB. A large font file over the project’s 8 MiB source limit can still be previewed or exported for an external application.

## CLI and Codex

```sh
F=./skills/forma/scripts/forma
"$F" google-fonts --script arabic --query Cairo
"$F" google-fonts --category "Sans Serif" --offset 0 --limit 12
"$F" google-font --spec '{"family":"Tajawal","weights":[400,500,700]}' --out ./tajawal-export
"$F" google-font --spec '{"family":"Inter","weights":[400,650],"italic":true}' --out ./inter-export
```

The MCP tools are `forma_google-fonts` and `forma_google-font`. Use a fresh workspace-relative output folder. The recipe accepts a listed family, 1–12 optional weights in the range 1–1000 and an optional italic flag. The default is upright 400 or the nearest available face. Set `italic` to include distinct italic files where available.

Keep the whole `google-font/` folder together. It contains unchanged TTF data, original license files, source links, an editable recipe, a hashed asset manifest and `font.css`. Import that stylesheet and set the family on the chosen text roles in the draft. For a native app, register the TTF files and map the exported weights to its type scale. Check the rendered result on the intended device. Keep the accompanying licenses when distributing the files.

## Updating the index

Maintainers can run `node --import tsx scripts/google-fonts.ts` to refresh the metadata and file pins, or pass local metadata and repository-tree JSON snapshots as the two positional arguments. Review changed and omitted families, license documents and bundled font pins. Rebuild the viewer and rerun `node --import tsx --test tests/google-fonts.test.ts`. Search never triggers a catalogue refresh.
