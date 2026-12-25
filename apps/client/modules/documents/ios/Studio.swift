import ExpoModulesCore

/// What the app paints with: the text of its shaders, how much of a painting has soaked in at each
/// 60th of a second, and how many milliseconds one that comes late takes to appear.
struct StudioOptions: Record {
  @Field var shaders = ""
  @Field var soaking: [Double] = []
  @Field var appearing = 0.0
}

/// Has the paintings of the app painted, one after the other and off the main thread, those on the
/// screen first. A view that asks faster than it can be painted gets the last one it asked for next.
@MainActor
final class Studio {
  static let shared = Studio()

  private(set) var options = StudioOptions()
  private(set) var grain: UIImage?

  private let queue = DispatchQueue(
    label: "paint", qos: .userInteractive, autoreleaseFrequency: .workItem)
  private var painter: Painter?
  private var isPainting = false
  private var asking: [PaintedView] = []
  private var toPrepare: [PaintOrder] = []
  private var grainAsked: GrainAsked?
  private var grainViews = NSHashTable<GrainView>.weakObjects()
  private var shelf = PictureShelf()

  private init() {
    let centre = NotificationCenter.default
    centre.addObserver(
      forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
    ) { _ in
      MainActor.assumeIsolated { Studio.shared.goOn() }
    }
    centre.addObserver(
      forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main
    ) { _ in
      MainActor.assumeIsolated { Studio.shared.shelf = PictureShelf() }
    }
  }

  /// Whether it's ready to paint, which it is soon after it opened.
  var isOpen: Bool { painter != nil }

  /// Gets ready to paint, then paints what was asked for until then.
  func open(_ options: StudioOptions, noise: Data) {
    self.options = options
    queue.async {
      do {
        let painter = try Painter(shaders: options.shaders, noise: noise)
        DispatchQueue.main.async {
          self.painter = painter
          self.goOn()
        }
      } catch {
        log.error("The GPU can't paint: \(error)")
      }
    }
  }

  /// Shows on `view` what it's to show now, at once when that's been painted before.
  func ask(_ view: PaintedView) {
    guard let order = view.painting else { return }
    if !view.isSoaking, let picture = shelf.look(order.key) {
      leave(view)
      return view.show(picture, of: order, soaked: 1)
    }
    if !asking.contains(view) { asking.append(view) }
    goOn()
  }

  /// Paints nothing more for `view`.
  func leave(_ view: PaintedView) {
    asking.removeAll { $0 == view }
  }

  /// Paints `order` before anything shows it, once nothing else is asked for and if there's room.
  func prepare(_ order: PaintOrder) {
    toPrepare.append(order)
    goOn()
  }

  /// Draws the grain of the paper on every view for it, then calls `done`, with whether it's what
  /// they show. When it's asked again first, they show that instead.
  func drawGrain(isDark: Bool, side: Int, density: Double, done: @escaping (Bool) -> Void) {
    grainAsked?.done(false)
    grainAsked = GrainAsked(isDark: isDark, side: side, density: density, done: done)
    goOn()
  }

  /// Shows the grain on `view`, now and whenever it's drawn again.
  func follow(_ view: GrainView) {
    grainViews.add(view)
    view.show(grain)
  }

  private func goOn() {
    guard let painter, !isPainting else { return }
    let onScreen = asking.first(where: \.isOnScreen)
    if onScreen == nil, let grainAsked {
      draw(grainAsked, with: painter)
    } else if let view = onScreen ?? asking.first, let order = view.painting {
      paint(order, soaked: view.soaked, with: painter)
    } else if let order = nextToPrepare() {
      paint(order, soaked: 1, with: painter)
    }
  }

  private func paint(_ order: PaintOrder, soaked: Double, with painter: Painter) {
    isPainting = true
    queue.async {
      painter.paint(order, soaked: soaked) { picture in
        DispatchQueue.main.async { self.finish(order, soaked: soaked, picture) }
      }
    }
  }

  private func finish(_ order: PaintOrder, soaked: Double, _ picture: IOSurfaceRef?) {
    isPainting = false
    guard let picture else { return }
    if soaked == 1 { shelf.keep(picture, under: order.key) }
    let views = asking.filter {
      $0.painting?.place == order.place && $0.isSoaking == (soaked < 1)
    }
    for view in views {
      view.show(picture, of: order, soaked: soaked)
      leave(view)
      if view.painting?.key != order.key { asking.append(view) }
    }
    goOn()
  }

  private func draw(_ asked: GrainAsked, with painter: Painter) {
    isPainting = true
    grainAsked = nil
    queue.async {
      let image = painter.grain(isDark: asked.isDark, side: asked.side, density: asked.density)
      DispatchQueue.main.async { self.finish(asked, image) }
    }
  }

  private func finish(_ asked: GrainAsked, _ image: CGImage?) {
    isPainting = false
    guard let image else {
      if grainAsked == nil { grainAsked = asked } else { asked.done(false) }
      return
    }
    grain = UIImage(cgImage: image, scale: asked.density, orientation: .up)
      .resizableImage(withCapInsets: .zero, resizingMode: .tile)
    for view in grainViews.allObjects { view.show(grain) }
    asked.done(true)
    goOn()
  }

  private func nextToPrepare() -> PaintOrder? {
    while !toPrepare.isEmpty {
      let order = toPrepare.removeFirst()
      if shelf.look(order.key) == nil, shelf.hasRoom(for: order) { return order }
    }
    return nil
  }

  private struct GrainAsked {
    let isDark: Bool
    let side: Int
    let density: Double
    let done: (Bool) -> Void
  }
}

/// Keeps the pictures painted last, up to a number of bytes, to show them again without painting.
struct PictureShelf {
  private static let most = 32 * 1024 * 1024
  private var kept: [(key: String, picture: IOSurfaceRef)] = []

  /// The picture kept under `key`, which counts as used last from now on.
  mutating func look(_ key: String) -> IOSurfaceRef? {
    guard let index = kept.firstIndex(where: { $0.key == key }) else { return nil }
    kept.append(kept.remove(at: index))
    return kept.last?.picture
  }

  mutating func keep(_ picture: IOSurfaceRef, under key: String) {
    kept.removeAll { $0.key == key }
    kept.append((key, picture))
    while bytes > Self.most { kept.removeFirst() }
  }

  /// Whether a picture that large fits without letting go of another.
  func hasRoom(for order: PaintOrder) -> Bool {
    bytes + order.width * order.height * 4 <= Self.most
  }

  private var bytes: Int { kept.reduce(0) { $0 + IOSurfaceGetAllocSize($1.picture) } }
}
