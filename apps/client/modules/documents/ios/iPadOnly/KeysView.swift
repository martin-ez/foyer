import ExpoModulesCore
import GameController
import UIKit

/// A shortcut of the app's, which iPadOS lists while someone holds ⌘, and when it can be pressed:
/// `always`, on the `page` or in its words but in no other field, or only in `words` or in the words
/// of a `row`.
struct Shortcut: Record {
  @Field var key = ""
  @Field var alt = false
  @Field var meta = false
  @Field var shift = false
  @Field var title: String?
  @Field var when = "always"

  var press: KeyPress {
    var held: UIKeyModifierFlags = []
    if alt { held.insert(.alternate) }
    if meta { held.insert(.command) }
    if shift { held.insert(.shift) }
    return KeyPress(key, held: held)
  }
}

/// Hears a keyboard for all the app's views, which are in it: the shortcuts and the keys a field
/// leaves to the app wherever the caret is, and every key while it's nowhere. It also says whether a
/// keyboard is attached.
final class KeysView: ExpoView {
  let onKey = EventDispatcher()
  let onAttached = EventDispatcher()

  var shortcuts: [Shortcut] = []

  private var wasAttached: Bool?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    let center = NotificationCenter.default
    for left in [
      UITextField.textDidEndEditingNotification, UITextView.textDidEndEditingNotification,
      UIWindow.didBecomeKeyNotification, UIApplication.didBecomeActiveNotification,
    ] {
      center.addObserver(self, selector: #selector(listenSoon), name: left, object: nil)
    }
    for changed in [NSNotification.Name.GCKeyboardDidConnect, .GCKeyboardDidDisconnect] {
      center.addObserver(self, selector: #selector(lookForKeyboard), name: changed, object: nil)
    }
  }

  override var canBecomeFirstResponder: Bool { true }

  override var editingInteractionConfiguration: UIEditingInteractionConfiguration { .none }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    guard window != nil else { return }
    listenSoon()
    lookForKeyboard()
  }

  override var keyCommands: [UIKeyCommand]? {
    let writing = WritingField.typing
    let first = writing == nil ? UIResponder.withFocus : nil
    let isInOther = first is UITextInput
    let heard = shortcuts.filter { shortcut in
      switch shortcut.when {
      case "page": return !isInOther
      case "words": return writing != nil
      case "row": return writing?.isTitle == false
      default: return true
      }
    }
    let arrows = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].map { KeyPress($0) }.filter {
      writing?.takes($0) ?? (first is UITextField && ["ArrowUp", "ArrowDown"].contains($0.name))
    }
    return heard.map { $0.press.command(titled: $0.title, #selector(pressed)) }
      + arrows.map { $0.command(titled: nil, #selector(pressed)) }
  }

  override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    guard isFirstResponder else { return super.pressesBegan(presses, with: event) }
    let heard = shortcuts.map(\.press)
    let rest = presses.filter { press in
      guard let key = press.key.flatMap({ KeyPress($0) }), !heard.contains(key) else { return true }
      onKey(key.body)
      return false
    }
    if !rest.isEmpty { super.pressesBegan(rest, with: event) }
  }

  @objc private func pressed(_ command: UIKeyCommand) {
    guard let key = KeyPress(command) else { return }
    guard let writing = WritingField.typing else { return onKey(key.body) }
    writing.takeCorrection()
    writing.press(key)
  }

  @objc private func listenSoon() {
    DispatchQueue.main.async { [weak self] in
      guard let self, self.window?.isKeyWindow == true, UIResponder.withFocus == nil else { return }
      self.becomeFirstResponder()
    }
  }

  @objc private func lookForKeyboard() {
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      let isAttached = GCKeyboard.coalesced != nil
      guard isAttached != self.wasAttached else { return }
      self.wasAttached = isAttached
      self.onAttached(["attached": isAttached])
    }
  }
}

extension UIResponder {
  private static weak var found: UIResponder?

  fileprivate static var withFocus: UIResponder? {
    found = nil
    UIApplication.shared.sendAction(#selector(UIResponder.noteFocus), to: nil, from: nil, for: nil)
    return found
  }

  @objc private func noteFocus() {
    UIResponder.found = self
  }
}
