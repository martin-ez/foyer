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
  private let shown = CALayer()
  private let line = CALayer()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    layer.addSublayer(shown)
    layer.addSublayer(line)
  }

  func show(_ copy: ViewCopy) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    defer { CATransaction.commit() }
    shown.contents = nil
    line.isHidden = true
    guard let view = copy.of.flatMap(view) else { return }
    let part = CGRect(
      x: copy.left, y: copy.from, width: view.bounds.width, height: copy.to - copy.from)
    guard part.width > 0, part.height > 0 else { return }
    shown.frame = part
    shown.contents = image(of: view, copy, part).cgImage
    guard let edge = copy.line else { return }
    line.isHidden = false
    line.backgroundColor = edge.colour.cgColor
    line.frame = CGRect(
      x: part.minX, y: edge.isFirst ? part.minY : part.maxY - 1, width: part.width, height: 1)
  }

  private func image(of view: UIView, _ copy: ViewCopy, _ part: CGRect) -> UIImage {
    let format = UIGraphicsImageRendererFormat()
    format.scale = traitCollection.displayScale
    format.preferredRange = .standard
    let left = copy.without.compactMap { self.view($0)?.layer }.filter { !$0.isHidden }
    let (layer, opacity) = (view.layer, view.layer.opacity)
    layer.opacity = 1
    for each in left { each.isHidden = true }
    defer {
      layer.opacity = opacity
      for each in left { each.isHidden = false }
    }
    return UIGraphicsImageRenderer(size: part.size, format: format).image { context in
      context.cgContext.translateBy(x: 0, y: copy.top - copy.from)
      layer.render(in: context.cgContext)
    }
  }

  private func view(_ tag: Int) -> UIView? {
    appContext?.findView(withTag: tag, ofType: UIView.self)
  }
}
