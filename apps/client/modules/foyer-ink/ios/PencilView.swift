import ExpoModulesCore
import PencilKit
import UIKit

/// What the Pencil does: writes with a pen whose width follows pressure, a line of even width, or
/// erases whole strokes.
enum PencilTool: String {
  case pen, monoline, eraser
}

/// A view laid over a page, in the page's own points, inside the scroll view that zooms the page.
/// PencilKit draws only the stroke being written, at the screen's resolution; when the pen lifts,
/// the stroke goes to JavaScript, and PencilKit lets go of it a few frames after Skia drew it.
/// While `showsTools`, iPadOS's palette of the Pencil's tools shows over the page.
class PencilView: ExpoView, PKCanvasViewDelegate, UIGestureRecognizerDelegate {
  let onStrokeDrawn = EventDispatcher()
  let onErase = EventDispatcher()
  let onPencilSeen = EventDispatcher()
  let onToolChosen = EventDispatcher()
  let onMouseDrawsChosen = EventDispatcher()

  var tool = PencilTool.pen { didSet { applyTool() } }
  var colour = 0x1a1a1a { didSet { applyTool() } }
  var size = 1.4 { didSet { applyTool() } }
  var mouseDraws = false {
    didSet {
      applyMouse()
      PencilTools.shared.showMouse(drawing: mouseDraws)
    }
  }
  var showsTools = false { didSet { showOrHideTools() } }
  var inks: [Int] = [] { didSet { showOrHideTools() } }

