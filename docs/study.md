# Offline participant journal

A facilitator can turn a blank, masked assignment from the [comparison protocol](benchmark.md) into one self-contained HTML page. Participants complete eight tasks in the release pilot or six in a legacy study in their assigned order. Each task has three attempts followed by a visual preference question. The page works without a server or network connection. The automated tests use synthetic responses only.

## Prepare the session

Initialize a comparison once. If you already have a study, skip the first command and use its existing assignments. Use a new destination for each HTML file.

```sh
npm run benchmark -- pilot ./study 6
npm run study -- make ./study/review/P001.json ./P001.html
```

Repeat the second command for each participant ID. The generator reads one blank assignment. It rejects completed sheets, extra fields and existing output files. Keep a copy of each blank assignment for checking the returned data.

Keep the entire study directory with the facilitator. Share **only the participant’s HTML file** and the assigned anonymized prototypes. Keep the private tool mapping, generation logs, prototype sources, model names, run timings and other participants' journals out of view. Use a clean review device or window. Check the browser title, URL, preview chrome and branding for identifiers. A letter can refer to different tools on different tasks.

The journal does not contain the prototypes. Present the requested letter separately for each attempt using the private mapping. Prepare each matched data variant in advance and reset the prototype before every attempt. Keep timing conditions and help consistent. If masking or comparability breaks, leave the corresponding facilitator attestation false.

## Run a participant through the journal

1. Open the participant's HTML file in a local browser with JavaScript enabled. Explain that the task will include a setback. Use the study's anonymous ID and keep names, account data and personal details out of free text.
2. Show the requested design with the listed variant. The participant starts the timer as soon as the design is ready. Keep the journal beside the prototype when possible. Switching windows and reading instructions during the task count toward elapsed time. Stop the timer immediately on finishing or getting stuck.
3. Record whether the participant recovered, finished without help and lost any inputs. Count individual entries lost. Enter zero for none. A successful attempt requires recovery. Only successful unaided attempts retain elapsed seconds. List critical blockers one per line and leave the field empty if none occurred.
4. After each set of three attempts, rank appearance from 1 to 3 and give a reason. Equal ranks represent ties. Keep visual preferences independent from task performance.
5. At the end, choose **Download results** and confirm the JSON file was saved. Return it privately to the facilitator.

Responses live in page memory. Between attempts, **Download progress** saves the completed steps. Reopen the same HTML file and choose **Resume from file** to continue. Partial files cannot be submitted as completed responses. Closing or reloading during an attempt loses unsaved work. Record interruptions in the study notes. Both downloads are plain JSON and remain on disk until removed. Follow the agreed retention process, especially on shared devices.

## Verify and score

Compare the returned file with the original blank assignment before adding it to the study.

```sh
npm run study -- verify ./study/review/P001.json ./returns/P001.json
```

A successful check returns the participant ID and `complete: true`. It validates assignment order, labels, task variants, timing rules, completion fields, blocker lists, ranks and reasons. A structurally valid response still needs the facilitator's review. This check cannot authenticate the participant, verify observed behavior or establish that masking held.

After checking the ID and preserving a blank copy, place the verified JSON in the corresponding `study/review/P001.json` slot. Keep all facilitator files private. Complete run records and attestations as described in the [protocol](benchmark.md), then run the scorer.

```sh
npm run --silent benchmark -- score ./study > ./study/private/results.json
```

The scorer includes raw observations and the private mapping. Treat this file as confidential. Incomplete studies and unconfirmed attestations do not establish a product comparison.
