import ExpoModulesCore
import QuartzCore

/// Shows a painting, one of its pixels on each of the screen's, from its top-left corner. The paint
/// soaks in when it's shuffled, or as `soaks` turns true.
final class PaintedView: ExpoView {
  var painting: PaintOrder?
  var soaks = false

  private let shown = CALayer()
  private let before = CALayer()
  private var last: (painting: PaintOrder, soaks: Bool)?
  private var soaking: (since: CFTimeInterval, link: CADisplayLink)?
  private var isLate = false

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    layer.addSublayer(before)
    layer.addSublayer(shown)
    clipsToBounds = true
    isUserInteractionEnabled = false
  }

  /// Whether any of it lies where the screen shows it.
  var isOnScreen: Bool {
    guard let window else { return false }
    return window.bounds.intersects(convert(bounds, to: window))
  }

  /// How much of its paint has soaked in by now, from 0 to 1.
  var soaked: Double {
    guard let soaking else { return 1 }
    let shares = Studio.shared.options.soaking
    let frame = (CACurrentMediaTime() - soaking.since) * 60
    guard frame < Double(shares.count - 1) else { return 1 }
    let (from, to) = (shares[Int(frame)], shares[Int(frame) + 1])
    return from + (to - from) * (frame - frame.rounded(.down))
  }

  var isSoaking: Bool { soaked < 1 }

  /// Follows what it's told to show, once all of that has come in.
  func follow() {
    let was = last
    last = painting.map { ($0, soaks) }
    guard let painting else {
      stopSoaking()
      Studio.shared.leave(self)
      return atOnce {
        shown.contents = nil
        before.contents = nil
      }
    }
    if let was, was.painting.place == painting.place {
      if was.painting.shuffle != painting.shuffle {
        soak(over: shown.contents)
      } else if soaks, !was.soaks {
        soak(over: nil)
      } else if was.painting.key == painting.key {
        return
      }
    } else {
      stopSoaking()
    }
    isLate = !Studio.shared.isOpen
    Studio.shared.ask(self)
  }

  /// Shows a picture of a painting it asked for.
  func show(_ picture: IOSurfaceRef, of order: PaintOrder, soaked: Double) {
    PaintTrial.shared.shown += 1
    PaintTrial.shared.open()
    let size = CGSize(
      width: Double(order.width) / order.density, height: Double(order.height) / order.density)
    atOnce {
      shown.contents = picture
      shown.frame = CGRect(origin: .zero, size: size)
      before.frame = shown.frame
      before.opacity = Float(max(0, 1 - 2 * soaked))
      if soaked == 1 { before.contents = nil }
    }
    if isLate, !UIAccessibility.isReduceMotionEnabled { appear() }
    isLate = false
  }

  private func soak(over picture: Any?) {
    stopSoaking()
    guard window != nil, !UIAccessibility.isReduceMotionEnabled else { return }
    atOnce { before.contents = picture }
    let link = CADisplayLink(target: self, selector: #selector(soakFurther))
    link.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)
    link.add(to: .main, forMode: .common)
    soaking = (CACurrentMediaTime(), link)
  }

  @objc private func soakFurther() {
    if !isSoaking { stopSoaking() }
    Studio.shared.ask(self)
  }

  private func stopSoaking() {
    soaking?.link.invalidate()
    soaking = nil
  }

  private func appear() {
    let appearing = CABasicAnimation(keyPath: "opacity")
    appearing.fromValue = 0
    appearing.duration = Studio.shared.options.appearing / 1000
    shown.add(appearing, forKey: "appearing")
  }

  private func atOnce(_ change: () -> Void) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    change()
    CATransaction.commit()
  }
}
