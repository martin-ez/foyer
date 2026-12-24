import ExpoModulesCore
import UIKit

/// A key someone pressed, by the name a browser gives it, with those they held.
struct KeyPress: Equatable {
  let name: String
  let held: UIKeyModifierFlags

  init(_ name: String, held: UIKeyModifierFlags = []) {
    self.name = name
    self.held = held.intersection([.command, .shift, .alternate, .control])
  }

  init?(_ command: UIKeyCommand) {
    guard let input = command.input else { return nil }
    self.init(Self.names[input] ?? input, held: command.modifierFlags)
  }

  init?(_ key: UIKey) {
    let isWithCommand = !key.modifierFlags.isDisjoint(with: [.command, .control])
    let typed = isWithCommand ? key.charactersIgnoringModifiers : key.characters
    guard let name = Self.named[key.keyCode] ?? (typed.count == 1 ? typed : nil) else { return nil }
    self.init(name, held: key.modifierFlags)
  }

  /// What hears the key wherever the caret is, before iPadOS does anything with it.
  func command(titled title: String?, _ action: Selector) -> UIKeyCommand {
    let input = Self.names.first { $0.value == name }?.key ?? name
    let command = UIKeyCommand(input: input, modifierFlags: held, action: action)
    command.wantsPriorityOverSystemBehavior = true
    if let title { command.discoverabilityTitle = title }
    return command
  }

  var body: [String: Any] {
    [
      "key": name,
      "altKey": held.contains(.alternate),
      "ctrlKey": held.contains(.control),
      "metaKey": held.contains(.command),
      "shiftKey": held.contains(.shift),
      "repeat": false,
    ]
  }

  private static let names = [
    "\r": "Enter",
    "\t": "Tab",
    UIKeyCommand.inputEscape: "Escape",
    UIKeyCommand.inputUpArrow: "ArrowUp",
    UIKeyCommand.inputDownArrow: "ArrowDown",
    UIKeyCommand.inputLeftArrow: "ArrowLeft",
    UIKeyCommand.inputRightArrow: "ArrowRight",
  ]

  private static let named: [UIKeyboardHIDUsage: String] = [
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
}
