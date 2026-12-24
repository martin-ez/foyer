import ExpoModulesCore

/// What the `CopyView` `into` shows: the view `of` as it is when it's asked for, with its top-left
/// corner at `left` and `top`, and only what of it lies between `from` and `to`, all from the copy's
/// own corner. Without a view, it shows nothing.
struct ViewCopy: Record {
  @Field var into = 0
  @Field var of: Int?
  @Field var left = 0.0
  @Field var top = 0.0
  @Field var from = 0.0
  @Field var to = 0.0
  /// The views inside it to leave out, which leave their place empty.
  @Field var without: [Int] = []
  @Field var line: CopyLine?
}

/// A line along the first or the last of what a copy shows.
struct CopyLine: Record {
  @Field var colour: UIColor = .clear
  @Field var isFirst = false
}

/// Shows a copy of another view, which stays as it was when it was taken, for that view to move in
/// parts, or away from where it is.
final class CopyView: ExpoView {
  private var shown: UIView?
  private let line = UIView()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
  }

  /// Takes the copy as the view is once all that changed on the screen shows, which waits for that.
  func show(_ copy: ViewCopy) {
    shown?.removeFromSuperview()
    line.removeFromSuperview()
    guard let view = copy.of.flatMap(view) else { return }
    let part = CGRect(
      x: 0, y: copy.from - copy.top, width: view.bounds.width, height: copy.to - copy.from)
    guard part.width > 0, part.height > 0 else { return }
    let left = copy.without.compactMap(self.view).filter { !$0.isHidden }
    for each in left { each.isHidden = true }
    shown = view.resizableSnapshotView(
      from: part, afterScreenUpdates: true, withCapInsets: .zero)
    for each in left { each.isHidden = false }
    guard let shown else { return }
    shown.frame.origin = CGPoint(x: copy.left, y: copy.from)
    addSubview(shown)
    guard let edge = copy.line else { return }
    line.backgroundColor = edge.colour
    line.frame = CGRect(
      x: copy.left, y: edge.isFirst ? copy.from : copy.to - 1, width: part.width, height: 1)
    addSubview(line)
  }

  private func view(_ tag: Int) -> UIView? {
    appContext?.findView(withTag: tag, ofType: UIView.self)
  }
}
