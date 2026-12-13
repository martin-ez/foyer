import UIKit
import UIKit.UIGestureRecognizerSubclass

/// Hears the touches on the view it's added to as they begin, move and end, without recognizing a
/// gesture of its own, so it neither delays nor cancels them, nor keeps other recognizers from them.
class TouchObserver: UIGestureRecognizer {
  enum Phase { case began, moved, ended }

  var onTouch: (Phase, UITouch) -> Void = { _, _ in }

  override init(target: Any?, action: Selector?) {
    super.init(target: target, action: action)
    cancelsTouchesInView = false
    delaysTouchesBegan = false
    delaysTouchesEnded = false
  }

  convenience init() {
    self.init(target: nil, action: nil)
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    if let touch = touches.first { onTouch(.began, touch) }
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
    if let touch = touches.first { onTouch(.moved, touch) }
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
    if let touch = touches.first { onTouch(.ended, touch) }
    state = .failed
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
    touchesEnded(touches, with: event)
  }

  override func canPrevent(_ preventedGestureRecognizer: UIGestureRecognizer) -> Bool {
    false
  }

  override func canBePrevented(by preventingGestureRecognizer: UIGestureRecognizer) -> Bool {
    false
  }
}
