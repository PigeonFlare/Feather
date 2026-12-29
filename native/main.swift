import AppKit

// Command-line tests compile this same file separately, without a GUI.
#if FEATHER_TEST
let setup = Install(resources: URL(fileURLWithPath: CommandLine.arguments[2]),
                    support: URL(fileURLWithPath: CommandLine.arguments[3]))
do {
    if CommandLine.arguments[1] == "install" { try setup.install() }
    else if CommandLine.arguments[1] == "remove" { try setup.uninstall() }
    else { exit(2) }
} catch { fputs("\(error.localizedDescription)\n", stderr); exit(1) }
#else
final class SetupApp: NSObject, NSApplicationDelegate {
    private let setup = Install(resources: Bundle.main.resourceURL!,
                                support: FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0])
    private let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 516, height: 386),
                                  styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
    private let teal = NSColor(srgbRed: 18/255, green: 97/255, blue: 79/255, alpha: 1)

    private var panel: Dashboard?
    func applicationDidFinishLaunching(_ notification: Notification) {
        window.title = "Feather"
        window.appearance = NSAppearance(named: .aqua)
        window.backgroundColor = NSColor(srgbRed: 0.99, green: 0.98, blue: 0.94, alpha: 1)
        window.isReleasedWhenClosed = false
        window.center()
        dashboard()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    private func text(_ value: String, _ y: CGFloat, size: CGFloat = 15, heading: Bool = false) {
        let label = NSTextField(wrappingLabelWithString: value)
        label.frame = NSRect(x: 34, y: y, width: 450, height: 60)
        label.font = NSFont.systemFont(ofSize: size, weight: heading ? .bold : .regular)
        label.textColor = heading ? teal : .labelColor
        window.contentView?.addSubview(label)
    }
    private func button(_ title: String, _ action: Selector, _ x: CGFloat, _ y: CGFloat, primary: Bool = false) {
        let button = NSButton(title: title, target: self, action: action)
        button.controlSize = .large
        if primary { button.bezelColor = teal; button.keyEquivalent = "\r" }
        button.sizeToFit()
        button.setFrameOrigin(NSPoint(x: x, y: y))
        window.contentView?.addSubview(button)
    }
    @objc private func dashboard() {
        window.setContentSize(NSSize(width:522,height:470))
        let content=Dashboard(frame:NSRect(x:0,y:0,width:522,height:470), setup:setup, target:self, settings:#selector(showSetup))
        panel=content
        window.contentView=content
    }
    @objc private func showSetup(){
        panel?.stop()
        panel=nil
        window.contentView=NSView(frame:NSRect(x:0,y:0,width:516,height:386))
        window.setContentSize(NSSize(width:516,height:386))
        render()
    }
    private func render(removed: Bool = false) {
        window.contentView?.subviews.forEach { $0.removeFromSuperview() }
        button("‹ Desktop", #selector(dashboard), 284, 321)
        let installed = setup.present
        let icon = NSImageView(frame: NSRect(x: 410, y: 280, width: 78, height: 78))
        icon.image = NSApp.applicationIconImage
        window.contentView?.addSubview(icon)
        text("FEATHER    /    GOOGLE CHROME", 288, size: 12, heading: true)
        text(installed ? "Connect Chrome" : removed ? "Files removed" : "Set up Feather", 252, size: 30, heading: true)
        if installed {
            text("1.  Click Copy address, paste it into Chrome and press Return.\n     Turn on Developer mode and click Load unpacked.", 181)
            text("2.  Click Show folder below. Drag the selected extension\n     folder from Finder into the chooser and click Select.", 126)
            text("Reload after repair. Enable Desktop control in Feather settings.", 64, size: 13)
            button("Copy address", #selector(copyAddress(_:)), 34, 40, primary: true)
            button("Show folder", #selector(reveal), 185, 40)
            button("Repair", #selector(install), 319, 40)
            button("Remove", #selector(remove), 400, 40)
        } else {
            text(removed ? "Remove Feather from chrome://extensions if it is still listed. You can close this window." :
                 "Install the extension files and a local memory helper for your Mac account. Link Desktop control in the extension to receive live modes.", 170)
            text(removed ? "To use Feather again, click Install Feather." :
                 "This preview needs one manual step in Chrome. You’ll turn on Developer mode and load the extension folder.", 91)
            button("Install Feather", #selector(install), 34, 40, primary: true)
            button("Close", #selector(close), 164, 40)
        }
    }
    @objc private func close() { window.close() }
    @objc private func copyAddress(_ sender: NSButton) {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString("chrome://extensions", forType: .string)
        sender.title = "Copied"
    }
    @objc private func reveal() { NSWorkspace.shared.activateFileViewerSelecting([setup.folder]) }
    @objc private func install() {
        do { try setup.install(); render() }
        catch { NSAlert(error: error).runModal() }
    }
    @objc private func remove() {
        let alert = NSAlert()
        alert.messageText = "Remove Feather’s files?"
        alert.informativeText = "First remove Feather in chrome://extensions for each profile using it. This deletes the local extension folder, helper and Chrome registration."
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Remove")
        guard alert.runModal() == .alertSecondButtonReturn else { return }
        do { try setup.uninstall(); render(removed: true) }
        catch { NSAlert(error: error).runModal() }
    }
}
let app = NSApplication.shared
let delegate = SetupApp()
app.setActivationPolicy(.regular)
app.delegate = delegate
app.run()
#endif
