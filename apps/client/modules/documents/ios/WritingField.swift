import ExpoModulesCore
import UIKit

/// The field over the words of a row or a title, which are drawn under it. It takes what someone
/// types and tells the app, which says what the words are from then on. Most of a page's fields never
/// take the caret, so what types is made only once one does.
final class WritingField: ExpoView, UITextViewDelegate, TypedWordsOwner {
  let onTyped = EventDispatcher()
  let onChosen = EventDispatcher()
  let onEntered = EventDispatcher()
  let onTook = EventDispatcher()
  let onLeft = EventDispatcher()
  let onKey = EventDispatcher()

  /// The field with the caret.
  private(set) static weak var typing: WritingField?
  /// Whether the fields of rows take touches, as those of titles always do.
  static var rowsTakeTouches = false

  private static let betweenRepeats = 0.15
  private static var lastBackspace: CFTimeInterval = 0

  /// The words as the app has them, once it had seen `seen` things typed here, with the caret where
  /// `caret` says.
  var words = ""
  var seen = 0
  var caret: [Int] = []
  /// The caret the app asks this field to take: which time it asks, from where and to where.
  var asked: [Int] = []
  var letters = Letters()
  var colour: UIColor?
  var label = ""
  var isTitle = false
  /// The keys that go through the list that's open.
  var listKeys: [String] = []

