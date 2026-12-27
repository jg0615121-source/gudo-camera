import SwiftUI
@main struct GudoCamApp: App {
    init() { setvbuf(stdout, nil, _IOLBF, 0); Log.start() }
    var body: some Scene { WindowGroup { CameraScreen() } }
}
