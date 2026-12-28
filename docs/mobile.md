# Check a native reservation flow

The Sera example has a guest who loses table 4 to an online booking. Two small native apps reproduce that decision. Each opens on the conflict, reviews table 3, goes back, then confirms table 3. The test checks that Mira’s party of four still has 19:00–19:45 and a 15-minute reset. All data is fictional. There is no booking service.

## Observed run

Both fixtures passed 13 checks for `service` → `room-conflict/ready` in a disposable copy of the design. The PNGs show the actual app windows in English at regular text size. They exclude the computer desktop and other apps.

| Observation | iPhone 18 Pro Simulator, iOS 27.0 | API 36 emulator, Android 16 |
| --- | --- | --- |
| App window | [1206 × 2622 PNG](../evaluation/mobile/observed/ios.png) | [1080 × 2400 PNG](../evaluation/mobile/observed/android.png) |
| Top and bottom safe insets | 116 and 34 pt including navigation | 63 and 63 px |
| Review button | 354 × 56 pt | 954 × 158 px at 2.625 density |
| Guest text, regular to enlarged | 17 to 23 pt | 47.25 to 59.85 px |

The [observed summary](../evaluation/mobile/observed/summary.json) contains the measurements, individual checks and PNG hashes. Generate fresh import reports for a new revision. The [iOS binding](../evaluation/mobile/ios.json) and [Android binding](../evaluation/mobile/android.json) limit each result to a single design state. The remaining states and the web column stay unchanged.

## Repeat on a Mac

Use the existing shared devices when they are free. The runner requires the project dependencies, Xcode with the installed iOS simulator SDK, Android SDK platform 36 and build tools 36.0.0, a JDK with `javac` and `keytool`, `zip`, `adb` and `emulator`. The Android SDK defaults to `~/Library/Android/sdk` and respects `ANDROID_HOME` or `ANDROID_SDK_ROOT`.

Set `FORMA_IOS_UDID` to the UDID of an existing iPhone in `xcrun simctl list devices available`. Set `FORMA_ANDROID_AVD` to the exact name of the existing API 36 emulator in `emulator -list-avds`. Follow the device rules for your workspace. Each single-platform run needs only its own setting. Export these variables in your shell or save them as `NAME=value` pairs in `.env.mobile.local` in the repository root. Git ignores this machine-specific file.

From the Forma directory, run

```sh
npm run mobile-evidence -- --work ../../work/mobile
```

Append `--platform ios` or `--platform android` for one platform. Keep the same private work directory between runs. It contains the Android debug signing key, which signs only the fixture. A signing conflict stops installation. Keep the existing key and app data intact.

The [device runner](../scripts/mobile-devices.ts) checks the available simulator list, targets the configured iPhone by UDID and boots it only from shutdown. It discovers the emulator serial with `adb devices`, verifies the AVD name, waits for startup and starts the existing AVD once if stopped. It checks the Android foreground before installation. The runner installs or updates only `dev.forma.mobile.sera` and leaves the fixtures installed. It creates no virtual devices and never changes global text settings.

Each invocation writes `run-*/summary.json` plus a new isolated store under the work directory. Each platform gets `native.json`, `conflict.png`, `results.json` and the applied `sync.json`. A failed assertion or incomplete run returns a nonzero exit code. The [integration](../scripts/mobile-evidence.ts) checks the run nonce, binds the app binary and source inventory digests to the report, imports it via `sync-app` and reads the stored PNG back byte for byte.

If a device is busy or the emulator is waiting at a crash prompt, the runner can report **incomplete**. That means it did not collect a fresh result. Leave the existing AVD in place. When it is ready, rerun just that platform with the same work directory. The runner never submits crash reports.

## What the checks cover

- At two text sizes, the tests inspect the safe area, visible text layout, meaningful control labels and a minimum action size of 44 pt on iOS or 48 dp on Android. They verify the guest text actually grew.
- The [UIKit fixture](../evaluation/mobile/ios/Sera.swift) changes Dynamic Type locally from Large to XXXL, invokes the buttons and the Back bar item through UIKit actions, and captures its own window with `drawHierarchy`.
- The [Android fixture](../evaluation/mobile/android/Sera.java) uses local font scales of 1.0 and 1.4. Its [instrumentation](../evaluation/mobile/android/Proof.java) invokes native clicks, sends Back while the activity has focus, checks the platform callback and captures the app window with PixelCopy.

The import records a **behavior pass**. Visual evidence remains **stale** because this isolated store has no matching design preview. The iOS report uses 402 × 874 points at 3×. The Android report preserves physical pixels at 1× because its device density is fractional. Release status stays **unknown**. This checks one interactive sample per platform. It does not establish production coverage, pixel parity, physical-device behavior, gesture recognition or screen reader usability.
