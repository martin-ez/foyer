package foyer.documents

import android.graphics.Color
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import foyer.documents.typing.WritingField
import foyer.documents.words.LaidWords
import foyer.documents.words.Letters

/** What the documents app needs of Android that React Native doesn't give: where words lie, and
 *  fields over drawn words. Moves, touches as pointers and photos do nothing yet. */
class FoyerDocumentsModule : Module() {
  private val context
    get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("FoyerDocuments")

    Function("move") { _: List<Map<String, Any?>>, _: List<String> -> }

    Function("copyViews") { _: List<Map<String, Any?>> -> }

    Function("holdScreen") { _: Int -> }

    Function("showScreen") {}

    Function("sendPointers") { _: Int -> }

    Function("holdTouches") { _: Boolean -> }

    Function("widthOfWords") { words: String, family: String, size: Double, weight: Int ->
      LaidWords.width(words, Letters(family, size, weight), context)
    }

    Function("placeInWords") { words: String, letters: Letters, width: Double, x: Double, y: Double ->
      LaidWords(words, letters, width, context).place(x, y)
    }

    Function("caretInWords") { words: String, letters: Letters, width: Double, place: Int ->
      val caret = LaidWords(words, letters, width, context).caret(place)
      listOf(caret.left, caret.top, caret.height())
    }

    Function("letRowsTakeTouches") { take: Boolean ->
      Handler(Looper.getMainLooper()).post { WritingField.rowsTakeTouches = take }
    }

    Function("widthsOfLines") { words: String, letters: Letters, within: Double ->
      LaidWords(words, letters, within, context).lineWidths()
    }

    AsyncFunction("pickPhotos") { -> emptyList<Map<String, String>>() }

    AsyncFunction("makePicture") { _: String, _: Map<String, Any?> -> null }

    View(WritingField::class) {
      Name("WritingField")

      Events("onTyped", "onChosen", "onEntered", "onTook", "onLeft", "onKey")

      Prop("words") { view: WritingField, words: String -> view.words = words }
      Prop("seen") { view: WritingField, seen: Int -> view.seen = seen }
      Prop("caret") { view: WritingField, caret: IntArray -> view.caret = caret }
      Prop("asked") { view: WritingField, asked: IntArray -> view.asked = asked }
      Prop("letters") { view: WritingField, letters: Letters -> view.letters = letters }
      Prop("colour") { view: WritingField, colour: Color -> view.colour = colour.toArgb() }
      Prop("label") { view: WritingField, label: String -> view.label = label }
      Prop("isTitle") { view: WritingField, isTitle: Boolean -> view.isTitle = isTitle }

      OnViewDidUpdateProps { view: WritingField -> view.settle() }

      AsyncFunction("leave") { view: WritingField -> view.leave() }
    }

    View(NothingYet::class) {
      Name("CopyView")
    }
  }
}
