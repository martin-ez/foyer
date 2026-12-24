import UIKit

/// Keeps a window looking as it does while what's in it changes, which can take the app more than
/// one frame.
enum StillScreen {
  private static var still: UIView?

  static func hold(_ window: UIWindow) {
    letGo()
    guard let picture = window.snapshotView(afterScreenUpdates: false) else { return }
    picture.isUserInteractionEnabled = false
    window.addSubview(picture)
    still = picture
  }

  static func letGo() {
    still?.removeFromSuperview()
    still = nil
  }
}
