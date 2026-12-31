import SwiftUI
import LocalAuthentication
import Cocoa
import QuartzCore
import WebKit
import UniformTypeIdentifiers

class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private var launchCover: NSView?
    var fullFrame: NSRect?
    var window: NSWindow!
    var webView: WKWebView!
    var loginWindow: NSWindow?
    var loginWebView: WKWebView?
    var loginPlatform: String = ""
    var serverProcess: Process?
    let port: Int = 18765

    func applicationDidFinishLaunching(_ notification: Notification) {
        if let iconPath = Bundle.main.path(forResource: "AppIcon", ofType: "icns"),
           let iconImg = NSImage(contentsOfFile: iconPath) {
            NSApp.applicationIconImage = iconImg
        }
        startBackendServer()
        setupMenu()
        setupWindow()
        loadAppWithRetry(attemptsLeft: 96)
    }

    func applicationWillTerminate(_ notification: Notification) {
        if let proc = serverProcess, proc.isRunning {
            proc.terminate()
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    private func resolveProjectRoot() -> String {
        if let resPath = Bundle.main.resourcePath {
            let bundledBackend = (resPath as NSString).appendingPathComponent("frontend/index.html")
            if FileManager.default.fileExists(atPath: bundledBackend) {
                return resPath
            }
        }
        return ProcessInfo.processInfo.environment["VINORA_PROJECT_ROOT"]
            ?? FileManager.default.currentDirectoryPath
    }

    private func startBackendServer() {
        let root = resolveProjectRoot()
        let serverScript = (root as NSString).appendingPathComponent("backend/server.py")


        let proc = Process()
        if let helper = Bundle.main.url(forAuxiliaryExecutable: "VinoraService") {
            proc.executableURL = helper
        } else {
            guard FileManager.default.fileExists(atPath: serverScript) else { return }
            proc.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
            proc.arguments = ["-B", serverScript]
        }
        proc.currentDirectoryURL = URL(fileURLWithPath: root)

        var env = ProcessInfo.processInfo.environment
        env["PORT"] = String(port)
        env["PYTHONUNBUFFERED"] = "1"
        proc.environment = env

        proc.standardOutput = FileHandle.nullDevice
        proc.standardError = FileHandle.nullDevice

        do {
            try proc.run()
            self.serverProcess = proc
        } catch {
            NSLog("Failed to start Vinora backend: \(error)")
        }
    }

    private func launchRecord() -> NSView {
        let view = NSView(frame: NSRect(x: 0, y: 0, width: 144, height: 144))
        view.wantsLayer = true
        view.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            view.widthAnchor.constraint(equalToConstant: 144),
            view.heightAnchor.constraint(equalToConstant: 144)
        ])
        let disc = CAGradientLayer()
        disc.frame = view.bounds
        disc.cornerRadius = 72
        disc.type = .conic
        disc.startPoint = CGPoint(x: 0.5, y: 0.5)
        disc.endPoint = CGPoint(x: 0.9, y: 1)
        let black = NSColor(white: 0.045, alpha: 1).cgColor
        let sheen = NSColor(srgbRed: 0.29, green: 0.33, blue: 0.41, alpha: 1).cgColor
        disc.colors = [black, black, sheen, black, black, sheen, black, black]
        disc.locations = [0, 0.09, 0.18, 0.29, 0.59, 0.68, 0.79, 1]
        disc.borderWidth = 1
        disc.borderColor = NSColor.white.withAlphaComponent(0.28).cgColor
        disc.shadowColor = NSColor.systemIndigo.cgColor
        disc.shadowOpacity = 0.32
        disc.shadowRadius = 24
        disc.shadowOffset = CGSize(width: 0, height: -5)
        view.layer?.addSublayer(disc)

        // Static highlights and grooves keep the light fixed as the label spins.
        let grooves = CGMutablePath()
        for r in stride(from: 3, through: 45, by: 2) where r != 17 && r != 33 {
            grooves.addEllipse(in: view.bounds.insetBy(dx: CGFloat(r), dy: CGFloat(r)))
        }
        let rings = CAShapeLayer()
        rings.path = grooves
        rings.fillColor = nil
        rings.strokeColor = NSColor.white.withAlphaComponent(0.16).cgColor
        rings.lineWidth = 0.55
        disc.addSublayer(rings)
        let label = CAGradientLayer()
        label.frame = view.bounds.insetBy(dx: 49, dy: 49)
        label.cornerRadius = 23
        label.colors = [NSColor.systemCyan.cgColor, NSColor.systemIndigo.cgColor]
        label.endPoint = CGPoint(x: 1, y: 1)
        label.startPoint = .zero
        disc.addSublayer(label)
        for (i, h) in [3, 7, 10, 6, 3].enumerated() {
            let bar = CALayer()
            bar.frame = CGRect(x: 14 + i * 4, y: 35 - h / 2, width: 2, height: h)
            bar.cornerRadius = 1
            bar.backgroundColor = NSColor.white.cgColor
            label.addSublayer(bar)
        }
        let spindle = CALayer()
        spindle.frame = label.bounds.insetBy(dx: 20, dy: 20)
        spindle.cornerRadius = 3
        spindle.backgroundColor = black
        spindle.borderWidth = 0.75
        spindle.borderColor = NSColor.white.cgColor
        label.addSublayer(spindle)
        if !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
            let spin = CABasicAnimation(keyPath: "transform.rotation.z")
            spin.byValue = -2 * Double.pi
            spin.duration = 1.8
            spin.repeatCount = .infinity
            label.add(spin, forKey: "turn")
        }
        return view
    }

    private func setupWindow() {
        let frame = NSRect(x: 0, y: 0, width: 1420, height: 900)
        window = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        window.title = "Vinora"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isMovableByWindowBackground = true
        window.backgroundColor = NSColor(calibratedRed: 0.043, green: 0.051, blue: 0.075, alpha: 1.0)
        window.appearance = NSAppearance(named: .darkAqua)
        window.minSize = NSSize(width: 1080, height: 700)
        window.center()
        window.setFrameAutosaveName("VinoraMainWindow")

        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "omniNative")
        if let saved = UserDefaults.standard.string(forKey: "vinora_language"),
           ["en", "zh-CN"].contains(saved) {
            let script = "window.vinoraLanguage = '\(saved)'"
            config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        config.mediaTypesRequiringUserActionForPlayback = []

        webView = WKWebView(frame: frame, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.setValue(false, forKey: "drawsBackground")
        webView.autoresizingMask = [.width, .height]

        window.contentView = webView
        let cover = NSView(frame: webView.bounds)
        cover.autoresizingMask = [.width, .height]
        cover.wantsLayer = true
        cover.layer?.backgroundColor = window.backgroundColor.cgColor
        let title = NSTextField(labelWithString: "Vinora")
        title.font = .systemFont(ofSize: 28, weight: .semibold)
        title.textColor = .white
        let record = launchRecord()
        let status = NSTextField(labelWithString: label("Loading…", "正在加载…"))
        status.textColor = .secondaryLabelColor
        let stack = NSStackView(views: [record, title, status])
        stack.setCustomSpacing(5, after: title)
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        cover.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: cover.centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: cover.centerYAnchor)
        ])
        webView.addSubview(cover)
        launchCover = cover
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func loadAppWithRetry(attemptsLeft: Int) {
        guard let url = URL(string: "http://127.0.0.1:\(port)/api/health") else { return }
        let task = URLSession.shared.dataTask(with: url) { [weak self] data, response, _ in
            guard let self = self else { return }
            if let http = response as? HTTPURLResponse, http.statusCode == 200,
               let data = data, let info = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               info["service"] as? String == "Vinora" {
                DispatchQueue.main.async {
                    if let appUrl = URL(string: "http://127.0.0.1:\(self.port)/") {
                        self.webView.load(URLRequest(url: appUrl))
                        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
                            self?.startupFailed()
                        }
                    }
                }
            } else if attemptsLeft > 0 {
                DispatchQueue.global().asyncAfter(deadline: .now() + (attemptsLeft > 76 ? 0.05 : 0.25)) {
                    self.loadAppWithRetry(attemptsLeft: attemptsLeft - 1)
                }
            } else {
                DispatchQueue.main.async {
                    self.startupFailed()
                }
            }
        }
        task.resume()
    }

    func webView(_ view: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if view === webView { startupFailed() }
    }

    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if view === webView { startupFailed() }
    }

    private func startupFailed() {
        guard let cover = launchCover else { return }
        cover.removeFromSuperview()
        launchCover = nil
        let alert = NSAlert()
        alert.messageText = self.label("Vinora could not start.", "Vinora 无法启动。")
        alert.informativeText = self.label("Close other copies of Vinora and reopen the app.", "请关闭其他 Vinora 实例后重新打开。")
        alert.runModal()
    }

    private var useChinese = UserDefaults.standard.string(forKey: "vinora_language") == "zh-CN"

    private func label(_ english: String, _ chinese: String) -> String {
        useChinese ? chinese : english
    }

    private lazy var status = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let defaults = UserDefaults.standard
    private let listening = ListeningState()
    private let popover = NSPopover()
    private var checking = false

    private func statusMenu() {
        listening.chinese = useChinese
        listening.locked = defaults.bool(forKey:"lockSettings")
        listening.daily = !defaults.bool(forKey:"skipUpdates")
        guard popover.contentViewController == nil else { return }
        status.button?.image = NSImage(systemSymbolName:"waveform", accessibilityDescription:"Vinora")
        status.button?.target = self
        status.button?.action = #selector(showListeningPanel)
        popover.behavior = .transient
        let panel = ListeningPanel(player:listening, command:{ [weak self] in self?.control($0) },
            seek:{ [weak self] fraction, generation in
                self?.webView?.callAsyncJavaScript("window.vinoraSeek(fraction, generation)",
                    arguments:["fraction":fraction, "generation":generation], in:nil, in:.page, completionHandler:nil)
            },
            volumeChanged:{ [weak self] value in
                self?.webView?.evaluateJavaScript("window.vinoraVolume?.(\(value))")
            })
        popover.contentViewController = NSHostingController(rootView:panel)
    }

    @objc private func showListeningPanel() {
        guard let button = status.button else { return }
        if popover.isShown { popover.performClose(nil); return }
        popover.contentSize = popover.contentViewController!.view.fittingSize
        popover.show(relativeTo:button.bounds, of:button, preferredEdge:.minY)
    }

    private func control(_ command: String) {
        if command == "daily" { toggleDaily(); return }
        if command == "lock" { popover.performClose(nil); toggleLock(); return }
        if command == "check" { popover.performClose(nil); manualCheck(); return }
        switch command {
        case "releases":
            popover.performClose(nil)
            NSWorkspace.shared.open(URL(string:"https://github.com/rhenium2006-collab/Vinora/releases")!)
            return
        case "about":
            popover.performClose(nil)
            NSApp.activate(ignoringOtherApps:true)
            NSApp.orderFrontStandardAboutPanel(nil)
            return
        case "menuSettings":
            popover.performClose(nil)
            let pane: String
            if #available(macOS 13, *) {
                pane = "com.apple.ControlCenter-Settings.extension"
            } else {
                pane = "com.apple.preference.dock"
            }
            NSWorkspace.shared.open(URL(string:"x-apple.systempreferences:" + pane)!)
            return
        case "quit":
            NSApp.terminate(nil)
            return
        default: break
        }
        if command == "mini" || command == "open" {
            popover.performClose(nil)
            NSApp.activate(ignoringOtherApps:true)
            window.makeKeyAndOrderFront(nil)
            if command == "mini" {
                webView.evaluateJavaScript("""
                (() => {
                  const panel = document.getElementById('now-playing-overlay');
                  if(panel.classList.contains('deck-mini')) return document.getElementById('deck-expand').click();
                  if(panel.classList.contains('hidden')) document.getElementById('btn-open-now-playing').click();
                  if(!panel.dataset.room) document.querySelector('[data-room-choice="vinyl"]').click();
                  document.getElementById('deck-mini').click();
                })()
                """)
            }
        } else {
            guard ["btn-prev", "btn-play", "btn-next"].contains(command) else { return }
            webView.callAsyncJavaScript("document.getElementById(id).click()",
                arguments: ["id": command], in: nil, in: .page) { result in
                if case .failure(let error) = result { NSLog("Transport failed: %@", error.localizedDescription) }
            }
        }
    }

    private func authenticate(_ done: @escaping () -> Void) {
        let context = LAContext()
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason:label("Access Vinora settings","访问 Vinora 设置")) { success, _ in
            if success { DispatchQueue.main.async { done() } }
        }
    }

    @objc private func toggleLock() {
        authenticate {
            self.defaults.set(!self.defaults.bool(forKey:"lockSettings"), forKey:"lockSettings")
            self.statusMenu()
        }
    }

    @objc private func toggleDaily() {
        defaults.set(!defaults.bool(forKey:"skipUpdates"), forKey:"skipUpdates")
        statusMenu()
    }

    @objc private func manualCheck() { checkUpdates(manual:true) }
    private func checkUpdates(manual:Bool = false) {
        let now = Date().timeIntervalSince1970
        guard !checking, manual || (!defaults.bool(forKey:"skipUpdates") && now - defaults.double(forKey:"lastChecked") > 86400) else { return }
        checking = true
        let url = URL(string:"https://api.github.com/repos/rhenium2006-collab/Vinora/releases/latest")!
        URLSession.shared.dataTask(with:URLRequest(url:url, timeoutInterval:12)) { data, _, _ in
            DispatchQueue.main.async {
                self.checking = false
                let alert = NSAlert()
                guard let data = data, let json = try? JSONSerialization.jsonObject(with:data) as? [String:Any],
                      let tag = json["tag_name"] as? String,
                      tag.range(of:"^v?[0-9]+[.][0-9]+[.][0-9]+$", options:.regularExpression) != nil,
                      let current = Bundle.main.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String else {
                    if manual { alert.messageText = self.label("Update check failed","检查更新失败"); alert.runModal() }
                    return
                }
                self.defaults.set(now,forKey:"lastChecked")
                if current.compare(tag.replacingOccurrences(of:"v",with:""), options:.numeric) == .orderedAscending {
                    alert.messageText = self.label("Available on GitHub","GitHub 有新版本") + " · " + tag
                    alert.addButton(withTitle:self.label("View Release","查看版本"))
                    alert.addButton(withTitle:self.label("Later","稍后"))
                    if alert.runModal() == .alertFirstButtonReturn {
                        NSWorkspace.shared.open(URL(string:"https://github.com/rhenium2006-collab/Vinora/releases/latest")!)
                    }
                } else if manual {
                    alert.messageText = self.label("Vinora is up to date","Vinora 已是最新版本")
                    alert.runModal()
                }
            }
        }.resume()
    }

    private func setupMenu() {
        let mainMenu = NSMenu()
        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)

        let appMenu = NSMenu()
        appMenu.addItem(NSMenuItem(title: self.label("About Vinora", "关于 Vinora"), action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: ""))
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(NSMenuItem(title: self.label("Hide Vinora", "隐藏 Vinora"), action: #selector(NSApplication.hide(_:)), keyEquivalent: "h"))
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(NSMenuItem(title: self.label("Quit Vinora", "退出 Vinora"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
        appMenuItem.submenu = appMenu

        let editMenuItem = NSMenuItem()
        mainMenu.addItem(editMenuItem)
        let editMenu = NSMenu(title: self.label("Edit", "编辑"))
        editMenu.addItem(NSMenuItem(title: self.label("Undo", "撤销"), action: Selector(("undo:")), keyEquivalent: "z"))
        editMenu.addItem(NSMenuItem(title: self.label("Redo", "重做"), action: Selector(("redo:")), keyEquivalent: "Z"))
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(NSMenuItem(title: self.label("Cut", "剪切"), action: #selector(NSText.cut(_:)), keyEquivalent: "x"))
        editMenu.addItem(NSMenuItem(title: self.label("Copy", "拷贝"), action: #selector(NSText.copy(_:)), keyEquivalent: "c"))
        editMenu.addItem(NSMenuItem(title: self.label("Paste", "粘贴"), action: #selector(NSText.paste(_:)), keyEquivalent: "v"))
        editMenu.addItem(NSMenuItem(title: self.label("Select All", "全选"), action: #selector(NSText.selectAll(_:)), keyEquivalent: "a"))
        editMenuItem.submenu = editMenu

        NSApp.mainMenu = mainMenu
        statusMenu()
    }

    // MARK: - WKUIDelegate (Support alert / confirm / prompt if ever called)
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: self.label("OK", "好"))
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: self.label("OK", "确定"))
        alert.addButton(withTitle: self.label("Cancel", "取消"))
        alert.beginSheetModal(for: window) { resp in
            completionHandler(resp == .alertFirstButtonReturn)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let alert = NSAlert()
        alert.messageText = prompt
        let input = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24))
        input.stringValue = defaultText ?? ""
        alert.accessoryView = input
        alert.addButton(withTitle: self.label("OK", "确定"))
        alert.addButton(withTitle: self.label("Cancel", "取消"))
        alert.beginSheetModal(for: window) { resp in
            completionHandler(resp == .alertFirstButtonReturn ? input.stringValue : nil)
        }
    }

    // MARK: - Native Bridge (Drag Window + Finder Pickers)
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let dict = message.body as? [String: Any],
              let action = dict["action"] as? String else { return }

        if message.webView === webView, message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == "127.0.0.1" {
            if action == "listeningProgress", let seconds = dict["seconds"] as? Double,
               let duration = dict["duration"] as? Double, let generation = dict["generation"] as? Int {
                listening.timeline = Timeline(seconds:seconds, duration:duration, generation:generation)
                return
            }
            if action == "listeningRoom", let room = dict["room"] as? String {
                listening.room = room
                return
            }
            if action == "listeningState" {
                listening.title = dict["title"] as? String ?? ""
                listening.artist = dict["artist"] as? String ?? ""
                listening.playing = dict["playing"] as? Bool == true
                if !listening.adjusting, let volume = dict["volume"] as? Double {
                    listening.volume = min(1, max(0, volume))
                }
                if dict["clearCover"] as? Bool == true { listening.cover = nil }
                return
            }
            if action == "listeningCover", let encoded = dict["image"] as? String,
               encoded.count < 150000, let data = Data(base64Encoded:encoded) {
                listening.cover = NSImage(data:data)
                return
            }
            if action == "settings" {
                let open = { self.webView.evaluateJavaScript("window.vinoraOpenSettings?.()", completionHandler:nil) }
                if defaults.bool(forKey:"lockSettings") { authenticate(open) } else { open() }
                return
            }
            if action == "homeReady" { checkUpdates() }
        }
        if action == "homeReady", message.webView === webView, message.frameInfo.isMainFrame {
            launchCover?.removeFromSuperview()
            launchCover = nil
            return
        }

        if action == "setLanguage" {
            useChinese = dict["language"] as? String == "zh-CN"
            UserDefaults.standard.set(useChinese ? "zh-CN" : "en", forKey: "vinora_language")
            setupMenu()
            return
        }

        if action == "miniPlayer", message.frameInfo.isMainFrame,
           message.frameInfo.securityOrigin.host == "127.0.0.1" {
            let compact = dict["enabled"] as? Bool == true
            if compact, fullFrame == nil, !window.styleMask.contains(.fullScreen) {
                fullFrame = window.frame
                window.minSize = NSSize(width: 420, height: 340)
                let size = NSSize(width: 520, height: 448)
                window.setFrame(NSRect(x: window.frame.maxX - size.width,
                                       y: window.frame.maxY - size.height,
                                       width: size.width, height: size.height), display: true, animate: true)
                window.level = .floating
            } else if !compact, let previous = fullFrame {
                window.level = .normal
                window.minSize = NSSize(width: 1080, height: 700)
                window.setFrame(previous, display: true, animate: true)
                fullFrame = nil
            }
            return
        }

        if action == "startDrag" {
            DispatchQueue.main.async {
                if let event = NSApp.currentEvent {
                    self.window.performDrag(with: event)
                }
            }
            return
        }

        if action == "toggleFullscreen" {
            DispatchQueue.main.async {
                self.window.toggleFullScreen(nil)
            }
            return
        }

        if action == "openUrl", let urlStr = dict["url"] as? String, let url = URL(string: urlStr) {
            DispatchQueue.main.async {
                NSWorkspace.shared.open(url)
            }
            return
        }

        if action == "loginPlatform", let platform = dict["platform"] as? String {
            DispatchQueue.main.async {
                self.openLoginWindow(platform: platform)
            }
            return
        }

        if action == "pickFolder" {
            DispatchQueue.main.async {
                let panel = NSOpenPanel()
                panel.canChooseFiles = false
                panel.canChooseDirectories = true
                panel.allowsMultipleSelection = false
                panel.prompt = self.label("Choose Music Folder", "选择音乐文件夹")
                panel.beginSheetModal(for: self.window) { response in
                    if response == .OK, let url = panel.url {
                        let escaped = url.path
                            .replacingOccurrences(of: "\\", with: "\\\\")
                            .replacingOccurrences(of: "\"", with: "\\\"")
                        self.webView.evaluateJavaScript("window.onNativeFolderPicked && window.onNativeFolderPicked(\"\(escaped)\");")
                    }
                }
            }
        } else if action == "pickImage" {
            DispatchQueue.main.async {
                let panel = NSOpenPanel()
                panel.canChooseFiles = true
                panel.canChooseDirectories = false
                panel.allowsMultipleSelection = false
                panel.allowedContentTypes = [.jpeg, .png, .webP]
                panel.prompt = self.label("Choose Cover", "选择封面图片")
                panel.beginSheetModal(for: self.window) { response in
                    if response == .OK, let url = panel.url {
                        let escaped = url.path
                            .replacingOccurrences(of: "\\", with: "\\\\")
                            .replacingOccurrences(of: "\"", with: "\\\"")
                        self.webView.evaluateJavaScript("window.onNativeImagePicked && window.onNativeImagePicked(\"\(escaped)\");")
                    }
                }
            }
        } else if action == "pickLrcFile" {
            DispatchQueue.main.async {
                let panel = NSOpenPanel()
                panel.canChooseFiles = true
                panel.canChooseDirectories = false
                panel.allowsMultipleSelection = false
                panel.allowedContentTypes = ["lrc", "txt"].compactMap { UTType(filenameExtension: $0) }
                panel.prompt = self.label("Import LRC", "导入 LRC 歌词")
                panel.beginSheetModal(for: self.window) { response in
                    if response == .OK, let url = panel.url {
                        let escaped = url.path
                            .replacingOccurrences(of: "\\", with: "\\\\")
                            .replacingOccurrences(of: "\"", with: "\\\"")
                        self.webView.evaluateJavaScript("window.onNativeLrcPicked && window.onNativeLrcPicked(\"\(escaped)\");")
                    }
                }
            }
        }
    }

    private func openLoginWindow(platform: String) {
        self.loginPlatform = platform
        let targetURL: String
        let title: String
        if platform == "qq" {
            targetURL = "https://y.qq.com"
            title = self.label("Sign in to QQ Music", "登录 QQ 音乐（登录后点击右上角保存）")
        } else if platform == "bilibili" {
            targetURL = "https://passport.bilibili.com/login"
            title = self.label("Sign in to Bilibili", "登录 Bilibili（登录后点击右上角保存）")
        } else {
            targetURL = "https://music.163.com"
            title = self.label("Sign in to NetEase Music", "登录网易云音乐（登录后点击右上角保存）")
        }

        let lw = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 980, height: 680),
            styleMask: [.titled, .closable, .resizable],
            backing: .buffered,
            defer: false
        )
        lw.title = title
        lw.center()
        lw.isReleasedWhenClosed = false

        let container = NSView(frame: NSRect(x: 0, y: 0, width: 980, height: 680))
        container.autoresizingMask = [.width, .height]

        let topBar = NSView(frame: NSRect(x: 0, y: 636, width: 980, height: 44))
        topBar.autoresizingMask = [.width, .minYMargin]

        let hint = NSTextField(labelWithString: self.label("Sign in, then select Save Session.", "请完成扫码或账号登录，然后点击右侧「保存登录状态」"))
        hint.frame = NSRect(x: 16, y: 12, width: 520, height: 20)
        hint.textColor = .secondaryLabelColor
        topBar.addSubview(hint)

        let saveBtn = NSButton(title: self.label("Save Session", "保存登录状态"), target: self, action: #selector(syncAndCloseLoginWindow))
        saveBtn.bezelStyle = .rounded
        saveBtn.keyEquivalent = "\r"
        saveBtn.frame = NSRect(x: 830, y: 8, width: 134, height: 28)
        saveBtn.autoresizingMask = [.minXMargin]
        topBar.addSubview(saveBtn)

        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = WKWebsiteDataStore.default()
        let lwb = WKWebView(frame: NSRect(x: 0, y: 0, width: 980, height: 636), configuration: cfg)
        lwb.customUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        lwb.autoresizingMask = [.width, .height]
        if let url = URL(string: targetURL) {
            lwb.load(URLRequest(url: url))
        }

        container.addSubview(lwb)
        container.addSubview(topBar)
        lw.contentView = container
        self.loginWindow = lw
        self.loginWebView = lwb
        lw.makeKeyAndOrderFront(nil)
    }

    @objc private func syncAndCloseLoginWindow() {
        let platform = self.loginPlatform
        let domainKey = (platform == "qq") ? "qq.com" : (platform == "bilibili" ? "bilibili.com" : "163.com")
        WKWebsiteDataStore.default().httpCookieStore.getAllCookies { cookies in
            let matched = cookies.filter { $0.domain.contains(domainKey) }
            let cookieStr = matched.map { "\($0.name)=\($0.value)" }.joined(separator: "; ")
            let escaped = cookieStr
                .replacingOccurrences(of: "\\", with: "\\\\")
                .replacingOccurrences(of: "\"", with: "\\\"")
            DispatchQueue.main.async {
                self.webView.evaluateJavaScript("window.onNativePlatformLogin && window.onNativePlatformLogin(\"\(platform)\", \"\(escaped)\");")
                self.loginWindow?.close()
                self.loginWindow = nil
                self.loginWebView = nil
            }
        }
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
