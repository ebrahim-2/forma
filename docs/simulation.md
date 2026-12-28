# Test a customer task

Use `simulate` when a design can reach the right screen with the wrong data. Choose a value that differs from the default, trigger a real setback in the prototype, then check exactly what the person sees after recovery. Write the expected outcome before replaying the design.

Use [Journey Lab](journey-lab.md) to discover detours and generate a first replay from an existing screen. Review the expected behavior before keeping the checks.

## Try a sold-out booking

With the Wayfare sample in your library, save this as `stay.json`. The guest extends a three-night stay to four, requests a late arrival and loses the first room. The replacement must preserve the dates and request, use the newly chosen property and charge four times its nightly rate.

```json
{
  "key": "map-search/ready",
  "profiles": ["web", "rtl"],
  "steps": [
    { "click": "[data-id=edit-trip]" },
    { "fill": "[data-id=end]", "value": "2027-06-16" },
    { "click": "[data-id=apply-trip]" },
    { "click": "[data-id=open-stay]" },
    { "capture": "h1", "as": "hotel", "read": "text" },
    { "click": "[data-id=review-stay]" },
    { "capture": ".review .line span.sub", "as": "dates", "read": "text" },
    { "click": "[data-id=late]" },
    { "click": "[data-id=confirm]" },
    { "state": "map-checkout/sold-out" },
    { "assert": "[role=alert]", "containsRef": "hotel" },
    { "capture": "[data-id=alternative-0] strong", "as": "alternative", "read": "text" },
    { "click": "[data-id=alternative-0]" },
    { "capture": ".foot b bdi", "as": "rate", "read": "number" },
    { "assert": ".foot strong", "product": ["rate", 4] },
    { "click": "[data-id=review-stay]" },
    { "assert": "[data-id=late]", "checked": true },
    { "click": "[data-id=confirm]" },
    { "state": "map-confirmation/ready" },
    { "assert": ".summary strong", "textRef": "alternative" },
    { "assert": ".review .line span.sub", "textRef": "dates" },
    { "assert": ".review .line b bdi", "product": ["rate", 4] }
  ]
}
```

```sh
npm run forma -- simulate wayfare --spec @stay.json
```

Append `--revision SHA` to replay a saved version. With MCP call `forma_simulate` with `id`, optional `revision` and the JSON object as `spec`. Each profile starts in a fresh offline Chromium context with the same revision. Steps within a profile share one live preview.

## Keep tasks with a project

For recurring workflow checks, place an optional `simulation.json` beside `project.json`. Use a JSON array of one to eight complete task specs. The CLI `--spec` option takes one object at a time.

```json
[
  {
    "key": "map-search/ready",
    "steps": [
      { "click": "[data-id=open-stay]" },
      { "assert": "h1", "text": "Thalassa House" }
    ]
  }
]
```

## Write useful assertions

For a rescheduled appointment, change the guest name and capture the quoted price. After an alternative is selected, verify the guest, new time, absence of the old time and exact charge. For cancellation, check the dates still booked as well as the renewal status. A success heading alone can miss both failures.

| Step | Effect |
| --- | --- |
| `{"click":"[data-id=save]"}` | Click a unique visible target. Prefer stable data IDs. |
| `{"fill":"#name","value":"فريق جديد"}` | Type a synthetic value and check the field retained it. Use `select` with an option value for a native select. Both check the exact resulting value. |
| `{"select":"#room","index":1}` | Select a native option by zero-based index. Capture the resulting value to check it again after a return. |
| `{"assert":"#today","aria":"pressed","active":true}` | Verify an explicit true or false ARIA state. Also accepts `checked` and `selected`. |
| `{"press":"Tab"}` | Press Tab, Shift+Tab, Enter, Space, Escape or an arrow key such as ArrowDown. |
| `{"state":"checkout/conflict"}` | Wait for this state in the starting direction. Each task also needs an explicit `assert`. |
| `{"interrupt":"compact"}` | Shrink the viewport height to 55% while preserving state. Use `{"interrupt":"restore"}` to restore the height. |
| `{"capture":"#name","as":"guest","read":"value"}` | Remember a field value in this profile. Use `text` for rendered text and `number` for a single displayed amount. |
| `{"assert":"#name","valueRef":"guest"}` | Compare a field with a previous capture. Use `textRef`, `containsRef` or `numberRef` to check rendered content. |
| `{"assert":".slot","excludes":"6:00"}` | Check that a visible element omits this text. Other literal checks are `text`, `contains`, `value`, `number`, `checked`, `enabled` and `focused`. |
| `{"assert":".total","sum":["subtotal","fee",-10]}` | Add captured numbers and constants. Use `product` for multiplication. Use one comparison per assertion. |

Text comparisons collapse whitespace. Amounts accept Western, Arabic-Indic and Persian digits, optional comma or `٬` digit groups and a decimal point or `٫`. Select one amount at a time. Check currency labels separately. Arithmetic accepts an absolute difference below 0.000001 and applies no currency rounding.

## Interpret results

The CLI returns a structured report even for failed checks. Inspect `passed` in automation. Each result includes the target, completed step count, successful assertion count, action trace and findings. `taskCompleted` records whether all steps ran successfully. A platform error can still fail a completed task. Finding step 0 describes the initial render. A failed action stops its profile and other profiles continue. Correct the issue and replay the same task on the revised design.

| Profile | Forma checks |
| --- | --- |
| `web` (default) | Uses the artboard dimensions. Reports possible Tab order gaps and probes for a stuck keyboard focus after the task. |
| `ios` | Uses 390 × 844 CSS pixels. Flags tap areas below 44 pixels and field text below 16 pixels. |
| `android` | Uses 360 × 800 CSS pixels. Flags tap areas below 48 pixels. |
| `rtl` | Uses the artboard dimensions and Arabic locale. Checks the main layout direction and flags missing Arabic copy and mixed-direction numeric input risks. |

Override `width`, `height`, `theme`, `locale` and `fontScale` in the spec. Use `"locale":"ar"` with the mobile profiles for Arabic at both widths. The RTL profile always requests Arabic. Horizontal page overflow, incorrect Arabic direction, keyboard traps, runtime and task failures are errors. Warnings request inspection. These are browser heuristics. For clipped text, overlap and accessibility checks, also run [audit](audit.md) and [QA](qa.md).

Use only synthetic input. Reports omit entered values and captured text. Keep secrets out of specs, shell history and MCP requests. Each profile has a 25-second replay budget. Tasks support up to 64 steps. Simulation leaves project files, approval and release coverage unchanged. Native gestures, real keyboard behavior, assistive technology and backend operations need [separate evidence](mobile.md).
