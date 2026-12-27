import UIKit

/// What someone types right after a key that only the app can answer, such as Return, which can take
/// the caret to another field. It's kept until the app has, and then typed where the caret is.
@MainActor final class HeldTyping {
  static let shared = HeldTyping()

  enum Typed {
    case words(String)
    case backspace
    case key(KeyPress)
  }

  private static let longestWait = 2.0

  private(set) var isWaiting = false
  private weak var asked: WritingField?
  private var count = 0
  private var kept: [Typed] = []
  private var givesUp: DispatchWorkItem?

  /// Starts keeping what's typed, until the app has seen `count` things of `field`.
  func wait(for field: WritingField, count: Int) {
    isWaiting = true
    asked = field
    self.count = count
    givesUp?.cancel()
    let givesUp = DispatchWorkItem { [weak self] in self?.settle() }
    self.givesUp = givesUp
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.longestWait, execute: givesUp)
  }

  /// Keeps something typed, and says whether it did: it doesn't while nothing is waited for.
  func keep(_ typed: Typed) -> Bool {
    if isWaiting { kept.append(typed) }
    return isWaiting
  }

  /// Notes that the app has seen `count` things of `field`.
  func answered(_ field: WritingField, count: Int) {
    if isWaiting, field === asked, count >= self.count { settleSoon() }
  }

  /// Types what was kept once React Native has shown all of the app's answer, the field that takes
  /// the caret included.
  func settleSoon() {
    let waitedFor = count
    DispatchQueue.main.async { [weak self] in
      guard let self, self.isWaiting, self.count == waitedFor else { return }
      self.settle()
    }
  }

  private func settle() {
    isWaiting = false
    givesUp?.cancel()
    guard WritingField.typing != nil else { return kept = [] }
    while !isWaiting, !kept.isEmpty { WritingField.typing?.type(kept.removeFirst()) }
  }
}
