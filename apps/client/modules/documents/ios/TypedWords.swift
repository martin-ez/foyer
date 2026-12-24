import UIKit

/// What `TypedWords` asks of the field it's in.
@MainActor protocol TypedWordsOwner: AnyObject {
  /// Takes a Backspace, and says whether it did, so that nothing is deleted here.
  func takesBackspace() -> Bool
}

/// The words of a field, laid out as React Native draws them under it, with nothing to see but the
/// caret and what's chosen.
final class TypedWords: UITextView, NSTextStorageDelegate {
  weak var owner: TypedWordsOwner?

  var letters: Letters {
    didSet {
      attributes = letters.attributes
      let all = NSRange(location: 0, length: textStorage.length)
      textStorage.setAttributes(attributes, range: all)
      typingAttributes = attributes
    }
  }

  private(set) var isPasting = false
  private var attributes: [NSAttributedString.Key: Any]

  init(_ letters: Letters) {
    self.letters = letters
    attributes = letters.attributes
    let storage = NSTextStorage()
    let manager = UndrawnLetters()
    manager.usesFontLeading = false
    storage.addLayoutManager(manager)
    let container = Letters.container(width: 0)
    container.widthTracksTextView = true
    manager.addTextContainer(container)
    super.init(frame: .zero, textContainer: container)
    storage.delegate = self
    typingAttributes = attributes
    backgroundColor = .clear
    isScrollEnabled = false
    clipsToBounds = false
    contentInsetAdjustmentBehavior = .never
    textContainerInset = .zero
    autocapitalizationType = .sentences
    spellCheckingType = .yes
    inlinePredictionType = .no
    smartInsertDeleteType = .no
    textDragInteraction?.isEnabled = false
    inputAssistantItem.leadingBarButtonGroups = []
    inputAssistantItem.trailingBarButtonGroups = []
    writingToolsBehavior = .none
    mathExpressionCompletionType = .no
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  /// iPadOS keeps nothing to take back: Foyer takes back what someone did, wherever they did it.
  override var undoManager: UndoManager? { nil }

  /// The caret is as tall as the letters, in the middle of its line.
  override func caretRect(for position: UITextPosition) -> CGRect {
    var caret = super.caretRect(for: position)
    let line = letters.line
    let row = max(0, (caret.midY / line).rounded(.down))
    caret.size.height = min(line, letters.font.lineHeight)
    caret.origin.y = (row + 0.5) * line - caret.height / 2
    return caret
  }

  override func deleteBackward() {
    if owner?.takesBackspace() != true { super.deleteBackward() }
  }

  override func paste(_ sender: Any?) {
    isPasting = true
    super.paste(sender)
    isPasting = false
  }

  /// Whether the caret is in the first line of the words, or the last.
  func isInLine(_ end: UITextLayoutDirection) -> Bool {
    guard let caret = selectedTextRange?.start else { return false }
    let middle = caretRect(for: caret).midY
    layoutManager.ensureLayout(for: textContainer)
    let words = layoutManager.usedRect(for: textContainer).maxY
    return end == .up ? middle < letters.line : middle > words - letters.line
  }

  func textStorage(
    _ textStorage: NSTextStorage, willProcessEditing edited: NSTextStorage.EditActions,
    range: NSRange, changeInLength: Int
  ) {
    if edited.contains(.editedCharacters) { textStorage.setAttributes(attributes, range: range) }
  }
}

/// Lays letters out without drawing them.
private final class UndrawnLetters: NSLayoutManager {
  override func drawGlyphs(forGlyphRange glyphsToShow: NSRange, at origin: CGPoint) {}
}
