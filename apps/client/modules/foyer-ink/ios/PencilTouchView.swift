import ExpoModulesCore
import UIKit

/// A view laid inside another, which says, as each touch on that view begins, whether it's the
/// Pencil's. React Native's touch events don't say which kind of touch they are.
class PencilTouchView: ExpoView {
  let onTouch = EventDispatcher()

  private let touches = TouchObserver()
  private weak var holder: UIView?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    touches.onTouch = { [weak self] phase, touch in self?.touched(phase, touch) }
  }

  private func touched(_ phase: TouchObserver.Phase, _ touch: UITouch) {
    guard phase == .began else { return }
    onTouch(["pencil": touch.type == .pencil])
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    attach()
  }

  override func didMoveToSuperview() {
    super.didMoveToSuperview()
    attach()
  }

  private func attach() {
    let next = window == nil ? nil : superview
    guard next !== holder else { return }
    holder?.removeGestureRecognizer(touches)
    holder = next
    holder?.addGestureRecognizer(touches)
  }

  /// Takes no touches itself: it hears them through a recognizer on the view that holds it, and
  /// they go to what's under it.
  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    nil
  }
}
