# Verify a native macOS behavior

Run this exercise from the Forma directory on a Mac with Swift, the macOS SDK and a graphical login session.

```sh
node --import tsx scripts/native-evidence.ts
```

The [runner](../scripts/native-evidence.ts) compiles a [standalone Swift view](../evaluation/native-evidence/Roster.swift) with `swiftc` in a temporary directory. It uses real AppKit controls in a hidden window. It never captures the desktop, opens a visible app window or uses a mobile device.

## What the test covers

The fixture implements one interaction from Roster’s `week-grid/changed` state. Maya Chen has 32 hours scheduled outside Tuesday. The test invokes the native **Assign mid shift** button and verifies that Tuesday changes from 06:00–14:00 to 10:00–16:00, the weekly total drops from 40 to 38 hours and **Undo** becomes available. It renders the changed view into an `NSBitmapImageRep`, invokes **Undo** and verifies the original time, total and button states.

The runner adds macOS, iOS and Android targets to a disposable copy of the web design. After a successful test, it records a macOS source link and behavior result against the exact compiled binary’s digest. It checks the stored PNG byte for byte and verifies all web, iOS and Android results remain unknown. Only that one macOS state receives a pass.

The command prints the build and PNG digests, macOS version, bitmap dimensions and coverage summary. It removes its temporary store, compiler cache, binary and PNG at the end. The original example and existing Forma projects stay unchanged.

This is a test implementation of one interaction. It provides no evidence about keyboard navigation, the full schedule, visual parity, mobile behavior or production releases. The companion [web example](web-evidence.md) covers a different project and demonstrates stale results after a design change.
