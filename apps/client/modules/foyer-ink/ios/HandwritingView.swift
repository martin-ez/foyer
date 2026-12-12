import ExpoModulesCore
import PencilKit
import UIKit

/// The Apple Pencil's view over a field, laid over it in the view that holds the field. The Pencil
/// writes there in ink, iOS's own handwriting stays out of the field, and each word's ink is read on
/// the device, then fades as its typed letters take its place, or is taken away to type instead.
class HandwritingView: ExpoView, PKCanvasViewDelegate, UIScribbleInteractionDelegate,
  UIGestureRecognizerDelegate
{
  let onStroke = EventDispatcher()
  let onWriting = EventDispatcher()
  let onTap = EventDispatcher()

  var colour = 0x1f1d1a { didSet { applyTool() } }
  var size = 1.4 { didSet { applyTool() } }
  var mouseDraws = false { didSet { applyMouse() } }

  private let canvas = PKCanvasView()
  private let fingerTap = UITapGestureRecognizer()
  private weak var holder: UIView?
  private weak var field: UIView?
  private var scribbleOff: UIScribbleInteraction?
  private var knownStrokes = 0
  private var recognizer: Any?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    canvas.backgroundColor = .clear
    canvas.isOpaque = false
    canvas.overrideUserInterfaceStyle = .light
    canvas.contentInsetAdjustmentBehavior = .never
    canvas.showsVerticalScrollIndicator = false
    canvas.showsHorizontalScrollIndicator = false
    canvas.isScrollEnabled = false
    canvas.bounces = false
    canvas.bouncesZoom = false
    canvas.drawingPolicy = .pencilOnly
    canvas.delegate = self
    addSubview(canvas)
    fingerTap.addTarget(self, action: #selector(tapped))
    fingerTap.cancelsTouchesInView = false
    fingerTap.delaysTouchesEnded = false
    fingerTap.delegate = self
    applyTool()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    canvas.frame = bounds
    canvas.contentSize = bounds.size
    if holder == nil, window != nil { attach() }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    detach()
    if window != nil { attach() }
  }

  // MARK: Touches

  /// Takes no touches itself: the Pencil's reach it through recognizers on the view that holds the
  /// field, and every other touch goes to the field.
  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    nil
  }

  private func attach() {
    guard let holder = ancestors.first(where: { Self.textInput(in: $0) != nil }),
      let field = Self.textInput(in: holder)
    else { return }
    self.holder = holder
    self.field = field
    holder.addGestureRecognizer(canvas.drawingGestureRecognizer)
    holder.addGestureRecognizer(fingerTap)
    let scribbleOff = UIScribbleInteraction(delegate: self)
    field.addInteraction(scribbleOff)
    self.scribbleOff = scribbleOff
    applyMouse()
  }

  private func detach() {
    holder?.removeGestureRecognizer(fingerTap)
    canvas.addGestureRecognizer(canvas.drawingGestureRecognizer)
    if let field, let scribbleOff { field.removeInteraction(scribbleOff) }
    holder = nil
    field = nil
    scribbleOff = nil
  }

  private var ancestors: [UIView] {
    sequence(first: self as UIView, next: { $0.superview }).dropFirst().map { $0 }
  }

  private static func textInput(in view: UIView) -> UIView? {
    var waiting = [view]
    while !waiting.isEmpty {
      let next = waiting.removeFirst()
      if next is UITextField || next is UITextView { return next }
      waiting.append(contentsOf: next.subviews.filter { !($0 is HandwritingView) })
    }
    return nil
  }

  func scribbleInteraction(_ interaction: UIScribbleInteraction, shouldBeginAt location: CGPoint)
    -> Bool
  {
    false
  }

  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    true
  }

  @objc private func tapped() {
    onTap()
  }

  private var drawsWithMouse: Bool {
    #if targetEnvironment(simulator)
      return mouseDraws
    #else
      return false
    #endif
  }

  private func applyMouse() {
    canvas.drawingPolicy = drawsWithMouse ? .anyInput : .pencilOnly
    var pens = [UITouch.TouchType.pencil]
    if drawsWithMouse { pens.append(.direct) }
    canvas.drawingGestureRecognizer.allowedTouchTypes = pens.map { NSNumber(value: $0.rawValue) }
    fingerTap.allowedTouchTypes = drawsWithMouse ? [] : [NSNumber(value: UITouch.TouchType.direct.rawValue)]
  }

  private func cancelReactNativeTouches() {
    guard let touchHandler = NSClassFromString("RCTSurfaceTouchHandler") else { return }
    for view in ancestors {
      for recognizer in view.gestureRecognizers ?? [] where recognizer.isKind(of: touchHandler) {
        recognizer.isEnabled = false
        recognizer.isEnabled = true
      }
    }
  }

  // MARK: Strokes

  private func applyTool() {
    canvas.tool = PKInkingTool(.pen, color: Self.color(colour), width: size / 2 + 2)
  }

  func canvasViewDidBeginUsingTool(_ canvasView: PKCanvasView) {
    onWriting(["writing": true])
    DispatchQueue.main.async { [weak self] in self?.cancelReactNativeTouches() }
  }

  func canvasViewDidEndUsingTool(_ canvasView: PKCanvasView) {
    onWriting(["writing": false])
  }

  func canvasViewDrawingDidChange(_ canvasView: PKCanvasView) {
    let strokes = canvasView.drawing.strokes
    defer { knownStrokes = strokes.count }
    guard strokes.count > knownStrokes else { return }
    for stroke in strokes[knownStrokes...] {
      let bounds = stroke.renderBounds
      onStroke([
        "id": Self.id(of: stroke),
        "left": Double(bounds.minX), "top": Double(bounds.minY),
        "right": Double(bounds.maxX), "bottom": Double(bounds.maxY),
      ])
    }
  }

  /// Reads the strokes `ids` as one word, with the recognizer iOS keeps on the device, and gives
  /// what it read, or nil when it read nothing there or this iOS can't read handwriting.
  func read(_ ids: [String], then: @escaping (String?) -> Void) {
    guard #available(iOS 27.0, *) else { return then(nil) }
    let wanted = Set(ids)
    let strokes = canvas.drawing.strokes.filter { wanted.contains(Self.id(of: $0)) }
    guard !strokes.isEmpty else { return then(nil) }
    let recognizer: PKStrokeRecognizer
    if let made = self.recognizer as? PKStrokeRecognizer {
      recognizer = made
    } else {
      recognizer = PKStrokeRecognizer(preferredLanguages: nil)
      self.recognizer = recognizer
    }
    let word = PKDrawing(strokes: strokes)
    Task { @MainActor in
      await recognizer.updateDrawing(word)
      then(await recognizer.recognizedText(strokeIDs: nil))
    }
  }

  /// Takes the strokes `ids` away, fading them out over `duration` milliseconds.
  func fade(_ ids: [String], duration: Double) {
    let gone = take(ids)
    guard !gone.isEmpty else { return }
    let word = PKDrawing(strokes: gone)
    let frame = word.bounds.insetBy(dx: -2, dy: -2)
    let scale = traitCollection.displayScale > 0 ? traitCollection.displayScale : 2
    var image = UIImage()
    UITraitCollection(userInterfaceStyle: .light).performAsCurrent {
      image = word.image(from: frame, scale: scale)
    }
    let fading = UIImageView(image: image)
    fading.frame = frame
    addSubview(fading)
    UIView.animate(
      withDuration: duration / 1000, delay: 0, options: [.curveEaseOut],
      animations: { fading.alpha = 0 },
      completion: { _ in fading.removeFromSuperview() })
  }

  /// Takes the strokes `ids` away at once.
  func remove(_ ids: [String]) {
    _ = take(ids)
  }

  private func take(_ ids: [String]) -> [PKStroke] {
    let wanted = Set(ids)
    var drawing = canvas.drawing
    let gone = drawing.strokes.filter { wanted.contains(Self.id(of: $0)) }
    guard !gone.isEmpty else { return [] }
    drawing.strokes.removeAll { wanted.contains(Self.id(of: $0)) }
    knownStrokes = drawing.strokes.count
    canvas.drawing = drawing
    knownStrokes = drawing.strokes.count
    return gone
  }

  private static func id(of stroke: PKStroke) -> String {
    if #available(iOS 27.0, *) { return stroke.id.uuidString }
    return String(stroke.path.creationDate.timeIntervalSince1970)
  }

  private static func color(_ rgb: Int) -> UIColor {
    UIColor(
      red: CGFloat((rgb >> 16) & 0xff) / 255, green: CGFloat((rgb >> 8) & 0xff) / 255,
      blue: CGFloat(rgb & 0xff) / 255, alpha: 1)
  }
}
