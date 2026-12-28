# Compare interaction patterns

Before drafting concepts, ask what several products do when the same task goes wrong. For a host replacing a lost reservation, which details survive? Could the wrong guest’s name carry into a new booking? Decide what to adapt and how to test that risk.

```sh
npm run forma -- patterns service
npm run forma -- journal service --kind research
```

Add `--revision "$REVISION"` to inspect a saved version. Forma reads the newest research report matching the project, brief, mode, audience and platforms at that revision. It leaves the project unchanged and opens no links. If there is no matching report, `research` is null. The [discovery assignment](workflow.md) describes how to contribute research.

## Tag behavior during research

A research source can include a `pattern` object. The fictional source below illustrates one entry in the report’s `sources` array.

```json
{
  "product": "Demo reservations",
  "source": "Authorized walkthrough, conflict at 02:10",
  "kind": "observation",
  "finding": "The guest name stays in the form after the selected slot disappears.",
  "tradeoff": "A host might reuse that name when starting a different booking.",
  "pattern": {
    "id": "retain-guest",
    "stage": "recovery",
    "adapt": "Keep the guest name until the host cancels or confirms this reservation.",
    "verify": "Replace the slot, confirm the name on the receipt, then start a booking and check for a blank name."
  }
}
```

Reuse an ID only for the same behavior. Pick the stage where it occurs from `entry`, `decision`, `commit`, `recovery` or `outcome`. A matching ID at another stage forms a separate group. Cite an authorized record or public page without private details or credentials. Label unverified ideas `assumption`. A [screenshot comparison](references.md) alone cannot establish what happens after a tap.

## Interpret support

| Support | Meaning within one group |
| --- | --- |
| `recurring` | At least two distinct citations marked as references or observations |
| `single-source` | One such citation, even if several rows cite it |
| `assumption` | Only unverified ideas |

Forma counts web citations by host and path, local PNG records by checksum, and other descriptions after normalizing case and spaces. Different pages can describe one product. Check `productCount` and read the actual sources before claiming independent support. Assumptions stay separate from evidence, including within mixed groups. Recurrence alone says nothing about usability or preference.

Older reports still show findings and tradeoffs under `ungrouped`. The summary includes up to four opportunities, excerpts and one-based source row numbers. Use the returned `journal` command and `research.id` for full context. Review `gaps` for relevant missing evidence. Each `verify` field proposes a check. Run the [simulation](simulation.md) or observe the task before reporting a result.
