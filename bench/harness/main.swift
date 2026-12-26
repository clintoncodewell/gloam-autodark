// Dark-mode extension bench host: one process = one page load.
// usage: bench-host job.json   |   bench-host diff a.png b.png
import AppKit
import WebKit
import Darwin

struct Job: Decodable {
    let url: String
    let mode: String            // flash | settle | cost
    let extensionPath: String?
    let appearance: String      // dark | light
    let appliedSelector: String?
    let ranSelector: String?
    let frames: Bool?
    let out: String             // result JSON
    let screenshot: String?
}

let viewW = 1440.0, viewH = 900.0

// MARK: pixels
func rgba(_ img: CGImage, _ w: Int, _ h: Int) -> [UInt8] {
    var buf = [UInt8](repeating: 0, count: w * h * 4)
    buf.withUnsafeMutableBytes { p in
        let ctx = CGContext(data: p.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
    }
    return buf // row 0 = top of image
}
let linear: [Double] = (0..<256).map { let c = Double($0) / 255; return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
func lum(_ b: [UInt8], _ i: Int) -> Double { 0.2126 * linear[Int(b[i])] + 0.7152 * linear[Int(b[i+1])] + 0.0722 * linear[Int(b[i+2])] }
func savePNG(_ img: CGImage, _ w: Int, _ h: Int, _ path: String) {
    var buf = rgba(img, w, h)
    buf.withUnsafeMutableBytes { p in
        let ctx = CGContext(data: p.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        let rep = NSBitmapImageRep(cgImage: ctx.makeImage()!)
        try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: path))
    }
}

let argv = CommandLine.arguments
if argv.count == 4 && argv[1] == "diff" {
    let imgs = argv[2...3].compactMap { NSImage(contentsOfFile: $0)?.cgImage(forProposedRect: nil, context: nil, hints: nil) }
    guard imgs.count == 2 else { exit(1) }
    let a = rgba(imgs[0], 720, 450), b = rgba(imgs[1], 720, 450)
    var sum = 0
    for i in stride(from: 0, to: a.count, by: 4) { for c in 0..<3 { sum += abs(Int(a[i+c]) - Int(b[i+c])) } }
    print(Double(sum) / Double(720 * 450 * 3))
    exit(0)
}

let job = try JSONDecoder().decode(Job.self, from: Data(contentsOf: URL(fileURLWithPath: argv[1])))

// MARK: process stats
var tb = mach_timebase_info_data_t()
mach_timebase_info(&tb)
func usage(_ pid: pid_t) -> (cpu: Double, footprint: UInt64, peak: UInt64)? {
    var info = rusage_info_v4()
    let r = withUnsafeMutablePointer(to: &info) {
        $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(pid, RUSAGE_INFO_V4, $0) }
    }
    if r != 0 { return nil }
    let secs = Double(info.ri_user_time + info.ri_system_time) * Double(tb.numer) / Double(tb.denom) / 1e9
    return (secs, info.ri_phys_footprint, info.ri_lifetime_max_phys_footprint)
}

// Runs in an isolated world at document start: records when the engine first shows up.
let observerJS = """
(() => {
  const ran = RAN, applied = APPLIED, b = window.__bench = {ran: null, applied: null, frames: []};
  const check = () => {
    try {
      if (b.ran === null && document.querySelector(ran)) b.ran = performance.now();
      if (b.applied === null && document.querySelector(applied)) b.applied = performance.now();
    } catch (e) {}
    if (b.ran !== null && b.applied !== null) mo.disconnect();
  };
  const mo = new MutationObserver(() => { watchHead(); check(); });
  let head = null;
  const watchHead = () => { if (!head && document.head) { head = document.head; mo.observe(head, {childList: true}); } };
  const start = () => {
    if (!document.documentElement) return setTimeout(start, 0);
    mo.observe(document.documentElement, {childList: true, attributes: true});
    watchHead(); check();
  };
  start();
  if (FRAMES) { let last = performance.now(); const tick = t => { b.frames.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
})();
"""

let stateJS = """
const nav = performance.getEntriesByType('navigation')[0] || {};
const b = window.__bench || {};
const f = (b.frames || []).slice(1).sort((x, y) => x - y);
const q = p => f.length ? f[Math.min(f.length - 1, Math.floor(f.length * p))] : null;
return {
  dclMs: nav.domContentLoadedEventEnd || null, loadMs: nav.loadEventEnd || null,
  engineRanMs: b.ran ?? null, engineAppliedMs: b.applied ?? null,
  appliedNow: !!document.querySelector(APPLIED),
  darkSchemeQuery: matchMedia('(prefers-color-scheme: dark)').matches,
  visibility: document.visibilityState, title: document.title, textLength: (document.body?.innerText || '').length,
  frames: f.length ? {count: f.length, p50: q(.5), p95: q(.95), max: f[f.length - 1], over50ms: f.filter(x => x > 50).length} : null
};
"""

