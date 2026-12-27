import UIKit

@main final class SeraApp: UIResponder, UIApplicationDelegate {}

private let ink = UIColor(red: 0.13, green: 0.2, blue: 0.17, alpha: 1)
private let accent = UIColor(red: 0.09, green: 0.35, blue: 0.25, alpha: 1)

struct Party {
    let name: String
    let count: Int
    let time: String

    var details: String { "\(name) · \(count) guests\n\(time) · 15 min reset" }
}

final class Reservation: UIViewController {
    enum Step: Int { case conflict, review, confirmed }
    let party: Party
    let step: Step
    let heading = UILabel(), details = UILabel(), action = UIButton(type: .system)

    init(_ step: Step, _ party: Party) {
        self.party = party
        self.step = step
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Sera"
        if step == .review {
            navigationItem.leftBarButtonItem = UIBarButtonItem(
                title: "Back", style: .plain, target: self, action: #selector(returnToConflict))
        }
        view.backgroundColor = UIColor(red: 0.98, green: 0.97, blue: 0.94, alpha: 1)
        let caption = UILabel()
        let message = UILabel()
        func label(_ field: UILabel, _ copy: String, _ style: UIFont.TextStyle) {
            field.text = copy
            field.textColor = ink
            field.isAccessibilityElement = true
            field.accessibilityLabel = copy
            field.numberOfLines = 0
            field.font = UIFont.preferredFont(forTextStyle: style, compatibleWith: traitCollection)
            field.adjustsFontForContentSizeCategory = true
        }
        label(caption, "DINNER SERVICE   /   WALK-IN", .caption1)
        label(heading, ["Table 4 just booked", "Check the details", "Table 3 reserved"][step.rawValue], .largeTitle)
        heading.accessibilityTraits.insert(.header)
        label(message, ["An online booking arrived first. Your guest details and time are saved.",
                        "Table 3 · Garden", "Sample booking only. Nothing was sent."][step.rawValue], .body)
        label(details, party.details, .headline)
        let stack = UIStackView(arrangedSubviews: [caption, heading, message, details])
        stack.axis = .vertical
        stack.spacing = 22
        if step != .confirmed {
            let copy = step == .conflict ? "Review table 3" : "Reserve table 3"
            action.setTitle(copy, for: .normal)
            action.isAccessibilityElement = true
            action.accessibilityLabel = copy
            action.titleLabel?.font = UIFont.preferredFont(forTextStyle: .headline, compatibleWith: traitCollection)
            action.titleLabel?.adjustsFontForContentSizeCategory = true
            action.setTitleColor(.white, for: .normal)
            action.backgroundColor = accent
            action.layer.cornerRadius = 14
            action.heightAnchor.constraint(greaterThanOrEqualToConstant: 56).isActive = true
            action.addTarget(self, action: #selector(advance), for: .touchUpInside)
            stack.addArrangedSubview(action)
        }
        view.addSubview(stack)
        stack.translatesAutoresizingMaskIntoConstraints = false
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -24),
            stack.topAnchor.constraint(equalTo: safe.topAnchor, constant: 26)
        ])
    }

    @objc func returnToConflict() {
        navigationController?.popViewController(animated: false)
    }

    @objc func advance() {
        guard let next = Step(rawValue: step.rawValue + 1) else { return }
        let screen = Reservation(next, party)
        navigationController?.pushViewController(screen, animated: false)
    }
}

