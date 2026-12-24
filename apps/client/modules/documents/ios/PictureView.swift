import ExpoModulesCore

/// Shows one of the app's own pictures, stretched over the whole view.
final class PictureView: ExpoView {
  var picture: String? {
    didSet { atOnce { shown.contents = picture.flatMap { Pictures.shared[$0] } } }
  }

  private let shown = CALayer()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    shown.contentsGravity = .resize
    layer.addSublayer(shown)
    isUserInteractionEnabled = false
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    atOnce { shown.frame = bounds }
  }

  private func atOnce(_ change: () -> Void) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    change()
    CATransaction.commit()
  }
}
