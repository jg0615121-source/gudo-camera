import SwiftUI
@main struct GudoCamApp: App {
    init() { setvbuf(stdout, nil, _IOLBF, 0) }
    var body: some Scene { WindowGroup { CameraScreen() } }
}
