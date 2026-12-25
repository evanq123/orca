import XCTest

final class KB: XCTestCase {
  var app = XCUIApplication(bundleIdentifier: "com.stably.orca.mobile")
  let sb = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  let env = ProcessInfo.processInfo.environment
  var variant: String { env["VARIANT"] ?? "x" }
  var step = 0
  var tag = ""
  let started = Date()

  func log(_ s: String) { print("KB: \(ISO8601DateFormatter().string(from: Date())) \(s)") }
  func shot(_ name: String) {
    step += 1
    let file = "/tmp/kb-out/\(variant)-\(tag)\(String(format: "%02d", step))-\(name).png"
    try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: file))
  }
  func dump(_ a: XCUIApplication, _ name: String) {
    try? a.debugDescription.write(toFile: "/tmp/kb-out/\(variant)-\(tag)\(name).txt", atomically: true, encoding: .utf8)
  }
  func wait(_ s: Double) { Thread.sleep(forTimeInterval: s) }
  func inApp(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
    app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
  }

  func testSettings() {
    continueAfterFailure = true
    let s = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
    s.launch(); wait(2)
    let row = s.staticTexts["Multitasking & Gestures"].firstMatch
    if row.waitForExistence(timeout: 10) { row.tap(); wait(2) }
    let w = s.staticTexts["Windowed Apps"].firstMatch
    if w.waitForExistence(timeout: 5) { w.tap(); wait(1) }
    shot("windowed"); s.terminate()
  }

  func testPair() {
    continueAfterFailure = true
    app.launch(); wait(6)
    app.open(URL(string: env["PAIR"]!)!); wait(4)
    let pair = app.buttons["Pair"].firstMatch
    if pair.waitForExistence(timeout: 15) { pair.tap() }
    for label in ["Use chat", "Skip notifications for now"] {
      let b = app.buttons[label].firstMatch
      if b.waitForExistence(timeout: 30) { tapIn(b); wait(2) }
    }
    wait(4); shot("paired"); dump(app, "paired")
  }

  /// XCUITest reports a windowed iPad app at (0, 0), so find it on screen: its page is neutral and light, the wallpaper is not.
  func origin() -> CGPoint {
    let f = app.frame
    if UIDevice.current.userInterfaceIdiom == .phone || (f.width > 830 && f.height > 1200) { return .zero }
    guard let cg = XCUIScreen.main.screenshot().image.cgImage, let data = cg.dataProvider?.data, let p = CFDataGetBytePtr(data) else { return .zero }
    let k = cg.width / 834, bpp = cg.bitsPerPixel / 8
    func light(_ x: Int, _ y: Int) -> Bool {
      let o = y * k * cg.bytesPerRow + x * k * bpp; let r = Int(p[o]), g = Int(p[o + 1]), b = Int(p[o + 2])
      return min(r, g, b) > 236 && max(r, g, b) - min(r, g, b) < 5
    }
    var y = 0; while y < 1200 && !(0..<14).allSatisfy({ light(417, min(1209, y + $0)) }) { y += 1 }
    var x = 0; while x < 800 && !(0..<14).allSatisfy({ light(min(833, x + $0), min(1209, y + 60)) }) { x += 1 }
    return CGPoint(x: x, y: y)
  }
  func drag(_ p: [[Double]]) { var e: NSError?; if !DZDrag(p.map { $0.map { NSNumber(value: $0) } }, &e) { log("drag failed \(String(describing: e))") } }
  func tapAt(_ x: Double, _ y: Double) { drag([[x, y, 0], [x, y, 0.06]]) }
  func tapIn(_ e: XCUIElement) { let f = e.frame; tapAt(f.midX, f.midY) }
  func slide(_ a: CGPoint, _ b: CGPoint) { drag([[a.x, a.y, 0], [a.x, a.y, 0.5], [b.x, b.y, 1.3], [b.x, b.y, 1.7]]); wait(1.5) }
  func resize(_ w: CGFloat, _ h: CGFloat) {
    for _ in 0..<5 {
      let f = app.frame; if abs(f.width - w) < 25 && abs(f.height - h) < 25 { break }
      let o = origin(), c = CGPoint(x: min(831, o.x + f.width - 4), y: min(1207, o.y + f.height - 4))
      slide(c, CGPoint(x: min(831, c.x + (w - f.width) / 2), y: min(1207, c.y + (h - f.height) / 2)))
    }
  }
  func move(_ dy: CGFloat) {
    let o = origin(), a = CGPoint(x: o.x + app.frame.width / 2, y: o.y + 12)
    slide(a, CGPoint(x: a.x, y: max(44, a.y + dy)))
  }
  func state(_ name: String, _ field: XCUIElement) {
    let origin = self.origin()
    let kb = sb.keyboards.firstMatch, akb = app.keyboards.firstMatch
    log("\(tag)\(name) window=\(app.frame.size) origin=\(origin) field=\(field.exists ? "\(field.frame)" : "none") gapBelow=\(field.exists ? origin.y + app.frame.height - field.frame.maxY : -1) keyboard=\(akb.exists ? "\(akb.frame)" : kb.exists ? "sb \(kb.frame)" : "none")")
    shot(name)
  }

  /// The issue's steps on one text field, then the window moves and closes a resize alone doesn't cover.
  func scenario(_ field: XCUIElement, close: () -> Void) {
    resize(790, 640); move(-600); state("a-small-at-top", field)
    guard field.exists else { dump(app, "nofield"); return }
    tapIn(field); wait(2); state("b-keyboard-outside", field); dump(app, "keyboard")
    move(330); state("c-moved-down-over-keyboard", field)
    move(-600); state("d-moved-back-up", field)
    let hide = [app.keyboards.buttons["Hide keyboard"].firstMatch, sb.keyboards.buttons["Hide keyboard"].firstMatch,
      app.buttons["Hide keyboard"].firstMatch, app.keyboards.buttons["dismiss"].firstMatch].first { $0.exists }
    log("hide key \(hide != nil)")
    if hide != nil && tag == "home-" { tapAt(805, 1172) }; wait(2); state("e-hidden-by-key", field)
    resize(790, 1000); state("f-grown-after-hide", field)
    tapIn(field); wait(2); state("g-keyboard-overlaps", field)
    resize(790, 640); state("h-shrunk-with-keyboard", field)
    close(); wait(2); state("i-closed", field)
  }

  func testProbe() {
    continueAfterFailure = true; tag = "probe-"
    app = XCUIApplication(bundleIdentifier: "dev.kb.host"); app.launch(); wait(2)
    let f = app.textFields.firstMatch
    for (n, w, h) in [("full", 0, 0), ("small", 700, 560)] {
      if w > 0 { resize(CGFloat(w), CGFloat(h)); move(-600) }
      tapIn(f); wait(3); state("\(n)-open", f)
      let hide = app.keyboards.buttons["Hide keyboard"].firstMatch
      log("hide key \(hide.exists)"); if hide.exists { tapIn(hide) }; wait(4); state("\(n)-hidden", f)
      tapIn(f); wait(3); state("\(n)-again", f)
      let hide2 = app.keyboards.buttons["Hide keyboard"].firstMatch; if hide2.exists { tapIn(hide2) }; wait(3)
    }
  }

  func testRestore() {
    continueAfterFailure = true; tag = "restore-"
    openChat(); move(-600); resize(790, 640)
    let f = app.webViews.textFields.firstMatch
    tapIn(f); wait(2.5); state("search", f); tapAt(373, 646); wait(2.5); state("full-keyboard", f)
    // The composer first shows the pill too when the keyboard is still minimized.
    let c = app.buttons["Close search"].firstMatch; if c.exists { tapIn(c); wait(1) }
    let m = app.webViews.textViews.firstMatch; tapIn(m); wait(2.5); state("composer", m); dump(app, "composer")
  }

  func testHome() {
    continueAfterFailure = true; tag = "home-"
    app.launch(); wait(6)
    for l in ["Use chat", "Skip notifications for now"] { let b = app.buttons[l].firstMatch; if b.waitForExistence(timeout: 4) { tapIn(b); wait(3) } }
    let tab = app.buttons["Sessions"].firstMatch
    if tab.waitForExistence(timeout: 10) { tapIn(tab) }
    wait(3); shot("start"); dump(app, "start")
    scenario(app.textFields.firstMatch) {
      let c = app.buttons["Close search"].firstMatch; if c.exists { tapIn(c) }
    }
  }

  func openChat() {
    app.launch(); wait(6)
    for l in ["Use chat", "Skip notifications for now"] { let b = app.buttons[l].firstMatch; if b.waitForExistence(timeout: 4) { tapIn(b); wait(3) } }
    let pc = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Open '")).firstMatch
    if pc.waitForExistence(timeout: 20) { tapIn(pc) }
    let row = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] 'chat-demo'")).firstMatch
    log("row \(row.waitForExistence(timeout: 60))"); wait(3); shot("computer"); dump(app, "computer")
    if UIDevice.current.userInterfaceIdiom == .pad { resize(790, 1000); wait(3); shot("wide") }
    if row.exists { tapIn(row) }
    log("composer \(app.webViews.textViews.firstMatch.waitForExistence(timeout: 45))")
    wait(3); shot("chat"); dump(app, "chat")
  }

  func testHost() {
    continueAfterFailure = true; tag = "host-"
    openChat()
    scenario(app.webViews.textViews.firstMatch) { let o = origin(); tapAt(o.x + app.frame.width * 0.7, o.y + 130) }
    // The sidebar's own search field, and its last row.
    let search = app.webViews.textFields.firstMatch
    if search.exists {
      state("j-sidebar", search); tapIn(search); wait(2); state("k-sidebar-search", search); dump(app, "sidebar")
      let c = app.buttons["Close search"].firstMatch; if c.exists { tapIn(c); wait(1) }
      for _ in 0..<4 { let o = origin(); drag([[o.x + 120, o.y + 400, 0], [o.x + 120, o.y + 130, 0.3]]); wait(0.6) }
      wait(1); state("l-sidebar-scrolled-to-end", search); dump(app, "sidebar-end")
    }
  }

  func testPhone() {
    continueAfterFailure = true; tag = "phone-"
    app.launch(); wait(6)
    for l in ["Use chat", "Skip notifications for now"] { let b = app.buttons[l].firstMatch; if b.waitForExistence(timeout: 4) { tapIn(b); wait(3) } }
    let tab = app.buttons["Sessions"].firstMatch
    if tab.waitForExistence(timeout: 10) { tapIn(tab) }
    wait(3)
    let s = app.textFields.firstMatch
    state("a-home", s); if s.exists { s.tap(); wait(2); state("b-home-search", s) }
    let c = app.buttons["Close search"].firstMatch; if c.exists { tapIn(c); wait(2); state("c-home-closed", s) }
    openChat()
    let m = app.webViews.textViews.firstMatch
    guard m.exists else { return }
    state("d-chat", m); m.tap(); wait(2); state("e-chat-keyboard", m); dump(app, "keyboard")
    let x = 200.0, h = Double(app.frame.height)
    var top = Double(m.frame.minY) - 14
    // Down and back up, then all the way down.
    drag([[x, top - 160, 0], [x, top + 160, 0.7], [x, top + 160, 0.9], [x, top - 40, 1.4]]); wait(1.5); state("f-drag-cancelled", m)
    top = Double(m.frame.minY) - 14
    drag([[x, top - 160, 0], [x, h - 6, 1.0]]); wait(1.5); state("g-drag-dismissed", m)
    m.tap(); wait(2); state("h-chat-keyboard-again", m)
    inApp(200, 200).tap(); wait(2); state("i-chat-tapped-away", m)
  }
}
