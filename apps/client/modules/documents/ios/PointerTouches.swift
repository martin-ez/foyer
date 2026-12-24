import UIKit

/// Has React Native send the touches on a surface as pointers too, as a browser does. It can do that
/// by itself, but only for every surface of an app and only when told before the first one is there.
enum PointerTouches {
  private static weak var surface: UIView?
  private static var stilled: [UIGestureRecognizer] = []

  static func send(from view: UIView) {
    guard
      let surface = sequence(first: view, next: \.superview).first(where: {
        recognizer(on: $0, touchHandler) != nil
      })
    else { return }
    self.surface = surface
    guard
      recognizer(on: surface, pointerHandler) == nil,
      let handler = NSClassFromString(pointerHandler) as? UIGestureRecognizer.Type
    else { return }
    handler.init().perform(NSSelectorFromString("attachToView:"), with: surface)
  }

  /// Takes the touches there are now from React Native's own handling of them, which then presses
  /// nothing as they end, and from the views they'd scroll, until told not to `hold` them.
  static func hold(_ hold: Bool) {
    for scroll in stilled { scroll.isEnabled = true }
    stilled = []
    guard hold, let surface, let pointers = recognizer(on: surface, pointerHandler) else { return }
    let touched = surface.hitTest(pointers.location(in: surface), with: nil)
    stilled = sequence(first: touched, next: { $0?.superview })
      .compactMap { ($0 as? UIScrollView)?.panGestureRecognizer }
      .filter(\.isEnabled)
    for scroll in stilled { scroll.isEnabled = false }
    let presses = recognizer(on: surface, touchHandler)
    presses?.isEnabled = false
    presses?.isEnabled = true
  }

  private static let touchHandler = "RCTSurfaceTouchHandler"
  private static let pointerHandler = "RCTSurfacePointerHandler"

  private static func recognizer(on view: UIView, _ name: String) -> UIGestureRecognizer? {
    guard let kind = NSClassFromString(name) else { return nil }
    return view.gestureRecognizers?.first { $0.isKind(of: kind) }
  }
}