// Contrast + image rects, evaluated in the isolated world.
let probeJS = """
const maxY = 900 * 3, vw = innerWidth, vh = innerHeight;
const cv = document.createElement('canvas'); cv.width = cv.height = 1;
const cx = cv.getContext('2d', {willReadFrequently: true});
const cache = new Map();
const rgb = s => {
  let v = cache.get(s);
  if (!v) { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data; v = [d[0], d[1], d[2], d[3] / 255]; cache.set(s, v); }
  return v;
};
const lin = c => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
const L = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
const over = (top, bot) => [0, 1, 2].map(i => top[i] * top[3] + bot[i] * (1 - top[3]));
const parent = n => n.assignedSlot || n.parentElement || (n.getRootNode() instanceof ShadowRoot ? n.getRootNode().host : null);
const contains = (a, n) => { for (; n; n = parent(n)) if (n === a) return true; return false; };

const roots = [document];
for (let i = 0; i < roots.length; i++) for (const e of roots[i].querySelectorAll('*')) if (e.shadowRoot) roots.push(e.shadowRoot);
const media = [];
for (const r of roots) for (const e of r.querySelectorAll('img,video,canvas,picture,svg')) {
  const b = e.getBoundingClientRect();
  if (b.width > 1 && b.height > 1 && getComputedStyle(e).visibility === 'visible') media.push({e, b, svg: e.localName === 'svg'});
}
const big = media.filter(m => !m.svg && m.b.width >= 24 && m.b.height >= 16 && m.e.checkVisibility({opacityProperty: true}));

const scheme = getComputedStyle(document.documentElement).colorScheme;
const darkCanvas = scheme.includes('dark') && (!scheme.includes('light') || matchMedia('(prefers-color-scheme: dark)').matches);
const base = darkCanvas ? [30, 30, 30] : [255, 255, 255];

const selector = e => {
  const parts = [];
  for (; e && parts.length < 4; e = parent(e)) {
    if (e.id) { parts.unshift(e.localName + '#' + e.id); break; }
    const c = typeof e.className === 'string' ? e.className.trim().split(/\\s+/).filter(Boolean).slice(0, 2) : [];
    parts.unshift(e.localName + c.map(x => '.' + x).join(''));
  }
  return parts.join(' > ');
};
const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

let n = 0, low = 0, invisible = 0, skippedImage = 0, skippedSvg = 0;
const worst = [];
const range = document.createRange();
for (const root of roots) {
  const walker = document.createTreeWalker(root === document ? (document.body || document.documentElement) : root, NodeFilter.SHOW_TEXT);
  for (let t; (t = walker.nextNode());) {
    if (n >= 6000) break;
    const el = t.parentElement;
    if (!el || !t.data.trim() || /^(script|style|noscript|template|option|title)$/.test(el.localName)) continue;
    if (!el.checkVisibility({visibilityProperty: true, opacityProperty: true})) continue;
    range.selectNodeContents(t);
    const r = range.getClientRects()[0];
    if (!r || r.width < 2 || r.height < 4) continue;
    if (r.top + scrollY >= maxY || r.bottom + scrollY <= 0 || r.right <= 0 || r.left >= vw) continue;
    if (el.ownerSVGElement) { skippedSvg++; continue; }
    const px = r.left + r.width / 2, py = r.top + r.height / 2;
    const style = getComputedStyle(el);
    const layers = [];
    let image = false, opaque = false, opacity = 1, clipped = false;
    for (let a = el; a; a = parent(a)) {
      const s = getComputedStyle(a);
      opacity *= parseFloat(s.opacity);
      // screen-reader-only / collapsed containers
      if (a !== document.body && a !== document.documentElement && s.overflow !== 'visible' && s.display !== 'contents') {
        const b = a.getBoundingClientRect();
        if (b.width <= 2 || b.height <= 2) clipped = true;
      }
      if (opaque || image) continue;
      if (s.backgroundImage !== 'none' && s.webkitBackgroundClip !== 'text') { image = true; continue; }
      if (big.some(m => px >= m.b.left && px <= m.b.right && py >= m.b.top && py <= m.b.bottom && contains(a, m.e) && !contains(el, m.e))) { image = true; continue; }
      const c = rgb(s.backgroundColor);
      if (c[3] > 0) { layers.push(c); if (c[3] >= .999) opaque = true; }
    }
    if (clipped) continue;
    if (image) { skippedImage++; continue; }
    let bg = base;
    for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
    const fc = rgb(style.webkitTextFillColor || style.color);
    const fg = over([fc[0], fc[1], fc[2], fc[3] * opacity], bg);
    const l1 = L(fg), l2 = L(bg), ratio = (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05);
    const size = parseFloat(style.fontSize), large = size >= 24 || (size >= 18.66 && parseInt(style.fontWeight) >= 700);
    n++;
    if (ratio < (large ? 3 : 4.5)) low++;
    if (ratio < 1.5) invisible++;
    worst.push({ratio: Math.round(ratio * 100) / 100, fg: hex(fg), bg: hex(bg), el, text: t.data.trim().slice(0, 40)});
    if (worst.length > 200) { worst.sort((a, b) => a.ratio - b.ratio); worst.length = 10; }
  }
}
worst.sort((a, b) => a.ratio - b.ratio);
return {
  contrast: {nodes: n, low, invisible, skippedImage, skippedSvg,
    worst: worst.slice(0, 10).map(w => ({ratio: w.ratio, fg: w.fg, bg: w.bg, selector: selector(w.el), text: w.text}))},
  mediaRects: media.filter(m => m.b.bottom > 0 && m.b.top < vh && m.b.right > 0 && m.b.left < vw).map(m => [m.b.left, m.b.top, m.b.width, m.b.height])
};
"""

