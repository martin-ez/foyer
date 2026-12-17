import PencilKit
import UIKit

/// iPadOS's palette of the Pencil's tools, one for the app, with only Foyer's pens, even line and
/// eraser. It shows while a Pencil's view is the first responder, and tells every view what's
/// chosen in it, also by the Pencil's double tap or squeeze, which it answers as Settings say.
@MainActor
final class PencilTools: NSObject, PKToolPickerObserver {
  static let shared = PencilTools()

  /// What a view hears from the palette: a tool chosen, with its ink unless it's the eraser, or,
  /// in the simulator, whether the mouse draws.
  enum Chosen {
    case tool(PencilTool, colour: Int?)
    case mouseDraws(Bool)
  }

  private var picker: PKToolPicker?
  private var inkOfItem: [String: (tool: PencilTool, colour: Int)] = [:]
  private var eraserItem: PKToolPickerEraserItem?
  private let views = NSHashTable<PencilView>.weakObjects()
  private var mouseItem: UIBarButtonItem?
  private var mouseDraws = false
  private weak var paletteView: UIView?
  private var lying: PaletteLying?
  private var following: Timer?

  private static let autosaveName = "foyer-pencil-tools"
  private static let paletteIdentifier = "Drawing-Palette"

  /// Where the palette lies in its window, in the window's points, and how big the window is: read
  /// from the palette's own view, as PencilKit's `frameObscured(in:)` is null while it can move.
  struct PaletteLying: Equatable {
    var frame: CGRect
    var window: CGSize
  }

  /// Hears where the palette lies each time that changes, and nil once it hides. iPadOS says
  /// nothing as someone moves the palette, so it's looked at a few times a second while it shows.
  var paletteMoved: ((PaletteLying?) -> Void)?

  /// The palette, made the first time a view asks, with the pen in each of `inks` and the even
  /// line in the first, `width` wide as PencilKit measures it. The view hears what's chosen in it
  /// while it's in a window.
  func picker(for view: PencilView, inks: [Int], width: Double) -> PKToolPicker {
    views.add(view)
    if let picker { return picker }
    let pens = inks.map { ink in
      inkingItem(.pen, ink: ink, width: width, identifier: "pen \(ink)")
    }
    let evenLine = inkingItem(
      .monoline, ink: inks.first ?? 0, width: width, identifier: "even line")
    let eraser = PKToolPickerEraserItem(type: .vector)
    let picker = PKToolPicker(toolItems: pens + [evenLine, eraser])
    picker.colorUserInterfaceStyle = .light
    picker.overrideUserInterfaceStyle = .light
    picker.showsDrawingPolicyControls = false
    picker.stateAutosaveName = Self.autosaveName
    #if targetEnvironment(simulator)
      let mouse = UIBarButtonItem(
        title: "Draw with the mouse", image: UIImage(systemName: "computermouse"),
        primaryAction: UIAction { [weak self] _ in self?.toggleMouse() }, menu: nil)
      mouse.isSelected = mouseDraws
      picker.accessoryItem = mouse
      mouseItem = mouse
    #endif
    picker.addObserver(self)
    eraserItem = eraser
    self.picker = picker
    return picker
  }

  /// Stops telling `view` what's chosen, once it no longer shows the palette.
  func forget(_ view: PencilView) {
    views.remove(view)
  }

  /// Stops showing the palette while `view` is the first responder.
  func hide(for view: PencilView) {
    picker?.setVisible(false, forFirstResponder: view)
  }

  /// Shows the palette over another view that shows it, such as a page still open beside one that
  /// closed.
  func claimByAnother() {
    for view in views.allObjects {
      view.claimTools()
      if view.isFirstResponder { return }
    }
  }

  /// What's chosen in the palette now, such as the tool it kept from the last time the app ran.
  var chosen: Chosen? {
    guard let picker else { return nil }
    return chosen(in: picker)
  }

