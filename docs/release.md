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
npm run release -- package --tag v2.4.0 --out ../forma-v2-test
npm run release -- package --tag v2.4.0 --out ../forma-v2-repeat
cmp ../forma-v2-test/SHA256SUMS ../forma-v2-repeat/SHA256SUMS
npm run release -- verify --tag v2.4.0 --out ../forma-v2-test
```

A fixed order, timestamps, modes and compression settings make local ZIP packaging reproducible for identical app bytes and commit on the same toolchain. Fresh builds can differ due to generated QA timestamps, sample histories and compiler output. A manifest cannot establish the origin of an arbitrary executable. Always build distribution candidates from trusted sources. See [Git archive](https://git-scm.com/docs/git-archive).

The [read-only CI workflow](../.github/workflows/ci.yml) runs tests and packages version tags twice. It saves temporary ad hoc artifacts for maintainer review. It has no signing or publishing step. Action versions follow [checkout](https://github.com/actions/checkout/releases/tag/v7.0.1), [setup-node](https://github.com/actions/setup-node/releases/tag/v7.2.0) and [upload-artifact](https://github.com/actions/upload-artifact/releases/tag/v7.0.2).

## Preview downloads

The 2.4.0 release is explicitly marked as a developer preview on GitHub. Its ZIP is locally signed. A release checksum verifies the archive bytes. Apple has not notarized that build. Use a new version tag when publishing a signed build. Keep previous download names stable and update the Mac requirements and links in the README and website together.

For a specifically requested developer preview, the separate `prerelease` command verifies both archives and the remote tag. It labels the upload as a prerelease, excludes it from Latest and includes the signing limits in its notes. The regular `publish` command still requires notarization. The command below uploads files to GitHub. Use it only after a local installation test and review of the tagged sources.

```sh
npm run release -- prerelease --tag v2.4.0 --out ../forma-v2-test \
  --repo OWNER/REPO --confirm-publish OWNER/REPO@v2.4.0
```

## Optional maintainer distribution

**These commands perform external actions.** Use a prepared Mac, a Developer ID Application certificate and an existing named Keychain profile. Keep secrets out of the command line and repository. Review [Apple’s signing guidance](https://developer.apple.com/documentation/xcode/creating-distribution-signed-code-for-the-mac) and [notarization workflow](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow).

```sh
npm run release -- notarize --tag v2.4.0 --out ../forma-v2-signed \
  --identity 'Developer ID Application: Organization (ABCDEFGHIJ)' \
  --profile forma-notary --confirm-notarize v2.4.0
npm run release -- verify --tag v2.4.0 --out ../forma-v2-signed
```

This signs a staging copy with hardened runtime and a timestamp, submits a ZIP to Apple, waits for acceptance, staples the ticket to the app and repackages it. The extracted app must pass signature, ticket and Gatekeeper checks. Check the Apple submission log if rejected. This targets Forma’s single executable. Review nested signing requirements if adding helpers or frameworks. Signing and notarization can change the archive bytes.

Inspect the signed package, test on a clean Mac and confirm the remote tag before publishing. The following requires an authenticated GitHub CLI and **creates a release**. Replace both repository placeholders.

```sh
npm run release -- publish --tag v2.4.0 --out ../forma-v2-signed \
  --repo OWNER/REPO --confirm-publish OWNER/REPO@v2.4.0
```

Publishing rechecks the notarized package and remote commit. It uses [`gh release create --verify-tag`](https://cli.github.com/manual/gh_release_create) to upload only the two ZIPs, manifest and checksum file. It does not replace an existing release. Obtain checksums from a trusted source.
