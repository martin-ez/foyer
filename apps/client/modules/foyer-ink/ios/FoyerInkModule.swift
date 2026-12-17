import ExpoModulesCore

/// The Apple Pencil's views: over a page, which draws the stroke being written, and over a field,
/// which turns handwriting into typed text.
public class FoyerInkModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FoyerInk")

    Events("onPaletteMoved")

    OnCreate {
      let module = WeakModule(self)
      DispatchQueue.main.async {
        PencilTools.shared.paletteMoved = { lying in
          module.value?.sendEvent("onPaletteMoved", Self.body(of: lying))
        }
      }
    }

    Constant("isSimulator") { () -> Bool in
      #if targetEnvironment(simulator)
        return true
      #else
        return false
      #endif
    }

    View(PencilView.self) {
      Events("onStrokeDrawn", "onErase", "onPencilSeen", "onToolChosen", "onMouseDrawsChosen")

      Prop("tool") { (view: PencilView, tool: String) in
        view.tool = PencilTool(rawValue: tool) ?? .pen
      }
      Prop("colour") { (view: PencilView, colour: Int) in
        view.colour = colour
      }
      Prop("size") { (view: PencilView, size: Double) in
        view.size = size
      }
      Prop("mouseDraws") { (view: PencilView, mouseDraws: Bool) in
        view.mouseDraws = mouseDraws
      }
      Prop("showsTools") { (view: PencilView, showsTools: Bool) in
        view.showsTools = showsTools
      }
      Prop("inks") { (view: PencilView, inks: [Int]) in
        view.inks = inks
      }

      AsyncFunction("strokeDrawn") { (view: PencilView, handoff: Int) in
        view.strokeDrawn(handoff)
      }
      AsyncFunction("chooseTool") { (view: PencilView, tool: String, colour: Int) in
        view.chooseTool(tool, colour: colour)
      }
    }

    View(SharpZoomView.self) {
      Events("onRest")
    }

    View(PencilTouchView.self) {
      Events("onTouch")
    }

    Constant("readsHandwriting") { () -> Bool in
      if #available(iOS 27.0, *) { return HandwritingView.readsDeviceLanguage() }
      return false
    }

    View(HandwritingView.self) {
      Events("onStroke", "onWriting", "onTap")

      Prop("colour") { (view: HandwritingView, colour: Int) in
        view.colour = colour
      }
      Prop("size") { (view: HandwritingView, size: Double) in
        view.size = size
      }
      Prop("mouseDraws") { (view: HandwritingView, mouseDraws: Bool) in
        view.mouseDraws = mouseDraws
      }

      AsyncFunction("read") { (view: HandwritingView, ids: [String], promise: Promise) in
        view.read(ids) { text in promise.resolve(text as Any?) }
      }
      AsyncFunction("fade") { (view: HandwritingView, ids: [String], duration: Double) in
        view.fade(ids, duration: duration)
      }
      AsyncFunction("remove") { (view: HandwritingView, ids: [String]) in
        view.remove(ids)
      }
      AsyncFunction("focusField") { (view: HandwritingView) in
        view.focusField()
      }
    }
  }

  private static func body(of lying: PencilTools.PaletteLying?) -> [String: Any?] {
    guard let lying else { return ["shown": false] }
    return [
      "shown": true,
      "x": lying.frame.minX, "y": lying.frame.minY,
      "width": lying.frame.width, "height": lying.frame.height,
      "windowWidth": lying.window.width, "windowHeight": lying.window.height,
    ]
  }
}

private final class WeakModule: @unchecked Sendable {
  weak var value: FoyerInkModule?

  init(_ value: FoyerInkModule) {
    self.value = value
  }
}
