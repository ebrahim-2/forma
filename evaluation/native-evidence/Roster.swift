import AppKit

// Standalone AppKit slice. Maya works 32 hours outside Tuesday.
@MainActor
final class RosterView: NSView {
    let shift = NSTextField(labelWithString: "")
    let hours = NSTextField(labelWithString: "")
    let assign = NSButton(title: "Assign mid shift", target: nil, action: nil)
    let undo = NSButton(title: "Undo", target: nil, action: nil)
    override var isFlipped: Bool { true }

    init() {
        super.init(frame: NSRect(x: 0, y: 0, width: 460, height: 236))
        appearance = NSAppearance(named: .aqua)
        let title = NSTextField(labelWithString: "Roster   /   Tuesday")
        title.font = .systemFont(ofSize: 14, weight: .medium)
        title.textColor = .secondaryLabelColor
        let employee = NSTextField(labelWithString: "Maya Chen")
        employee.font = .systemFont(ofSize: 26, weight: .semibold)
        shift.font = .monospacedDigitSystemFont(ofSize: 16, weight: .regular)
        hours.font = .systemFont(ofSize: 15, weight: .medium)
        for (field, y) in [(title, 22), (employee, 52), (shift, 92), (hours, 124)] {
            field.frame = NSRect(x: 26, y: y, width: 408, height: 32)
            addSubview(field)
        }
        assign.frame = NSRect(x: 20, y: 172, width: 160, height: 36)
        undo.frame = NSRect(x: 192, y: 172, width: 96, height: 36)
        for button in [assign, undo] {
            button.target = self
            button.action = #selector(changeShift(_:))
            addSubview(button)
        }
        render(mid: false)
    }

    required init?(coder: NSCoder) { nil }

    override func draw(_ dirtyRect: NSRect) {
        NSColor.windowBackgroundColor.setFill()
        dirtyRect.fill()
    }

    @objc private func changeShift(_ sender: NSButton) {
        render(mid: sender === assign)
    }

    private func render(mid: Bool) {
        shift.stringValue = mid ? "Mid    10:00 – 16:00" : "Open   06:00 – 14:00"
        hours.stringValue = "This week · \(32 + (mid ? 6 : 8)) hours"
        assign.isEnabled = !mid
        undo.isEnabled = mid
    }

    func capture() throws -> Data {
        layoutSubtreeIfNeeded()
        guard let bitmap = bitmapImageRepForCachingDisplay(in: bounds) else {
            throw CocoaError(.coderInvalidValue)
        }
        cacheDisplay(in: bounds, to: bitmap)
        guard let png = bitmap.representation(using: .png, properties: [:]) else {
            throw CocoaError(.fileWriteUnknown)
        }
        return png
    }
}

@main
struct RosterTest {
    @MainActor
    static func main() throws {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        let roster = RosterView()
        let window = NSWindow(contentRect: roster.bounds, styleMask: .borderless, backing: .buffered, defer: true)
        window.contentView = roster
        precondition(!window.isVisible)
        @MainActor
        func checkOpening() {
            precondition(roster.shift.stringValue == "Open   06:00 – 14:00")
            precondition(roster.hours.stringValue == "This week · 40 hours")
            precondition(roster.assign.isEnabled && !roster.undo.isEnabled)
        }
        checkOpening()
        roster.assign.performClick(nil)
        precondition(roster.shift.stringValue == "Mid    10:00 – 16:00")
        precondition(roster.hours.stringValue == "This week · 38 hours")
        precondition(!roster.assign.isEnabled && roster.undo.isEnabled)
        let changed = try roster.capture()
        roster.undo.performClick(nil)
        checkOpening()
        precondition(!window.isVisible)
        try changed.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
        print("Verified Open 40h -> Mid 38h -> Open 40h")
    }
}