final class Tab: NSObject, WKWebExtensionTab {
    weak var webView: WKWebView?
    weak var win: Win?
    func webView(for context: WKWebExtensionContext) -> WKWebView? { webView }
    func window(for context: WKWebExtensionContext) -> (any WKWebExtensionWindow)? { win }
    func url(for context: WKWebExtensionContext) -> URL? { webView?.url }
    func title(for context: WKWebExtensionContext) -> String? { webView?.title }
    func indexInWindow(for context: WKWebExtensionContext) -> Int { 0 }
    func isSelected(for context: WKWebExtensionContext) -> Bool { true }
    func isLoadingComplete(for context: WKWebExtensionContext) -> Bool { !(webView?.isLoading ?? true) }
    func size(for context: WKWebExtensionContext) -> CGSize { CGSize(width: viewW, height: viewH) }
}
final class Win: NSObject, WKWebExtensionWindow {
    var tab: Tab?
    func tabs(for context: WKWebExtensionContext) -> [any WKWebExtensionTab] { tab.map { [$0] } ?? [] }
    func activeTab(for context: WKWebExtensionContext) -> (any WKWebExtensionTab)? { tab }
    func windowType(for context: WKWebExtensionContext) -> WKWebExtension.WindowType { .normal }
    func windowState(for context: WKWebExtensionContext) -> WKWebExtension.WindowState { .normal }
    func isPrivate(for context: WKWebExtensionContext) -> Bool { false }
    func frame(for context: WKWebExtensionContext) -> CGRect { CGRect(x: 0, y: 0, width: viewW, height: viewH) }
    func screenFrame(for context: WKWebExtensionContext) -> CGRect { NSScreen.main?.frame ?? .zero }
}

@MainActor
final class Bench: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKWebExtensionControllerDelegate {
    var result: [String: Any] = ["url": job.url, "mode": job.mode]
    var window: NSWindow!
    var webView: WKWebView!
    var controller: WKWebExtensionController?
    var context: WKWebExtensionContext?
    let win = Win(), tab = Tab()
    var committed = false, finished = false
    var navError: String?

    func finish(_ error: String? = nil) {
        if let e = error { result["error"] = e }
        if let e = navError { result["navError"] = e }
        if let c = context, !c.errors.isEmpty { result["extensionErrors"] = c.errors.map { $0.localizedDescription } }
        let data = try! JSONSerialization.data(withJSONObject: result, options: [.prettyPrinted, .sortedKeys])
        try! data.write(to: URL(fileURLWithPath: job.out))
        exit(error == nil ? 0 : 2)
    }

