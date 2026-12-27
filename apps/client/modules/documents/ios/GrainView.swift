import ExpoModulesCore

/// Shows the grain of the paper as the studio drew it last, over and over in all of the view.
final class GrainView: ExpoView {
  private let shown = UIImageView()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    shown.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    shown.frame = bounds
    addSubview(shown)
    isUserInteractionEnabled = false
    Studio.shared.follow(self)
  }

  func show(_ grain: UIImage?) {
    shown.image = grain
  }
}
