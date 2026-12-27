import UIKit

/// A key someone pressed, by the name a browser gives it, with those they held.
struct KeyPress: Equatable {
  let name: String
  let held: UIKeyModifierFlags

  init(_ name: String, held: UIKeyModifierFlags = []) {
    self.name = name
    self.held = held.intersection([.command, .shift, .alternate, .control])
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
}
