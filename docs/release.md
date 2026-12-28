# Releasing Forma for macOS

The default path produces **local ad hoc test packages**. Use a clean checkout, Python 3.9+, Git and Apple's command-line tools. Local packaging works offline. It never launches the app, accesses signing credentials or pushes a tag.

## Verify an existing build

Use a fresh directory outside the checkout. From the Forma repository root, run

```sh
npm run release -- local --out ../forma-local
npm run release -- verify --out ../forma-local
(cd ../forma-local && shasum -a 256 -c SHA256SUMS)
```

The default input is `src-tauri/target/release/bundle/macos/Forma.app`. Pass `--app /path/to/Forma.app` when packaging another copy. Without Node, substitute `python3 scripts/release.py` for `npm run release --`.

The tool rejects dirty trees, acceptance probes, version mismatches, invalid signatures, unexpected seed projects, stale example sources and missing previews. It creates a source ZIP from the exact Git commit, an architecture-labeled app ZIP, `release.json` and `SHA256SUMS`. Verification checks the hashes, regenerates the source archive, extracts the app with `ditto` and checks the extracted bundle again. An ad hoc signature supplies no Developer ID distribution assurance.

For a trusted local release, run `python3 scripts/smoke-install.py ../forma-local`. This re-verifies both archives, extracts them into a disposable folder, installs authoring dependencies with npm, checks the linked skill, disconnects it and starts the production executable against an isolated copy of the seven samples. The four-second startup check detects an early exit. Use the native acceptance suite for interaction testing. It still takes a clean Apple silicon Mac to test Gatekeeper and a first-time user installation.

### Protect example data

The package must contain only Meridian, Relay, Wayfare, Roster, Sera, Tidelog (`field-notes`) and Paper Post. Paper Post comes from `examples/motion`. Forma validates the compiled Tidelog source separately from its FDL inputs. Sera carries exactly the working brief and design revisions, three planning contributions, one verification, one independent assessment and the matching review invitation. Human approvals, comments, implementation evidence, unrelated history and extra projects stop packaging.

When intentionally changing a generated fixture, review the new input and output first. Run `node --import tsx scripts/release-fixtures.mjs` with locked dependencies installed. The helper derives checksums directly from the trusted checkout without opening a library. Compare them with `BRIEF`, `FDL_INPUT` and `FDL_OUTPUT` in `scripts/release.py`, and update changed values alongside the reviewed sources. CI checks these pins. The offline release verifier itself needs no Node dependencies.

## Prepare a tag

Align the npm, Tauri and Cargo versions and lockfiles. Use a clean trusted checkout. Run `npm ci`, `npm run check`, `npm test` and `npm run desktop:check`. **Run `npm run desktop:build` last** to replace the instrumented acceptance build. Review source, licenses, notices and dependencies. These commands require an existing version tag at HEAD.

```sh
npm run release -- package --tag v2.5.0 --out ../forma-v2-test
npm run release -- package --tag v2.5.0 --out ../forma-v2-repeat
cmp ../forma-v2-test/SHA256SUMS ../forma-v2-repeat/SHA256SUMS
npm run release -- verify --tag v2.5.0 --out ../forma-v2-test
```

A fixed order, timestamps, modes and compression settings make local ZIP packaging reproducible for identical app bytes and commit on the same toolchain. Fresh builds can differ due to generated QA timestamps, sample histories and compiler output. A manifest cannot establish the origin of an arbitrary executable. Always build distribution candidates from trusted sources. See [Git archive](https://git-scm.com/docs/git-archive).

The [read-only CI workflow](../.github/workflows/ci.yml) runs tests and packages version tags twice. It saves temporary ad hoc artifacts for maintainer review. It has no signing or publishing step. Action versions follow [checkout](https://github.com/actions/checkout/releases/tag/v7.0.1), [setup-node](https://github.com/actions/setup-node/releases/tag/v7.2.0) and [upload-artifact](https://github.com/actions/upload-artifact/releases/tag/v7.0.2).

## Verify a Mac download

Download [Forma 2.5.0 for Apple silicon](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/Forma-2.5.0-macOS-arm64-notarized.zip) and [SHA256SUMS](https://github.com/ebrahim-2/forma/releases/download/v2.5.0/SHA256SUMS) into a new folder. The checksums cover the app ZIP, source ZIP and `release.json`. The [release notes](release-2.5.md) explain which files to install.

On macOS, run these checks from the download folder.

```sh
grep '  Forma-2.5.0-macOS-arm64-notarized.zip$' SHA256SUMS | shasum -a 256 -c -
ditto -x -k Forma-2.5.0-macOS-arm64-notarized.zip .
codesign --verify --deep --strict --all-architectures Forma.app
spctl --assess --type execute -vv Forma.app
xcrun stapler validate Forma.app
```

The last check requires Xcode and a working connection to Apple's ticket service. Expect Gatekeeper to report `Notarized Developer ID`.

Maintainers can run [Verify public Mac download](https://github.com/ebrahim-2/forma/actions/workflows/verify-mac-download.yml) with the version number and SHA-256 from the original signed ZIP. A fresh Mac downloads the public asset without credentials, compares the digest, checks the bundle ID, version and architecture, then runs Apple's signature, ticket and distribution checks. This workflow does not launch the app.

For the historical [2.4.0 release](https://github.com/ebrahim-2/forma/releases/tag/v2.4.0), the signed package has a separate `SHA256SUMS-notarized` and `release-notarized.json`. The unsuffixed files in that release describe the earlier developer preview.

Use a new tag for changes to the app or its source. Keep download names stable and update the README and website together.

For a specifically requested developer preview, the separate `prerelease` command verifies both archives and the remote tag. It labels the upload as a prerelease, excludes it from Latest and includes the signing limits in its notes. The regular `publish` command still requires notarization. The command below uploads files to GitHub. Use it only after a local installation test and review of the tagged sources.

```sh
npm run release -- prerelease --tag v2.5.0 --out ../forma-v2-test \
  --repo OWNER/REPO --confirm-publish OWNER/REPO@v2.5.0
```

## Optional maintainer distribution

**These commands perform external actions.** Use a prepared Mac, a Developer ID Application certificate and an existing named Keychain profile. Keep secrets out of the command line and repository. Review [Apple’s signing guidance](https://developer.apple.com/documentation/xcode/creating-distribution-signed-code-for-the-mac) and [notarization workflow](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow).

```sh
npm run release -- notarize --tag v2.5.0 --out ../forma-v2-signed \
  --identity 'Developer ID Application: Organization (ABCDEFGHIJ)' \
  --profile forma-notary --confirm-notarize v2.5.0
npm run release -- verify --tag v2.5.0 --out ../forma-v2-signed
```

This signs a staging copy with hardened runtime and a timestamp, submits a ZIP to Apple, waits for acceptance, staples the ticket to the app and repackages it. The extracted app must pass signature, ticket and Gatekeeper checks. Check the Apple submission log if rejected. This targets Forma’s single executable. Review nested signing requirements if adding helpers or frameworks. Signing and notarization can change the archive bytes.

Inspect the signed package, test on a clean Mac and confirm the remote tag before publishing. The following requires an authenticated GitHub CLI and **creates a release**. Replace both repository placeholders.

```sh
npm run release -- publish --tag v2.5.0 --out ../forma-v2-signed \
  --repo OWNER/REPO --confirm-publish OWNER/REPO@v2.5.0
```

Publishing rechecks the notarized package and remote commit. It uses [`gh release create --verify-tag`](https://cli.github.com/manual/gh_release_create) to upload only the two ZIPs, manifest and checksum file. It does not replace an existing release. Obtain checksums from a trusted source.
