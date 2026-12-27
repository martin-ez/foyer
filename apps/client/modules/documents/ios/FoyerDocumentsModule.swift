import ExpoModulesCore

/// What the documents app needs of iPadOS that React Native doesn't give: moves that keep their pace,
/// touches as pointers, where words lie, fields over drawn words, a keyboard's keys, watercolours and
/// the grain of the paper painted on the GPU, photos to add, and whether it's on a network.
public class FoyerDocumentsModule: Module {
  private let moves = ViewMoves()
  private let networks = Networks()
  @MainActor private lazy var photos = PhotoPicker()

  public func definition() -> ModuleDefinition {
    Name("FoyerDocuments")

    Events("onNetworks")

    OnStartObserving("onNetworks") {
      self.networks.follow { [weak self] isOnline in
        self?.sendEvent("onNetworks", ["isOnline": isOnline])
      }
    }

    OnStopObserving("onNetworks") {
      self.networks.stop()
    }

    Function("move") { (starts: [MoveStart], stops: [String]) in
      DispatchQueue.main.async { [weak self] in
        guard let self else { return }
        self.moves.stop(stops)
        self.moves.start(starts) { self.appContext?.findView(withTag: $0, ofType: UIView.self) }
      }
    }

    Function("copyViews") { (copies: [ViewCopy]) in
      DispatchQueue.main.async { [weak self] in
        for copy in copies {
          self?.appContext?.findView(withTag: copy.into, ofType: CopyView.self)?.show(copy)
        }
      }
    }

    Function("holdScreen") { (tag: Int) in
      DispatchQueue.main.async { [weak self] in
        let view = self?.appContext?.findView(withTag: tag, ofType: UIView.self)
        if let window = view?.window { StillScreen.hold(window) }
      }
    }

    Function("showScreen") {
      DispatchQueue.main.async { StillScreen.letGo() }
    }

    Function("sendPointers") { (tag: Int) in
      DispatchQueue.main.async { [weak self] in
        guard let view = self?.appContext?.findView(withTag: tag, ofType: UIView.self) else { return }
        PointerTouches.send(from: view)
      }
    }

    Function("holdTouches") { (hold: Bool) in
      DispatchQueue.main.async { PointerTouches.hold(hold) }
    }

    Function("widthOfWords") { (words: String, family: String, size: Double, weight: Int) -> Double in
      WordWidth.of(words, family: family, size: size, weight: weight)
    }

    Function("placeInWords") {
      (words: String, letters: Letters, width: Double, x: Double, y: Double) -> Int in
      LaidWords(words, letters: letters, width: width).place(at: CGPoint(x: x, y: y))
    }

    Function("caretInWords") {
      (words: String, letters: Letters, width: Double, place: Int) -> [Double] in
      let caret = LaidWords(words, letters: letters, width: width).caret(before: place)
      return [caret.minX, caret.minY, caret.height]
    }

    Function("letRowsTakeTouches") { (take: Bool) in
      DispatchQueue.main.async { WritingField.rowsTakeTouches = take }
    }

    Function("widthsOfLines") {
      (words: String, set: WordsSet, within: Double) -> [Double] in
      WordWidth.ofLines(words, set, within: within)
    }

    Function("openStudio") { (options: StudioOptions, noise: Data) in
      DispatchQueue.main.async { Studio.shared.open(options, noise: noise) }
    }

    Function("preparePainting") { (order: PaintOrder) in
      DispatchQueue.main.async { Studio.shared.prepare(order) }
    }

    AsyncFunction("drawGrain") {
      (isDark: Bool, side: Int, density: Double, promise: Promise) in
      MainActor.assumeIsolated {
        Studio.shared.drawGrain(isDark: isDark, side: side, density: density) {
          promise.resolve($0)
        }
      }
    }.runOnQueue(.main)

    AsyncFunction("timePaintings") { (order: PaintOrder, times: Int, promise: Promise) in
      MainActor.assumeIsolated { PaintTrial.shared.time(order, times) { promise.resolve($0) } }
    }.runOnQueue(.main)

    AsyncFunction("openedBySkia") {
      MainActor.assumeIsolated { PaintTrial.shared.open() }
    }.runOnQueue(.main)

    AsyncFunction("whenOpened") { () -> Double in
      MainActor.assumeIsolated { PaintTrial.shared.opened }
    }.runOnQueue(.main)

    AsyncFunction("watchMain") {
      MainActor.assumeIsolated { PaintTrial.shared.watch() }
    }.runOnQueue(.main)

    AsyncFunction("mainWas") { () -> [Double] in
      MainActor.assumeIsolated { PaintTrial.shared.watched() }
    }.runOnQueue(.main)

    AsyncFunction("pickPhotos") { (promise: Promise) in
      MainActor.assumeIsolated {
        guard let screen = self.appContext?.utilities?.currentViewController() else {
          return promise.resolve([])
        }
        self.photos.pick(over: screen) { promise.resolve($0) }
      }
    }.runOnQueue(.main)

    AsyncFunction("makePicture") { (key: String, options: PictureOptions, promise: Promise) in
      MainActor.assumeIsolated {
        self.photos.read(key) { file, error in
          if file == nil, error != nil { return promise.resolve("inCloud") }
          promise.resolve(file.flatMap { HouseholdPicture.from($0, options) })
        }
      }
    }.runOnQueue(.main)

    View(PaintedView.self) {
      Prop("painting") { (view: PaintedView, painting: PaintOrder?) in
        view.painting = painting
      }
      Prop("soaks") { (view: PaintedView, soaks: Bool) in
        view.soaks = soaks
      }

      OnViewDidUpdateProps { (view: PaintedView) in
        view.follow()
      }
    }

    View(GrainView.self) {}

    View(WritingField.self) {
      Events("onTyped", "onChosen", "onEntered", "onTook", "onLeft", "onKey")

      Prop("words") { (view: WritingField, words: String) in
        view.words = words
      }
      Prop("seen") { (view: WritingField, seen: Int) in
        view.seen = seen
      }
      Prop("caret") { (view: WritingField, caret: [Int]) in
        view.caret = caret
      }
      Prop("asked") { (view: WritingField, asked: [Int]) in
        view.asked = asked
      }
      Prop("letters") { (view: WritingField, letters: Letters) in
        view.letters = letters
      }
      Prop("colour") { (view: WritingField, colour: UIColor) in
        view.colour = colour
      }
      Prop("label") { (view: WritingField, label: String) in
        view.label = label
      }
      Prop("isTitle") { (view: WritingField, isTitle: Bool) in
        view.isTitle = isTitle
      }
      Prop("listKeys") { (view: WritingField, listKeys: [String]) in
        view.listKeys = listKeys
      }

      OnViewDidUpdateProps { (view: WritingField) in
        view.settle()
      }

      AsyncFunction("leave") { (view: WritingField) in
        view.leave()
      }
    }

    View(KeysView.self) {
      Events("onKey", "onAttached")

      Prop("shortcuts") { (view: KeysView, shortcuts: [Shortcut]) in
        view.shortcuts = shortcuts
      }
    }

    View(CopyView.self) {}

    View(WindowControlsView.self) {
      Events("onRoom")
    }
  }
}
