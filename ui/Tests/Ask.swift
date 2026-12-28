import XCTest
// 카메라 허용 창: 사파리, 홈 화면 아이콘, 설정을 바꾼 뒤
final class Ask: XCTestCase {
    let dir = "/tmp/out/", link = URL(string: "https://jg0615121-source.github.io/gudo-camera/")!
    let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari"), home = XCUIApplication(bundleIdentifier: "com.apple.springboard"), set = XCUIApplication(bundleIdentifier: "com.apple.Preferences"), web = XCUIApplication(bundleIdentifier: "com.apple.webapp")
    var n = 0
    func note(_ s: String) { let l = "\(Int(Date().timeIntervalSince1970) % 100000) \(s)\n"; let u = URL(fileURLWithPath: dir + "ui.txt"); if let h = try? FileHandle(forWritingTo: u) { h.seekToEndOfFile(); h.write(l.data(using: .utf8)!); try? h.close() } else { try? l.write(to: u, atomically: true, encoding: .utf8) } }
    func shot(_ s: String) { // 화면 찍기는 맥에 맡긴다. 여기서 찍으면 느린 맥에서 시험이 멈춘다
        let f = dir + String(format: "%02d-", n) + s + ".want"; n += 1; try? "".write(toFile: f, atomically: false, encoding: .utf8)
        for _ in 0..<60 { usleep(200_000); if !FileManager.default.fileExists(atPath: f) { return } }
    }
    func see(_ a: XCUIApplication, _ s: String) { try? a.debugDescription.write(toFile: dir + s + ".txt", atomically: true, encoding: .utf8) }
    func find(_ a: XCUIApplication, _ names: [String]) -> XCUIElement? { guard a === home || a.state == .runningForeground else { return nil }; for x in names { for e in a.descendants(matching: .any).matching(NSPredicate(format: "label == %@ OR identifier == %@", x, x)).allElementsBoundByIndex where e.isHittable { return e } }; return nil }
    @discardableResult func go(_ a: XCUIApplication, _ names: [String], wait: Double = 5, swipe: Int = 0) -> Bool {
        let end = Date().addingTimeInterval(wait); var left = swipe
        repeat { if let e = find(a, names) { e.tap(); return true }; if left > 0 { a.swipeUp(); left -= 1 }; usleep(300_000) } while Date() < end || left > 0
        note("못 찾음 \(names)"); return false
    }
    let yes = ["허용", "Allow"]
    func alert(_ secs: Double) -> String? { // 떠 있는 허용 창의 글
        let end = Date().addingTimeInterval(secs)
        repeat { for a in [web, safari, home] where a.state == .runningForeground || a === home { for x in a.alerts.allElementsBoundByIndex where x.exists { let t = x.label + " " + x.staticTexts.allElementsBoundByIndex.map { $0.label }.joined(separator: " / "); if yes.contains(where: { x.buttons[$0].exists }) { return t } } }; usleep(300_000) } while Date() < end
        return nil
    }
    func allow() { for a in [web, safari, home] where a.state == .runningForeground || a === home { for n in yes { let b = a.alerts.buttons[n].firstMatch; if b.exists { b.tap(); return } } } }
    func icon() -> XCUIElement { home.icons["구도 카메라"].firstMatch }
    func round(_ s: String) { // 허용 창이 몇 번, 언제 뜨는지. 켤 때 한 번, 화면을 누른 뒤 한 번 본다
        let a = alert(9); note("\(s) 켤 때: \(a ?? "안 뜸")"); shot(s + "켤때"); if a != nil { allow(); sleep(4); shot(s + "허용뒤") }
        home.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4)).tap(); let b = alert(5); note("\(s) 화면을 누른 뒤: \(b ?? "안 뜸")"); shot(s + "누른뒤"); if b != nil { allow(); sleep(2); shot(s + "누른뒤허용") }
    }
    func openIcon(_ s: String) { // 아이콘으로 새로 켠다
        web.terminate(); sleep(2); XCUIDevice.shared.press(.home); sleep(1); XCUIDevice.shared.press(.home); sleep(2); for _ in 0..<4 where !icon().isHittable { home.swipeLeft(); sleep(1) }
        guard icon().exists else { note("아이콘 없음"); see(home, "home"); shot("아이콘없음"); return }
        icon().tap(); sleep(3); round(s)
    }
    func camera(_ to: [String], _ s: String) { // 설정 → 앱 → Safari → 카메라
        set.terminate(); set.launch(); sleep(3); go(set, ["앱", "Apps"], wait: 3, swipe: 8); sleep(2); go(set, ["Safari"], wait: 3, swipe: 12); sleep(2); go(set, ["카메라", "Camera"], wait: 3, swipe: 10); sleep(2); go(set, to); sleep(1); shot(s); set.terminate()
    }
    func tag(_ x: String) -> XCUIElement { home.icons[x].firstMatch }
    func add(_ x: String, _ url: String) { // 사파리에서 열어 홈 화면에 추가
        if tag(x).exists { note("\(x) 아이콘 이미 있음"); return }
        for k in 1...4 {
            XCUIDevice.shared.system.open(URL(string: url)!); sleep(6); if safari.state != .runningForeground { note("사파리 상태 \(safari.state.rawValue)"); safari.activate(); sleep(5) }
            if go(safari, ["MoreMenuButton"], wait: 8) { break }; shot("사파리\(x)\(k)")
        }
        sleep(2); go(safari, ["공유", "공유…", "공유하기", "Share"]); sleep(3)
        if !go(safari, ["홈 화면에 추가", "Add to Home Screen"], wait: 3, swipe: 2) { go(safari, ["더 보기", "View More", "더보기"]); sleep(2); go(safari, ["홈 화면에 추가", "Add to Home Screen"], wait: 3, swipe: 3) }
        sleep(3); shot("추가\(x)"); go(safari, ["추가", "Add"]); sleep(4); note("\(x) 아이콘 \(tag(x).exists)")
    }
    func reach(_ x: String) -> Bool { XCUIDevice.shared.press(.home); usleep(900_000); XCUIDevice.shared.press(.home); sleep(1); for _ in 0..<4 where !tag(x).isHittable { home.swipeLeft(); sleep(1) }; if !tag(x).isHittable { note("\(x) 아이콘 못 찾음"); shot("아이콘없음"); return false }; return true }
    func testLive() throws { // 새 아이폰처럼: 먼저 허용으로 바꾸고, 올라가 있는 주소를 처음으로 추가해 여러 번 켠다
        continueAfterFailure = true; safari.launch(); sleep(3); for x in ["xmark.circle.fill", "닫기", "Close", "계속", "Continue"] { if let e = find(safari, [x]) { e.tap(); sleep(1) } }
        camera(yes, "허용으로"); add("구도 카메라", link.absoluteString); add("새시험B", "https://b.gudo.test:8132/"); add("새시험C", "https://c.gudo.test:8133/")
        func on(_ x: String, _ s: String, _ secs: UInt32 = 6) { tag(x).tap(); sleep(2); if let a = alert(3) { note("\(s) 허용 창: \(a)"); shot("창" + s); allow() } else { note("\(s) 창 안 뜸") }; sleep(secs); shot(s) }
        func press(_ x: Double, _ y: Double) { web.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)).tap() }
        func off(_ x: String) -> Bool { web.terminate(); sleep(1); return reach(x) }
        for i in 1...5 where off("구도 카메라") { on("구도 카메라", "허용\(i)"); press(0.5, 0.4); sleep(1); press(0.27, 0.86); sleep(1); note("누른 뒤: \(alert(2) ?? "안 뜸")") }
        for i in 1...8 { for x in ["B", "C"] where off("새시험" + x) { on("새시험" + x, "\(x)허용\(i)", 4) } }
        camera(["묻기", "Ask"], "묻기로")
        for i in 1...2 where off("새시험B") { // 묻기일 때 한 번 허용한 뒤 앞뒤 전환, 나갔다 오기에서 또 묻는지
            on("새시험B", "B묻기\(i)"); press(0.803, 0.097); sleep(1); note("앞으로 바꾼 뒤: \(alert(3) ?? "안 뜸")"); allow(); sleep(2); shot("B앞\(i)"); press(0.803, 0.097); note("뒤로 바꾼 뒤: \(alert(3) ?? "안 뜸")"); allow(); sleep(1)
            if reach("새시험B") { sleep(3); on("새시험B", "B묻기돌아옴\(i)") }
        }
        if off("구도 카메라") { on("구도 카메라", "묻기"); sleep(3); shot("묻기나중") }
        note("끝")
    }
    func testPair() throws { // C는 닫을 때 카메라를 끈다. 그러면 다음에 켤 때 안 끊기는지. 묻기면 다녀올 때 또 묻는지
        continueAfterFailure = true; camera(yes, "허용으로")
        func off(_ x: String) -> Bool { web.terminate(); sleep(1); return reach(x) }
        for x in ["새시험C", "새시험B"] where off(x) { note("예열 \(x)"); tag(x).tap(); sleep(22) }
        for x in ["새시험C", "새시험B"] { for i in 1...5 where off(x) { note("켬 \(x)\(i)"); tag(x).tap(); sleep(9) } }
        camera(["묻기", "Ask"], "묻기로")
        func calm(_ s: String) { var k = 0; while let a = alert(k == 0 ? 6 : 5) { k += 1; note("\(s) 창 \(k): \(a.prefix(40))"); allow(); sleep(1); if k > 5 { break } }; note("\(s) 창 \(k)번") }
        for i in 1...2 where off("새시험B") { note("켬 묻기\(i)"); tag("새시험B").tap(); sleep(2); calm("묻기\(i)"); sleep(2); shot("묻기\(i)"); if reach("새시험B") { sleep(3); note("돌아옴 \(i)"); tag("새시험B").tap(); sleep(2); calm("다녀옴\(i)"); shot("다녀옴\(i)") } }
        note("끝")
    }
    func testLast() throws { // 올라간 것으로 마지막 확인: 허용이면 안 묻는지, 묻기면 다녀올 때 또 묻지 않는지
        continueAfterFailure = true; camera(yes, "허용으로")
        func on(_ x: String, _ s: String) { tag(x).tap(); sleep(2); if let a = alert(4) { note("\(s) 허용 창: \(a.prefix(60))"); allow() } else { note("\(s) 창 안 뜸") }; sleep(5); shot(s) }
        func off(_ x: String) -> Bool { web.terminate(); sleep(1); return reach(x) }
        if off("구도 카메라") { on("구도 카메라", "갈아타기"); sleep(12) }
        for i in 1...4 where off("구도 카메라") { on("구도 카메라", "허용\(i)") }
        camera(["묻기", "Ask"], "묻기로")
        for i in 1...2 where off("새시험B") { on("새시험B", "묻기\(i)"); sleep(3); if let a = alert(2) { note("묻기\(i) 또: \(a.prefix(60))"); allow(); sleep(4) }; if reach("새시험B") { sleep(3); on("새시험B", "다녀옴\(i)") } }
        note("끝")
    }
    func testAll() throws {
        continueAfterFailure = true; camera(yes, "허용으로"); openIcon("갈아타기"); sleep(20) // 새 버전으로 갈아탈 시간
        for i in 1...3 { openIcon("새 버전 \(i)"); web.coordinate(withNormalizedOffset: CGVector(dx: 0.27, dy: 0.86)).tap(); sleep(1); note("구도 단추 뒤: \(alert(2) ?? "안 뜸")"); web.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.86)).tap(); sleep(3); note("셔터 뒤: \(alert(2) ?? "안 뜸")"); shot("셔터뒤\(i)") }
        camera(["묻기", "Ask"], "묻기로"); openIcon("묻기일 때"); sleep(2); shot("묻기일때나중"); note("끝")
    }
}
