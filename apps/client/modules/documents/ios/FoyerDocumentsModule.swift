import ExpoModulesCore

/// What the documents app needs of iPadOS that React Native doesn't give: moves that keep their pace,
/// touches as pointers, the width of words, pictures made pixel by pixel, and photos to add.
public class FoyerDocumentsModule: Module {
  private let moves = ViewMoves()
  @MainActor private lazy var photos = PhotoPicker()

  public func definition() -> ModuleDefinition {
    Name("FoyerDocuments")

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

    Function("widthsOfLines") {
      (words: String, set: WordsSet, within: Double) -> [Double] in
      WordWidth.ofLines(words, set, within: within)
    }

    Function("keepPicture") { (key: String, width: Int, height: Int, pixels: Data) in
      Pictures.shared.keep(key, width: width, height: height, pixels: pixels)
    }

    Function("forgetPicture") { (key: String) in
      Pictures.shared.forget(key)
    }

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
        self.photos.read(key) { file in
          promise.resolve(file.flatMap { HouseholdPicture.from($0, options) })
        }
      }
    }.runOnQueue(.main)

    View(PictureView.self) {
      Prop("picture") { (view: PictureView, picture: String?) in
        view.picture = picture
      }
    }

    View(CopyView.self) {}

    View(WindowControlsView.self) {
      Events("onRoom")
    }
  }
}
