import ExpoModulesCore

/// Tells how much of the top of its window to keep clear of the controls that iPadOS lays over it
/// when the app shares the screen.
final class WindowControlsView: ExpoView {
  let onRoom = EventDispatcher()

  private var top: CGFloat?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    tell()
  }

  override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    tell()
  }

  private func tell() {
    guard #available(iOS 26.0, *), window != nil else { return }
    let now = directionalEdgeInsets(for: .safeArea(cornerAdaptation: .vertical)).top
    guard now != top else { return }
    top = now
    onRoom(["top": now])
  }
}