  private let canvas = PKCanvasView()
  private let pencilTouches = TouchObserver()
  private lazy var hover = UIHoverGestureRecognizer(target: self, action: #selector(hovered))
  private var hovering = false
  private var hasTools = false
  private weak var scroll: UIScrollView?
  private weak var sheet: UIView?
  private var link: CADisplayLink?
  private var ticks = 0
  private var stillTicks = 0
  private var placedAt: Viewport?
  private var touching = false
  private var writing = false
  private var strokesAwaited = 0
  private var liftedAt: CFTimeInterval = 0
  private var knownStrokes = 0
  private var nextHandoff = 0
  private var handedOff: [(handoff: Int, drawnAt: Int?)] = []

  private static let ticksToKeepDrawnStrokes = 4
  private static let secondsToAwaitStroke: CFTimeInterval = 1
  private static let pencilMaximumForce = 4.166666666666667

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    canvas.layer.anchorPoint = .zero
    canvas.backgroundColor = .clear
    canvas.isOpaque = false
    canvas.overrideUserInterfaceStyle = .light
    canvas.contentInsetAdjustmentBehavior = .never
    canvas.showsVerticalScrollIndicator = false
    canvas.showsHorizontalScrollIndicator = false
    canvas.isScrollEnabled = false
    canvas.bounces = false
    canvas.bouncesZoom = false
    canvas.minimumZoomScale = 0.01
    canvas.maximumZoomScale = 100
    canvas.drawingPolicy = .pencilOnly
    canvas.delegate = self
    addSubview(canvas)
    pencilTouches.onTouch = { [weak self] phase, touch in self?.pencilTouched(phase, touch) }
    hover.delegate = self
    let typingEnds = [
      UITextField.textDidEndEditingNotification, UITextView.textDidEndEditingNotification,
    ]
    for ended in typingEnds {
      NotificationCenter.default.addObserver(
        self, selector: #selector(textEnded), name: ended, object: nil)
    }
    applyTool()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    link?.invalidate()
    link = nil
    touching = false
    guard window != nil else {
      sheet?.removeGestureRecognizer(pencilTouches)
      sheet?.removeGestureRecognizer(hover)
      canvas.addGestureRecognizer(canvas.drawingGestureRecognizer)
      hideTools()
      return
    }
    scroll = enclosingScrollView()
    sheet = scroll.flatMap { scroll in ancestors.first { $0.superview === scroll } }
    for recognizer in [scroll?.panGestureRecognizer, scroll?.pinchGestureRecognizer] {
      recognizer?.allowedTouchTypes = Self.touchTypesExceptPencil
    }
    sheet?.addGestureRecognizer(canvas.drawingGestureRecognizer)
    sheet?.addGestureRecognizer(pencilTouches)
    sheet?.addGestureRecognizer(hover)
    applyMouse()
    showOrHideTools()
    let link = CADisplayLink(target: self, selector: #selector(tick))
    link.add(to: .main, forMode: .common)
    self.link = link
  }

  // MARK: Touches

  /// Takes no touches itself: the Pencil's reach it through recognizers on the zoomed page, and
  /// every other touch goes to what's under the page's ink.
  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    nil
  }

  private func pencilTouched(_ phase: TouchObserver.Phase, _ touch: UITouch) {
    let at = touch.location(in: self)
    switch phase {
    case .began:
      if touch.type == .pencil { onPencilSeen() }
      claimTools()
      touching = true
      stopScrolling()
      if let viewport = currentViewport(), placedAt.map({ !$0.isSame(as: viewport) }) ?? true {
        place(at: viewport)
      }
      DispatchQueue.main.async { [weak self] in self?.cancelReactNativeTouches() }
      if tool == .eraser { erase("start", at: at) }
    case .moved:
      if tool == .eraser { erase("move", at: at) }
    case .ended:
      touching = false
      liftedAt = CACurrentMediaTime()
      if tool == .eraser { erase("end", at: at) }
    }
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

  private var ancestors: [UIView] {
    sequence(first: self as UIView, next: { $0.superview }).dropFirst().map { $0 }
  }

  private static let touchTypesExceptPencil = [
    UITouch.TouchType.direct, .indirect, .indirectPointer,
  ].map { NSNumber(value: $0.rawValue) }

  private var drawsWithMouse: Bool {
    #if targetEnvironment(simulator)
      return mouseDraws
    #else
      return false
    #endif
  }

  private func applyMouse() {
    canvas.drawingPolicy = drawsWithMouse ? .anyInput : .pencilOnly
    scroll?.panGestureRecognizer.isEnabled = !drawsWithMouse
    var pens = [UITouch.TouchType.pencil]
    if drawsWithMouse { pens.append(.direct) }
    let types = pens.map { NSNumber(value: $0.rawValue) }
    canvas.drawingGestureRecognizer.allowedTouchTypes = types
    pencilTouches.allowedTouchTypes = types
  }

  private func stopScrolling() {
    guard let scroll, scroll.isDecelerating else { return }
    scroll.setContentOffset(scroll.contentOffset, animated: false)
  }

  private func erase(_ phase: String, at point: CGPoint) {
    onErase([
      "phase": phase, "x": Double(point.x), "y": Double(point.y),
      "zoom": Double(currentViewport()?.zoom ?? 1),
    ])
  }

  // MARK: The Pencil's tools

  override var canBecomeFirstResponder: Bool { true }

  /// Shows iPadOS's palette while the view shows the tools and is in a window, and hides it
  /// otherwise.
  private func showOrHideTools() {
    if showsTools, window != nil { claimTools() } else { hideTools() }
  }

  /// Shows the palette over this view's page, by becoming the first responder, unless something
  /// else is, such as a field being typed in, which keeps it until it's done.
  func claimTools() {
    guard showsTools, window != nil, !inks.isEmpty else { return }
    let tools = PencilTools.shared
    let picker = tools.picker(for: self, inks: inks, width: size / 2 + 2)
    if !hasTools {
      hasTools = true
      if let chosen = tools.chosen { toolsChose(chosen) }
    }
    picker.setVisible(true, forFirstResponder: self)
    guard !isFirstResponder else { return }
    let current = FirstResponder.current
    if current == nil || current is PencilView { becomeFirstResponder() }
  }

  private func hideTools() {
    guard hasTools else { return }
    hasTools = false
    let tools = PencilTools.shared
    tools.forget(self)
    let wasFirst = isFirstResponder
    if wasFirst { resignFirstResponder() }
    tools.hide(for: self)
    if wasFirst { DispatchQueue.main.async { tools.claimByAnother() } }
  }

  /// Hears what's chosen in the palette, to tell JavaScript.
  func toolsChose(_ chosen: PencilTools.Chosen) {
    switch chosen {
    case let .tool(tool, colour):
      var event: [String: Any] = ["tool": tool.rawValue]
      if let colour { event["colour"] = colour }
      onToolChosen(event)
    case let .mouseDraws(drawing):
      onMouseDrawsChosen(["mouseDraws": drawing])
    }
  }

  /// Chooses a tool in the palette, as development links do.
  func chooseTool(_ tool: String, colour: Int) {
    PencilTools.shared.choose(PencilTool(rawValue: tool) ?? .pen, colour: colour)
  }

  @objc private func textEnded() {
    DispatchQueue.main.async { [weak self] in self?.claimTools() }
  }

  @objc private func hovered(_ recognizer: UIHoverGestureRecognizer) {
    switch recognizer.state {
    case .began, .changed:
      guard !hovering, recognizer.zOffset > 0 else { return }
      hovering = true
      onPencilSeen()
    default:
      hovering = false
    }
  }

  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    true
  }

  // MARK: Where PencilKit draws

  private struct Viewport {
    var origin: CGPoint
    var screen: CGSize
    var zoom: CGFloat

    func isSame(as other: Viewport) -> Bool {
      abs(zoom - other.zoom) < 1e-6 && abs(origin.x - other.origin.x) < 1e-3
        && abs(origin.y - other.origin.y) < 1e-3 && screen == other.screen
    }
  }

  private func enclosingScrollView() -> UIScrollView? {
    ancestors.lazy.compactMap { $0 as? UIScrollView }.first
  }

  private func currentViewport() -> Viewport? {
    guard let scroll, scroll.bounds.width > 0 else { return nil }
    let shown = scroll.convert(scroll.bounds, to: self)
    guard shown.width > 0 else { return nil }
    return Viewport(origin: shown.origin, screen: scroll.bounds.size, zoom: scroll.bounds.width / shown.width)
  }

  private func place(at viewport: Viewport) {
    canvas.setZoomScale(viewport.zoom, animated: false)
    canvas.contentSize = CGSize(width: bounds.width * viewport.zoom, height: bounds.height * viewport.zoom)
    let margin = max(viewport.screen.width, viewport.screen.height) * 2
    canvas.contentInset = UIEdgeInsets(top: margin, left: margin, bottom: margin, right: margin)
    canvas.transform = .identity
    canvas.bounds.size = viewport.screen
    canvas.layer.position = viewport.origin
    canvas.transform = CGAffineTransform(scaleX: 1 / viewport.zoom, y: 1 / viewport.zoom)
    canvas.pinchGestureRecognizer?.isEnabled = false
    canvas.panGestureRecognizer.isEnabled = false
    canvas.contentOffset = CGPoint(x: viewport.origin.x * viewport.zoom, y: viewport.origin.y * viewport.zoom)
    placedAt = viewport
  }

  @objc private func tick() {
    ticks += 1
    stopAwaitingStrokesNeverAdded()
    guard let scroll else { return }
    let zoomed = scroll.delegate?.viewForZooming?(in: scroll)
    let moving = scroll.isTracking || scroll.isDragging || scroll.isZooming || scroll.isDecelerating
      || scroll.isZoomBouncing || isAnimating(scroll.layer) || isAnimating(zoomed?.layer)
    stillTicks = moving ? 0 : stillTicks + 1
    if stillTicks >= 2, !strokeInFlight, handedOff.isEmpty, let viewport = currentViewport(),
      placedAt.map({ !$0.isSame(as: viewport) }) ?? true
    {
      place(at: viewport)
    }
    letGoOfDrawnStrokes()
  }

  private func isAnimating(_ layer: CALayer?) -> Bool {
    !(layer?.animationKeys() ?? []).isEmpty
  }

  private var strokeInFlight: Bool {
    touching || writing || strokesAwaited > 0
  }

  private func stopAwaitingStrokesNeverAdded() {
    guard strokesAwaited > 0, !touching, !writing,
      CACurrentMediaTime() - liftedAt > Self.secondsToAwaitStroke
    else { return }
    strokesAwaited = 0
  }

  // MARK: Strokes

  private func applyTool() {
    canvas.drawingGestureRecognizer.isEnabled = tool != .eraser
    guard tool != .eraser else { return }
    let ink: PKInk.InkType = tool == .monoline ? .monoline : .pen
    canvas.tool = PKInkingTool(ink, color: Self.color(colour), width: size / 2 + 2)
  }

  func canvasViewDidBeginUsingTool(_ canvasView: PKCanvasView) {
    writing = true
    strokesAwaited += 1
  }

  func canvasViewDidEndUsingTool(_ canvasView: PKCanvasView) {
    writing = false
    liftedAt = CACurrentMediaTime()
  }

  func canvasViewDrawingDidChange(_ canvasView: PKCanvasView) {
    let strokes = canvasView.drawing.strokes
    defer { knownStrokes = strokes.count }
    guard strokes.count > knownStrokes else { return }
    strokesAwaited = max(0, strokesAwaited - (strokes.count - knownStrokes))
    for stroke in strokes[knownStrokes...] {
      nextHandoff += 1
      handedOff.append((nextHandoff, nil))
      onStrokeDrawn(event(for: stroke, handoff: nextHandoff))
    }
  }

  /// Skia drew every stroke up to hand-off `handoff`.
  func strokeDrawn(_ handoff: Int) {
    for index in handedOff.indices where handedOff[index].handoff <= handoff {
      if handedOff[index].drawnAt == nil { handedOff[index].drawnAt = ticks }
    }
  }

  private func letGoOfDrawnStrokes() {
    guard !strokeInFlight else { return }
    let drawn = handedOff.prefix { entry in
      entry.drawnAt.map { ticks - $0 > Self.ticksToKeepDrawnStrokes } ?? false
    }
    guard !drawn.isEmpty else { return }
    var drawing = canvas.drawing
    drawing.strokes.removeFirst(min(drawn.count, drawing.strokes.count))
    knownStrokes = drawing.strokes.count
    canvas.drawing = drawing
    handedOff.removeFirst(drawn.count)
  }

  private func event(for stroke: PKStroke, handoff: Int) -> [String: Any] {
    var x: [Double] = [], y: [Double] = [], time: [Double] = []
    var force: [Double] = [], altitude: [Double] = [], azimuth: [Double] = []
    for point in stroke.path {
      let location = point.location.applying(stroke.transform)
      x.append(Double(location.x))
      y.append(Double(location.y))
      time.append(point.timeOffset * 1000)
      force.append(min(1, Double(point.force) / Self.pencilMaximumForce))
      altitude.append(Double(point.altitude))
      azimuth.append(Double(point.azimuth))
    }
    let monoline = stroke.ink.inkType == .monoline
    let byPencil = !drawsWithMouse
    return [
      "handoff": handoff,
      "drawnAt": stroke.path.creationDate.timeIntervalSince1970 * 1000,
      "input": byPencil ? "pencil" : "finger",
      "tool": monoline ? "monoline" : "pen",
      "colour": colour,
      "size": size,
      "x": x, "y": y, "time": time,
      "force": byPencil ? force : [], "altitude": byPencil ? altitude : [],
      "azimuth": byPencil ? azimuth : [],
    ]
  }

  private static func color(_ rgb: Int) -> UIColor {
    UIColor(
      red: CGFloat((rgb >> 16) & 0xff) / 255, green: CGFloat((rgb >> 8) & 0xff) / 255,
      blue: CGFloat(rgb & 0xff) / 255, alpha: 1)
  }
}
