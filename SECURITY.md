# Security reports

Please keep vulnerability details out of public issues, pull requests and discussions. If this repository offers **Security → Report a vulnerability**, use that private form. Otherwise, contact the repository owner through an existing private channel. If you need a contact, ask for a private reporting channel without describing the vulnerability.

Include the Forma version or commit, operating system, affected feature, expected behavior and observed impact. Use fictional data in a minimal reproduction. Remove credentials, private project material and identifying details from any attachments. Never attach a whole library or backup.

## Working with project data

- Forma runs interactive project code. Use trusted checkouts, dependencies and example sources. Keep the local review service on your machine.
- Set `FORMA_HOME` to a separate directory for experiments. The default library can contain project history, comments, saved screenshots and drafts. See [storage and recovery](docs/storage.md).
- Review the prompt and optional image before sending a [request to Codex](docs/codex-canvas.md#what-is-shared). Visible text and images can contain private information even after form fields are masked.
- Build from a trusted checkout or verify the source of a package before use. [Local release archives](docs/release.md) use ad hoc signatures. Checksums detect changed bytes but cannot establish who supplied the archive.
