import UIKit

/// Has React Native send the touches on a surface as pointers too, as a browser does. It can do that
/// by itself, but only for every surface of an app and only when told before the first one is there.
enum PointerTouches {
  static func send(from view: UIView) {
    guard
      let surface = sequence(first: view, next: \.superview).first(where: {
        recognizes($0, touchHandler)
      }), !recognizes(surface, pointerHandler),
      let handler = NSClassFromString(pointerHandler) as? UIGestureRecognizer.Type
    else { return }
    handler.init().perform(NSSelectorFromString("attachToView:"), with: surface)
  }

  private static let touchHandler = "RCTSurfaceTouchHandler"
  private static let pointerHandler = "RCTSurfacePointerHandler"

  private static func recognizes(_ view: UIView, _ name: String) -> Bool {
    guard let kind = NSClassFromString(name) else { return false }
    return view.gestureRecognizers?.contains { $0.isKind(of: kind) } ?? false
  }
}
