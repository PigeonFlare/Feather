import Foundation

enum SetupError: LocalizedError {
    case occupied(URL), incomplete
    var errorDescription: String? {
        switch self {
        case let .occupied(url): return "Feather cannot safely replace \(url.path). Check this location before trying again."
        case .incomplete: return "This copy of Feather Setup is incomplete. Rebuild it or obtain a complete copy."
        }
    }
}

struct Install {
    static let name = "app.feather.companion"
    let resources: URL
    let support: URL
    private let fm = FileManager.default
    var root: URL { support.appendingPathComponent(Self.name) }
    var folder: URL { root.appendingPathComponent("extension") }
    var host: URL { root.appendingPathComponent("feather-host") }
    var registration: URL {
        support.appendingPathComponent("Google/Chrome/NativeMessagingHosts/\(Self.name).json")
    }
    var present: Bool { exists(root) || exists(registration) }
    private func exists(_ url: URL) -> Bool {
        (try? fm.attributesOfItem(atPath: url.path)) != nil
    }
    private func manifest() throws -> Data {
        guard let id = Bundle.main.object(forInfoDictionaryKey: "FeatherExtensionID") as? String else {
            throw SetupError.incomplete
        }
        let json: [String: Any] = [
            "name": Self.name, "description": "Feather memory snapshot",
            "type": "stdio", "path": host.path,
            "allowed_origins": ["chrome-extension://\(id)/"]
        ]
        return try JSONSerialization.data(withJSONObject: json, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
    }
    // Only replace a tree marked by this installer and its own registration.
    private func checkOwnership() throws {
        if exists(root) {
            let marker = root.appendingPathComponent(".feather-install")
            guard try root.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink != true,
                  (try? Data(contentsOf: marker)) == Data(Self.name.utf8) else {
                throw SetupError.occupied(root)
            }
        }
        if exists(registration) {
            guard try registration.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink != true,
                  try Data(contentsOf: registration) == manifest() else {
                throw SetupError.occupied(registration)
            }
        }
    }

    func saveMode(_ value:String) throws {
        try checkOwnership()
        guard exists(root), ["auto","balanced","boost","paused"].contains(value) else { throw SetupError.incomplete }
        try Data(value.utf8).write(to: root.appendingPathComponent("mode"),options:.atomic)
    }

    func install() throws {
        try checkOwnership()
        let data = try manifest()
        try fm.createDirectory(at: support, withIntermediateDirectories: true)
        let stage = support.appendingPathComponent(".Feather-new-\(UUID())")
        let backup = support.appendingPathComponent(".Feather-old-\(UUID())")
        try fm.createDirectory(at: stage, withIntermediateDirectories: false)
        defer { try? fm.removeItem(at: stage) }
        for item in ["extension", "feather-host"] {
            try fm.copyItem(at: resources.appendingPathComponent(item), to: stage.appendingPathComponent(item))
        }
        guard fm.isExecutableFile(atPath: stage.appendingPathComponent("feather-host").path),
              exists(stage.appendingPathComponent("extension/manifest.json")) else { throw SetupError.incomplete }
        try Data(Self.name.utf8).write(to: stage.appendingPathComponent(".feather-install"))
        try fm.createDirectory(at: registration.deletingLastPathComponent(), withIntermediateDirectories: true)
        let previous = root.appendingPathComponent("mode")
        if (try? previous.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile)==true,
           let setting = try? String(contentsOf:previous,encoding:.utf8),
           ["auto","balanced","boost","paused"].contains(setting) {
            try Data(setting.utf8).write(to:stage.appendingPathComponent("mode"))
        }
        let replacing = exists(root)
        if replacing { try fm.moveItem(at: root, to: backup) }
        do {
            try fm.moveItem(at: stage, to: root)
            do {
                try data.write(to: registration, options: .atomic)
            } catch {
                try fm.moveItem(at: root, to: stage)
                throw error
            }
        } catch {
            if replacing { try fm.moveItem(at: backup, to: root) }
            throw error
        }
        if replacing { try fm.removeItem(at: backup) }
    }

    func uninstall() throws {
        try checkOwnership()
        if exists(registration) { try fm.removeItem(at: registration) }
        if exists(root) { try fm.removeItem(at: root) }
    }
}