    func applicationDidFinishLaunching(_ n: Notification) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 37) { self.finish("watchdog") }
        Task { @MainActor in
            do { try await self.run(); self.finish() } catch { self.finish("\(error)") }
        }
    }

    // The extension may not open tabs or windows (Dark Reader opens its help page on install).
    func webExtensionController(_ c: WKWebExtensionController, openWindowsFor ctx: WKWebExtensionContext) -> [any WKWebExtensionWindow] { [win] }
    func webExtensionController(_ c: WKWebExtensionController, focusedWindowFor ctx: WKWebExtensionContext) -> (any WKWebExtensionWindow)? { win }
    func webExtensionController(_ c: WKWebExtensionController, openNewTabUsing cfg: WKWebExtension.TabConfiguration, for ctx: WKWebExtensionContext, completionHandler: @escaping ((any WKWebExtensionTab)?, (any Error)?) -> Void) {
        result["blockedNewTab"] = cfg.url?.absoluteString ?? ""
        completionHandler(nil, NSError(domain: "bench", code: 1))
    }

    func sleep(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }

    func loadExtension(_ store: WKWebsiteDataStore) async throws {
        guard let path = job.extensionPath else { return }
        let ext = try await WKWebExtension(resourceBaseURL: URL(fileURLWithPath: path, isDirectory: true))
        let ctx = WKWebExtensionContext(for: ext)
        for p in ext.requestedPermissions { ctx.setPermissionStatus(.grantedExplicitly, for: p) }
        for m in ext.allRequestedMatchPatterns { ctx.setPermissionStatus(.grantedExplicitly, for: m) }
        ctx.setPermissionStatus(.grantedExplicitly, for: WKWebExtension.MatchPattern.allURLs())
        ctx.hasAccessToPrivateData = true
        let cfg = WKWebExtensionController.Configuration.nonPersistent()
        cfg.defaultWebsiteDataStore = store
        let c = WKWebExtensionController(configuration: cfg)
        c.delegate = self
        try c.load(ctx)
        controller = c; context = ctx
        result["extension"] = ["name": ext.displayName ?? "", "version": ext.version ?? "", "parseErrors": ext.errors.map { $0.localizedDescription }]
        if ext.hasBackgroundContent { try await ctx.loadBackgroundContent() }
    }

    func run() async throws {
        let store = WKWebsiteDataStore.nonPersistent()
        try await loadExtension(store)
        // let the background read its settings and site configs (same wait for the control)
        await sleep(1.5)

        let appearance = NSAppearance(named: job.appearance == "light" ? .aqua : .darkAqua)
        NSApp.appearance = appearance
        let conf = WKWebViewConfiguration()
        conf.websiteDataStore = store
        conf.webExtensionController = controller
        conf.mediaTypesRequiringUserActionForPlayback = .all
        let world = WKContentWorld.world(name: "bench")
        let quote = { (s: String) in String(data: try! JSONSerialization.data(withJSONObject: [s]), encoding: .utf8)!.dropFirst().dropLast() }
        let applied = String(quote(job.appliedSelector ?? "html[data-bench-none]"))
        let ran = String(quote(job.ranSelector ?? "html[data-bench-none]"))
        conf.userContentController.addUserScript(WKUserScript(
            source: observerJS.replacingOccurrences(of: "RAN", with: ran).replacingOccurrences(of: "APPLIED", with: applied)
                .replacingOccurrences(of: "FRAMES", with: (job.frames == true && job.mode == "cost") ? "true" : "false"),
            injectionTime: .atDocumentStart, forMainFrameOnly: true, in: world))

        let rect = NSRect(x: 0, y: 0, width: viewW, height: viewH)
        webView = WKWebView(frame: rect, configuration: conf)
        webView.customUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15"
        webView.setValue(false, forKey: "windowOcclusionDetectionEnabled")
        webView.appearance = appearance
        webView.navigationDelegate = self
        // Entirely off every screen: never visible, never focused.
        window = NSWindow(contentRect: NSRect(x: -20000, y: -20000, width: viewW, height: viewH), styleMask: [.borderless], backing: .buffered, defer: false)
        window.appearance = appearance
        window.ignoresMouseEvents = true
        window.collectionBehavior = [.ignoresCycle, .stationary, .canJoinAllSpaces]
        window.contentView = webView
        window.orderBack(nil)
        if let c = controller {
            tab.webView = webView; tab.win = win; win.tab = tab
            c.didOpenWindow(win); c.didFocusWindow(win); c.didOpenTab(tab)
            c.didActivateTab(tab, previousActiveTab: nil); c.didSelectTabs([tab])
        }

        let start = Date()
        webView.load(URLRequest(url: URL(string: job.url)!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30))

        switch job.mode {
        case "flash": await flash(start)
        case "cost":
            var peak: UInt64 = 0
            while Date().timeIntervalSince(start) < 10 {
                await sleep(0.1)
                if let u = usage(webPID()) { peak = max(peak, u.footprint) }
            }
            // whole life of the page's process, so process start-up is counted the same way in every config
            if let u = usage(webPID()) {
                result["cpuSeconds"] = u.cpu
                result["peakFootprintMB"] = Double(max(peak, u.peak)) / 1048576
            }
        default:
            while !finished && Date().timeIntervalSince(start) < 20 { await sleep(0.1) }
            result["loadFinished"] = finished
            await sleep(4)
        }

        result["page"] = try await webView.callAsyncJavaScript(stateJS.replacingOccurrences(of: "APPLIED", with: applied), arguments: [:], in: nil, contentWorld: world)

        if job.mode == "settle" {
            let img = try await snapshot(width: viewW)
            if let p = job.screenshot { savePNG(img, Int(viewW), Int(viewH), p) }
            let probe = try await webView.callAsyncJavaScript(probeJS, arguments: [:], in: nil, contentWorld: world) as? [String: Any] ?? [:]
            result["contrast"] = probe["contrast"]
            let w = Int(viewW), h = Int(viewH), px = rgba(img, w, h)
            var mask = [Bool](repeating: false, count: w * h)
            for r in probe["mediaRects"] as? [[Double]] ?? [] {
                let x0 = max(0, Int(r[0])), x1 = min(w, Int((r[0] + r[2]).rounded(.up)))
                let y0 = max(0, Int(r[1])), y1 = min(h, Int((r[1] + r[3]).rounded(.up)))
                if x0 < x1 && y0 < y1 { for y in y0..<y1 { for x in x0..<x1 { mask[y * w + x] = true } } }
            }
            var light = 0, total = 0.0
            for i in 0..<(w * h) {
                let l = lum(px, i * 4); total += l
                if !mask[i] && l > 0.75 { light += 1 }
            }
            result["leftoverLightPct"] = 100 * Double(light) / Double(w * h)
            result["meanLuminance"] = total / Double(w * h)
        }
    }

    func flash(_ start: Date) async {
        while !committed && navError == nil && Date().timeIntervalSince(start) < 25 { await sleep(0.001) }
        let t0 = Date()
        var frames: [[Double]] = []
        var loadedAt: Date?
        while Date().timeIntervalSince(t0) < 10 {
            let asked = Date().timeIntervalSince(t0) * 1000
            if let img = try? await snapshot(width: 160) {
                let px = rgba(img, 160, 100)
                var total = 0.0
                for i in 0..<16000 { total += lum(px, i * 4) }
                frames.append([(asked * 10).rounded() / 10, (total / 16000 * 1000).rounded() / 1000])
            }
            if finished && loadedAt == nil { loadedAt = Date() }
            if let l = loadedAt, Date().timeIntervalSince(l) > 2 { break }
            await sleep(0.008)
        }
        result["timeline"] = frames
        result["commitMs"] = t0.timeIntervalSince(start) * 1000
        guard frames.count > 1, let last = frames.last?[1] else { return }
        var settled = frames.count - 1
        while settled > 0 && abs(frames[settled - 1][1] - last) <= 0.03 { settled -= 1 }
        var ms = 0.0, maxL = 0.0, allMs = 0.0
        var gaps: [Double] = []
        for i in 0..<(frames.count - 1) {
            let d = frames[i + 1][0] - frames[i][0]; gaps.append(d)
            if frames[i][1] > 0.5 {
                allMs += d
                if i < settled { ms += d; maxL = max(maxL, frames[i][1]) }
            }
        }
        gaps.sort()
        result["flashMs"] = ms; result["flashMaxLum"] = maxL; result["lightMsIncludingSettled"] = allMs
        result["settledLum"] = last
        result["sampleIntervalMs"] = ["median": gaps[gaps.count / 2], "p95": gaps[Int(Double(gaps.count) * 0.95)], "max": gaps.last!]
    }

    func snapshot(width: Double) async throws -> CGImage {
        let c = WKSnapshotConfiguration()
        c.snapshotWidth = NSNumber(value: width)
        c.afterScreenUpdates = false
        let img = try await webView.takeSnapshot(configuration: c)
        guard let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { throw NSError(domain: "bench", code: 2) }
        return cg
    }

    func webPID() -> pid_t { (webView.value(forKey: "_webProcessIdentifier") as? NSNumber)?.int32Value ?? 0 }

    func webView(_ w: WKWebView, didCommit n: WKNavigation!) { committed = true }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { finished = true }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { navError = e.localizedDescription; finished = true }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { navError = e.localizedDescription }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { finish("web content process terminated") }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    _ = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "bench")
    let bench = Bench()
    app.delegate = bench
    withExtendedLifetime(bench) { app.run() }
}
