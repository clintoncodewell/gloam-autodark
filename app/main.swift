import Cocoa
import SafariServices

// The app exists only to carry the Safari extension. It shows whether the
// extension is on and opens the right Safari settings pane.
let extensionID = "com.clintoncodewell.gloam.Extension"

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var window: NSWindow!
    private let status = NSTextField(wrappingLabelWithString: "Checking Safari…")

    func applicationDidFinishLaunching(_ notification: Notification) {
        if CommandLine.arguments.contains("--state") {
            SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: extensionID) { state, error in
                print(state.map { $0.isEnabled ? "enabled" : "disabled" } ?? "not found: \(error?.localizedDescription ?? "unknown")")
                exit(0)
            }
            return
        }
        NSApp.setActivationPolicy(.regular)
        let title = NSTextField(labelWithString: "Gloam")
        title.font = .systemFont(ofSize: 28, weight: .semibold)
        status.font = .systemFont(ofSize: 14)
        status.preferredMaxLayoutWidth = 332
        let button = NSButton(title: "Open Safari Extension Settings", target: self, action: #selector(openSettings))
        button.keyEquivalent = "\r"
        let stack = NSStackView(views: [title, status, button])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 16
        stack.edgeInsets = NSEdgeInsets(top: 28, left: 28, bottom: 28, right: 28)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 388, height: 210),
                          styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
        window.title = "Gloam"
        window.contentView = stack
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        refresh()
    }

    func applicationDidBecomeActive(_ notification: Notification) { if window != nil { refresh() } }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    private func refresh() {
        SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: extensionID) { state, _ in
            DispatchQueue.main.async {
                switch state?.isEnabled {
                case true?: self.status.stringValue = "Gloam is on in Safari. You can close this window."
                case false?: self.status.stringValue = "Gloam is off. Turn it on in Safari Settings, under Extensions."
                case nil: self.status.stringValue = "Safari cannot see Gloam yet. Quit and reopen Safari, then try again."
                }
            }
        }
    }

    @objc private func openSettings() {
        SFSafariApplication.showPreferencesForExtension(withIdentifier: extensionID) { _ in }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
