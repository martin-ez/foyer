import ExpoModulesCore

/// What the documents app needs of iPadOS that React Native doesn't give: moves that keep their pace,
/// touches as pointers, the width of words, and pictures made pixel by pixel.
public class FoyerDocumentsModule: Module {
  private let moves = ViewMoves()

  public func definition() -> ModuleDefinition {
    Name("FoyerDocuments")

    Function("move") { (starts: [MoveStart], stops: [String]) in
      DispatchQueue.main.async { [weak self] in
        guard let self else { return }
        self.moves.stop(stops)
        self.moves.start(starts) { self.appContext?.findView(withTag: $0, ofType: UIView.self) }
      }
    }

    Function("sendPointers") { (tag: Int) in
      DispatchQueue.main.async { [weak self] in
        guard let view = self?.appContext?.findView(withTag: tag, ofType: UIView.self) else { return }
        PointerTouches.send(from: view)
      }
    }

    Function("widthOfWords") { (words: String, family: String, size: Double, weight: Int) -> Double in
      WordWidth.of(words, family: family, size: size, weight: weight)
    }

    Function("keepPicture") { (key: String, width: Int, height: Int, pixels: Data) in
      Pictures.shared.keep(key, width: width, height: height, pixels: pixels)
    }

    Function("forgetPicture") { (key: String) in
      Pictures.shared.forget(key)
    }

    View(PictureView.self) {
      Prop("picture") { (view: PictureView, picture: String?) in
        view.picture = picture
      }
    }
  }
}
