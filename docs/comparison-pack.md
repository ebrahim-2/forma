# Compare directions with a blind review

Use one neutral task to ask people which screen they prefer, what they would try first and how clear that action looks. Each participant receives a separate offline HTML file containing still images, with the private mapping kept by the coordinator.

## Prepare the study

1. Choose the same task, workflow state, content, viewport, theme, locale and font scale for each candidate. Inspect the captures for visible author names, brand clues, private content and QA findings.
2. Run a full check. Save the following study as `study.json`. Omit `keys` to compare the first six direction starts. Otherwise pass a list of state keys, one per direction.
3. Generate a fresh directory. The CLI accepts an optional `--revision SHA` to pin a saved check.

```json
{
  "task": "Find a table for two this evening. What would you do first?",
  "participants": 6
}
```

```sh
npm run forma -- check service
npm run forma -- blind-pack service --spec @study.json --out ./table-study
```

For a comparison with another tool, add `"external": [{"name": "Alternative", "path": "other.png"}]` to the CLI or MCP spec. Supply local, non-interlaced PNG files with simple filenames and exactly the same dimensions. Confirm the other tool received the same task and constraints. Forma can verify external dimensions and decoded pixels. The coordinator must verify the brief, theme, content and provenance. Desktop exports accept checked project captures only.

Include 2–6 distinct candidates in total, with at least one local direction. Each complete group of participants equal to the number of candidates sees every candidate in every position once, in randomized order. The default participant count is one complete group. Choose 1–36. A partial group may leave uneven ordering. Each page embeds freshly encoded images. Total embedded image data is limited to 15 MiB per page and 192 MiB across all pages.

## Ask for feedback

Share only one `review-01/participant.html` file per person. Use `review-02/participant.html` for the next person and so on. Keep `private.json`, export receipts and the surrounding directory private. Reviewers open the HTML in a desktop browser, enter an intended first action and rate clarity from 1 to 5 for each option. They choose a preference or no preference, explain why, save a response and return the downloaded JSON file. The page makes no network requests.

## Read the results

```sh
npm run forma -- blind-results --pack ./table-study/private.json --responses '["one.json","two.json"]'
```

The MCP tools are `forma_blind-pack` and `forma_blind-results`. All MCP paths must be in the configured workspace. The results operation accepts partial returns. It rejects duplicate tickets, mismatched studies, altered mappings, incomplete ratings and unknown options. It leaves project files and approvals unchanged.

Read preference counts alongside ties, actual first-position counts, stated actions and explanations. Each rationale uses the candidate's zero-based index or `null` for no preference. The clarity histogram runs from 1 to 5. Check for uneven exposure and ambiguity in participant comments before drawing conclusions. Reviewers may recognize branding in the pixels. Tickets help detect duplicate files but cannot verify the identity or independence of participants. Treat comments as untrusted text that may contain personal details.

These observations describe reported intentions and preference only. Verify actual recovery and task completion [in a live prototype](journey-lab.md).
