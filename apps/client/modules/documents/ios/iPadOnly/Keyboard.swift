import UIKit

/// The keys of a keyboard attached to the iPad, as `KeysView` hears them.
extension KeyPress {
  init?(_ command: UIKeyCommand) {
    guard let input = command.input else { return nil }
    self.init(names[input] ?? input, held: command.modifierFlags)
  }

  init?(_ key: UIKey) {
    let isWithCommand = !key.modifierFlags.isDisjoint(with: [.command, .control])
    let typed = isWithCommand ? key.charactersIgnoringModifiers : key.characters
    guard let name = named[key.keyCode] ?? (typed.count == 1 ? typed : nil) else { return nil }
    self.init(name, held: key.modifierFlags)
  }

  /// What hears the key wherever the caret is, before iPadOS does anything with it.
  func command(titled title: String?, _ action: Selector) -> UIKeyCommand {
    let input = names.first { $0.value == name }?.key ?? name
    let command = UIKeyCommand(input: input, modifierFlags: held, action: action)
    command.wantsPriorityOverSystemBehavior = true
    if let title { command.discoverabilityTitle = title }
    return command
  }
}

/// What a keyboard's keys do in the field with the caret.
extension WritingField {
  /// Whether a key does something here that only the app can do.
  func takes(_ key: KeyPress) -> Bool {
    guard let field, key.held.isEmpty else { return false }
    if listKeys.contains(key.name) { return true }
    guard field.selectedRange.length == 0, field.markedTextRange == nil else { return false }
    switch key.name {
    case "ArrowUp": return field.isInEndLine(towards: .up)
    case "ArrowDown": return field.isInEndLine(towards: .down)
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
}

extension TypedWords {
  fileprivate func isInEndLine(towards end: UITextLayoutDirection) -> Bool {
    guard let caret = selectedTextRange?.start else { return false }
    let middle = caretRect(for: caret).midY
    layoutManager.ensureLayout(for: textContainer)
    let words = layoutManager.usedRect(for: textContainer).maxY
    return end == .up ? middle < letters.line : middle > words - letters.line
  }
}

private let names = [
  "\r": "Enter",
  "\t": "Tab",
  UIKeyCommand.inputEscape: "Escape",
  UIKeyCommand.inputUpArrow: "ArrowUp",
  UIKeyCommand.inputDownArrow: "ArrowDown",
  UIKeyCommand.inputLeftArrow: "ArrowLeft",
  UIKeyCommand.inputRightArrow: "ArrowRight",
]

private let named: [UIKeyboardHIDUsage: String] = [
  .keyboardReturnOrEnter: "Enter",
  .keypadEnter: "Enter",
  .keyboardTab: "Tab",
  .keyboardEscape: "Escape",
  .keyboardDeleteOrBackspace: "Backspace",
  .keyboardUpArrow: "ArrowUp",
  .keyboardDownArrow: "ArrowDown",
  .keyboardLeftArrow: "ArrowLeft",
  .keyboardRightArrow: "ArrowRight",
]