@objc(SeraScene) final class SeraScene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    let first = Reservation(.conflict, Party(name: "Mira", count: 4, time: "19:00–19:45"))
    lazy var navigation = UINavigationController(rootViewController: first)
    let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    let runID = ProcessInfo.processInfo.environment["FORMA_RUN"] ?? ""
    var checks = [String: Bool]()
    var facts = [String: Any]()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        let win = UIWindow(windowScene: scene as! UIWindowScene)
        window = win
        win.tintColor = accent
        win.rootViewController = navigation
        win.makeKeyAndVisible()
        guard UUID(uuidString: runID) != nil else { return }
        first.traitOverrides.preferredContentSizeCategory = .large
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.75) { self.exercise(win) }
    }

    func inspect(_ category: String) {
        let root = first.view!
        root.layoutIfNeeded()
        let safe = root.safeAreaLayoutGuide.layoutFrame
        let button = first.action
        let fields = (first.heading.superview as! UIStackView).arrangedSubviews
        let insets = root.safeAreaInsets
        facts[category] = [
            "safeInsetsPt": [insets.top, insets.right, insets.bottom, insets.left],
            "labels": fields.map { ["active": $0.isAccessibilityElement, "label": $0.accessibilityLabel ?? ""] as [String: Any] },
            "buttonPt": [button.bounds.width, button.bounds.height],
            "detailsPt": first.details.font.pointSize,
            "textCategory": first.traitCollection.preferredContentSizeCategory.rawValue
        ] as [String: Any]
        checks["safeArea-" + category] = insets.top > 0 && insets.bottom > 0 && fields.allSatisfy {
            safe.contains($0.convert($0.bounds, to: root))
        }
        checks["target-" + category] = min(button.bounds.width, button.bounds.height) >= 44
        checks["textFits-" + category] = fields.compactMap { $0 as? UILabel }.allSatisfy {
            $0.sizeThatFits(CGSize(width: $0.bounds.width, height: .greatestFiniteMagnitude)).height <= $0.bounds.height + 1
        } && (button.titleLabel?.intrinsicContentSize.width ?? .infinity) < button.bounds.width
        checks["labels-" + category] = fields.allSatisfy {
            $0.isAccessibilityElement && !($0.accessibilityLabel ?? "").isEmpty
        } && button.accessibilityLabel == "Review table 3" && first.heading.accessibilityTraits.contains(.header)
    }

    func exercise(_ win: UIWindow) {
        inspect("regular")
        let initial = first.details.font.pointSize
        let image = UIGraphicsImageRenderer(bounds: win.bounds).image { _ in
            checks["rendered"] = win.drawHierarchy(in: win.bounds, afterScreenUpdates: true)
        }
        try! image.pngData()!.write(to: folder.appendingPathComponent(runID + ".png"), options: .atomic)
        first.traitOverrides.preferredContentSizeCategory = .extraExtraExtraLarge
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
            self.inspect("expanded")
            self.checks["textScaled"] = self.first.details.font.pointSize > initial
            self.first.traitOverrides.preferredContentSizeCategory = .large
            self.navigate()
        }
    }

    func navigate() {
        let expected = "Mira · 4 guests\n19:00–19:45 · 15 min reset"
        func at(_ step: Reservation.Step) -> Bool {
            guard let page = navigation.topViewController as? Reservation else { return false }
            page.loadViewIfNeeded()
            let heading = ["Table 4 just booked", "Check the details", "Table 3 reserved"][step.rawValue]
            return page.step == step && page.details.text == expected && page.heading.text == heading
        }
        first.action.sendActions(for: .touchUpInside)
        checks["review"] = at(.review)
        var handled = false
        if let button = navigation.topViewController?.navigationItem.leftBarButtonItem,
           let selector = button.action, let target = button.target {
            handled = UIApplication.shared.sendAction(selector, to: target, from: button, for: nil)
        }
        checks["back"] = handled && navigation.topViewController === first && at(.conflict)
        first.action.sendActions(for: .touchUpInside)
        navigation.topViewController?.loadViewIfNeeded()
        (navigation.topViewController as? Reservation)?.action.sendActions(for: .touchUpInside)
        checks["confirmed"] = at(.confirmed)
        let report: [String: Any] = ["run": runID, "checks": checks, "metrics": facts,
            "os": UIDevice.current.systemVersion, "screenScale": window!.windowScene!.screen.scale]
        let json = try! JSONSerialization.data(withJSONObject: report, options: .sortedKeys)
        try! json.write(to: folder.appendingPathComponent(runID + ".json"), options: .atomic)
    }
}
