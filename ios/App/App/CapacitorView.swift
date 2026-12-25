import AVFoundation
import Capacitor
import SwiftUI
import UIKit
import WebKit

// Flag Pop's native shell. The game itself is the web build in App/public (npm run ios:sync); this file holds the
// little the web side can't do on its own. Kept in this file (part of the Xcode target from the template) so the
// project file needs no edits. See docs/ios.md.

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        GameViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// The game's web view controller.
class GameViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(GameShellPlugin())
        // Tells the game, before its first line runs, whether the player already had music or a podcast playing as
        // the app opened. The game then plays over it ("ambient") instead of stopping it ("playback"); src/audio.ts.
        let otherAudio = AVAudioSession.sharedInstance().isOtherAudioPlaying
        let script = WKUserScript(
            source: "window.__fcOtherAudio = \(otherAudio ? "true" : "false");",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        webView?.configuration.userContentController.addUserScript(script)
        // The game is drawn edge to edge; no bounce, no zoom, no link previews.
        webView?.scrollView.bounces = false
        webView?.scrollView.contentInsetAdjustmentBehavior = .never
        webView?.isOpaque = false
        // Matches the page's sky so a cold start never flashes white.
        let sky = UIColor(red: 0x7c / 255.0, green: 0xc4 / 255.0, blue: 0xf2 / 255.0, alpha: 1)
        webView?.backgroundColor = sky
        view.backgroundColor = sky
    }

    /// Opens the way the player last played: sideways, or also upright if DS mode was on. Read from the native save
    /// backup (src/nativesave.ts keeps flagcatch.settings in Capacitor Preferences, i.e. UserDefaults), so the app
    /// never opens upright onto the rotate prompt before the game has started.
    override func setScreenOrientationDefaults() {
        super.setScreenOrientationDefaults()
        if UIDevice.current.userInterfaceIdiom == .pad { return }
        var upright = false
        if let json = UserDefaults.standard.string(forKey: "CapacitorStorage.flagcatch.settings"),
           let data = json.data(using: .utf8),
           let settings = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            upright = settings["dsMode"] as? Bool ?? false
        }
        supportedOrientations = Self.orientations(upright: upright)
    }

    static func orientations(upright: Bool) -> [Int] {
        upright
            ? [UIInterfaceOrientation.portrait.rawValue, UIInterfaceOrientation.landscapeLeft.rawValue, UIInterfaceOrientation.landscapeRight.rawValue]
            : [UIInterfaceOrientation.landscapeLeft.rawValue, UIInterfaceOrientation.landscapeRight.rawValue]
    }

    /// Landscape both ways while playing sideways; DS (upright) mode adds portrait. Set by the game (GameShell.hold).
    func hold(upright: Bool) {
        if UIDevice.current.userInterfaceIdiom == .pad { return }
        supportedOrientations = Self.orientations(upright: upright)
        guard let scene = view.window?.windowScene else { return }
        scene.keyWindow?.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
        setNeedsUpdateOfSupportedInterfaceOrientations()
        if !upright {
            // Turns the screen now if the phone is held upright, instead of waiting for the next tilt.
            scene.requestGeometryUpdate(.iOS(interfaceOrientations: .landscape)) { _ in }
        }
    }
}

/// The game's own small native plugin, "GameShell" on the web side (src/appshell.ts).
@objc(GameShellPlugin)
public class GameShellPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "GameShellPlugin"
    public let jsName = "GameShell"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "hold", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "power", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(powerChanged),
            name: Notification.Name.NSProcessInfoPowerStateDidChange,
            object: nil
        )
    }

    /// { upright: Bool }: which way the screen may turn (see GameViewController.hold).
    @objc func hold(_ call: CAPPluginCall) {
        let upright = call.getBool("upright") ?? false
        DispatchQueue.main.async {
            (self.bridge?.viewController as? GameViewController)?.hold(upright: upright)
            call.resolve()
        }
    }

    /// { lowPower: Bool }: iOS Low Power Mode, so the game can start this visit at 30 fps.
    @objc func power(_ call: CAPPluginCall) {
        call.resolve(["lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled])
    }

    @objc private func powerChanged() {
        notifyListeners("power", data: ["lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled])
    }
}