  /// Chooses the tool `tool` in the palette, in the ink `colour` if it's the pen, and tells the
  /// views showing it, as when someone chooses it.
  func choose(_ tool: PencilTool, colour: Int) {
    guard let picker else { return }
    let identifier: String?
    switch tool {
    case .eraser: identifier = eraserItem?.identifier
    case .monoline: identifier = "even line"
    case .pen: identifier = inkOfItem["pen \(colour)"] == nil ? nil : "pen \(colour)"
    }
    guard let identifier, identifier != picker.selectedToolItemIdentifier else { return }
    picker.selectedToolItemIdentifier = identifier
    if let chosen = chosen(in: picker) { tell(chosen) }
  }

  /// Shows on the palette, in the simulator, whether the mouse draws.
  func showMouse(drawing: Bool) {
    mouseDraws = drawing
    mouseItem?.isSelected = drawing
  }

  func toolPickerSelectedToolItemDidChange(_ toolPicker: PKToolPicker) {
    guard let chosen = chosen(in: toolPicker) else { return }
    tell(chosen)
  }

  func toolPickerVisibilityDidChange(_ toolPicker: PKToolPicker) {
    following?.invalidate()
    following = nil
    if toolPicker.isVisible {
      let timer = Timer(timeInterval: 0.25, repeats: true) { _ in
        MainActor.assumeIsolated { PencilTools.shared.measurePalette() }
      }
      RunLoop.main.add(timer, forMode: .common)
      following = timer
    }
    measurePalette()
  }

  private func measurePalette() {
    let now = picker?.isVisible == true ? paletteLying() : nil
    guard now != lying else { return }
    lying = now
    paletteMoved?(now)
  }

  private func paletteLying() -> PaletteLying? {
    let found = paletteView?.window == nil ? findPaletteOutsideOurWindows() : paletteView
    guard let view = found, let window = view.window, !view.isHidden, view.alpha > 0 else {
      return nil
    }
    paletteView = view
    let frame = view.convert(view.bounds, to: window).intersection(window.bounds).integral
    if frame.isNull || frame.isEmpty { return nil }
    return PaletteLying(frame: frame, window: window.bounds.size)
  }

  private func findPaletteOutsideOurWindows() -> UIView? {
    let ours = Set(views.allObjects.compactMap { $0.window.map(ObjectIdentifier.init) })
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
      .filter { !ours.contains(ObjectIdentifier($0)) }
    for window in windows {
      var looking: [UIView] = [window]
      while let view = looking.popLast() {
        if view.accessibilityIdentifier == Self.paletteIdentifier { return view }
        looking.append(contentsOf: view.subviews)
      }
    }
    return nil
  }

  private func chosen(in picker: PKToolPicker) -> Chosen? {
    let item = picker.selectedToolItem
    if item is PKToolPickerEraserItem { return .tool(.eraser, colour: nil) }
    guard let ink = inkOfItem[item.identifier] else { return nil }
    return .tool(ink.tool, colour: ink.colour)
  }

  private func toggleMouse() {
    showMouse(drawing: !mouseDraws)
    tell(.mouseDraws(mouseDraws))
  }

  private func tell(_ chosen: Chosen) {
    for view in views.allObjects { view.toolsChose(chosen) }
  }

  private func inkingItem(_ type: PKInk.InkType, ink: Int, width: Double, identifier: String)
    -> PKToolPickerInkingItem
  {
    let item = PKToolPickerInkingItem(
      type: type, color: Self.color(ink), width: CGFloat(width), identifier: identifier)
    item.allowsColorSelection = false
    inkOfItem[identifier] = (type == .monoline ? .monoline : .pen, ink)
    return item
  }

  /// The opaque colour `rgb`, as 0xRRGGBB.
  static func color(_ rgb: Int) -> UIColor {
    UIColor(
      red: CGFloat((rgb >> 16) & 0xff) / 255, green: CGFloat((rgb >> 8) & 0xff) / 255,
      blue: CGFloat(rgb & 0xff) / 255, alpha: 1)
  }
}

/// Finds the app's first responder, which UIKit doesn't say outright: an action sent to no one
/// goes to it first.
@MainActor
enum FirstResponder {
  fileprivate static weak var found: UIResponder?

  static var current: UIResponder? {
    found = nil
    UIApplication.shared.sendAction(
      #selector(UIResponder.foyerFoundFirstResponder), to: nil, from: nil, for: nil)
    return found
  }
}

extension UIResponder {
  @objc fileprivate func foyerFoundFirstResponder() {
    FirstResponder.found = self
  }
}