  private var field: TypedWords?
  private var told = ""
  private var toldChosen = NSRange()
  private var count = 0
  private var taken = 0
  private var isChanging = false

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isAccessibilityElement = true
  }

  /// Takes in what the app said last, unless someone typed here since, which it's still to answer.
  func settle() {
    accessibilityLabel = label
    accessibilityValue = words
    if UIAccessibility.isVoiceOverRunning { made() }
    if let field {
      look(field)
      if seen >= count, !isSame(told, words) { say(words) }
    }
    takeCaret()
    HeldTyping.shared.answered(self, count: seen)
  }

  /// Lets go of the caret.
  func leave() {
    field?.resignFirstResponder()
  }

  private func say(_ words: String) {
    guard let field else { return }
    isChanging = true
    field.text = words
    if caret.count == 2 { choose(caret[0], caret[1]) }
    isChanging = false
    told = words
    toldChosen = field.selectedRange
  }

  private func takeCaret() {
    guard asked.count == 3, asked[0] != taken, seen >= count, window != nil else { return }
    taken = asked[0]
    let field = made()
    isChanging = true
    if !field.isFirstResponder { field.becomeFirstResponder() }
    choose(asked[1], asked[2])
    isChanging = false
    toldChosen = field.selectedRange
    onTook(["asked": taken])
    HeldTyping.shared.settleSoon()
  }

  private func choose(_ from: Int, _ to: Int) {
    guard let field else { return }
    let length = field.textStorage.length
    let start = max(0, min(from, length))
    field.selectedRange = NSRange(location: start, length: max(start, min(to, length)) - start)
  }

  /// Types something that was kept.
  func type(_ typed: HeldTyping.Typed) {
    guard let field else { return }
    switch typed {
    case .words(let words):
      field.insertText(words)
      tell()
    case .backspace:
      field.deleteBackward()
      tell()
    case .key(let key):
      press(key)
    }
  }

  /// Whether a key does something here that only the app can do.
  func takes(_ key: KeyPress) -> Bool {
    guard let field, key.held.isEmpty else { return false }
    if listKeys.contains(key.name) { return true }
    guard field.selectedRange.length == 0, field.markedTextRange == nil else { return false }
    switch key.name {
    case "ArrowUp": return field.isInLine(.up)
    case "ArrowDown": return field.isInLine(.down)
    default: return false
    }
  }

  /// Takes the correction iPadOS offers for the last word, as a Space would, before a key can take
  /// the caret somewhere else.
  func takeCorrection() {
    guard let field, !HeldTyping.shared.isWaiting else { return }
    field.inputDelegate?.selectionWillChange(field)
    field.inputDelegate?.selectionDidChange(field)
  }

  /// Tells the app of a key, and keeps what's typed until it has answered.
  func press(_ key: KeyPress, isRepeated: Bool = false) {
    guard let field, !HeldTyping.shared.keep(.key(key)) else { return }
    count += 1
    HeldTyping.shared.wait(for: self, count: count)
    let chosen = field.selectedRange
    let more: [String: Any] = [
      "words": told, "from": chosen.lowerBound, "to": chosen.upperBound, "count": count,
      "repeat": isRepeated,
    ]
    onKey(key.body.merging(more) { $1 })
  }

  func takesBackspace() -> Bool {
    let now = CACurrentMediaTime()
    let isRepeated = now - Self.lastBackspace < Self.betweenRepeats
    Self.lastBackspace = now
    if HeldTyping.shared.keep(.backspace) { return true }
    guard let field, field.markedTextRange == nil, field.selectedRange == NSRange() else {
      return false
    }
    press(KeyPress("Backspace"), isRepeated: isRepeated)
    return true
  }

  private func tell() {
    guard let field, !isChanging else { return }
    let now = field.text ?? ""
    guard !isSame(now, told) else { return tellChosen() }
    toldChosen = field.selectedRange
    tell(now, caret: toldChosen.upperBound)
    told = now
  }

  private func tell(_ now: String, caret: Int) {
    count += 1
    onTyped(["words": now, "before": told, "caret": caret, "count": count])
  }

  private func tellChosen() {
    guard let field, !isChanging, field.isFirstResponder else { return }
    let chosen = field.selectedRange
    guard chosen != toldChosen, isSame(field.text ?? "", told) else { return }
    toldChosen = chosen
    onChosen(["words": told, "from": chosen.lowerBound, "to": chosen.upperBound])
  }

  func textView(
    _ textView: UITextView, shouldChangeTextIn range: NSRange, replacementText text: String
  ) -> Bool {
    let isPasting = field?.isPasting ?? false
    if text == "\n", !isPasting {
      press(KeyPress("Enter"))
      return false
    }
    let isCorrection = !text.isEmpty && range != textView.selectedRange
    if isCorrection, HeldTyping.shared.isWaiting { return false }
    if text == "\t" || HeldTyping.shared.keep(text.isEmpty ? .backspace : .words(text)) {
      return false
    }
    guard text.rangeOfCharacter(from: .newlines) != nil else { return true }
    let now = (told as NSString).replacingCharacters(in: range, with: text)
    tell(now, caret: range.location + text.utf16.count)
    HeldTyping.shared.wait(for: self, count: count)
    return false
  }

  func textViewDidChange(_ textView: UITextView) {
    tell()
  }

  func textViewDidChangeSelection(_ textView: UITextView) {
    tellChosen()
  }

  func textViewDidBeginEditing(_ textView: UITextView) {
    Self.typing = self
    guard !isChanging else { return }
    toldChosen = textView.selectedRange
    onEntered(["from": toldChosen.lowerBound, "to": toldChosen.upperBound])
  }

  func textViewDidEndEditing(_ textView: UITextView) {
    if Self.typing === self { Self.typing = nil }
    DispatchQueue.main.async { [weak self] in
      if Self.typing == nil { self?.onLeft() }
    }
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    let takesTouches = isTitle || Self.rowsTakeTouches || Self.typing === self
    guard takesTouches, self.point(inside: point, with: event) else { return nil }
    made()
    return super.hitTest(point, with: event)
  }

  override func accessibilityActivate() -> Bool {
    made().becomeFirstResponder()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    takeCaret()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    field?.frame = bounds
  }

  @discardableResult private func made() -> TypedWords {
    if let field { return field }
    let field = TypedWords(letters)
    self.field = field
    field.owner = self
    field.delegate = self
    field.frame = bounds
    look(field)
    say(words)
    addSubview(field)
    isAccessibilityElement = false
    return field
  }

  private func look(_ field: TypedWords) {
    if !letters.isSame(as: field.letters) { field.letters = letters }
    if field.tintColor != colour { field.tintColor = colour }
    field.accessibilityLabel = label
  }

  private func isSame(_ one: String, _ other: String) -> Bool {
    (one as NSString).isEqual(to: other)
  }
}
