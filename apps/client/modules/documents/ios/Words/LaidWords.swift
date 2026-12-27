import UIKit

/// Words laid out as React Native draws them, to find a place among them or how wide their lines are.
/// It needs no view, so it works on any thread.
struct LaidWords {
  private let storage: NSTextStorage
  private let manager = NSLayoutManager()
  private let container: NSTextContainer
  private let line: Double

  init(_ words: String, letters: Letters, width: Double) {
    storage = NSTextStorage(string: words, attributes: letters.attributes)
    container = Letters.container(width: width)
    line = letters.line
    manager.usesFontLeading = false
    manager.addTextContainer(container)
    storage.addLayoutManager(manager)
    manager.ensureLayout(for: container)
  }

  /// How many characters come before a point, counted as Swift's `utf16` does.
  func place(at point: CGPoint) -> Int {
    guard storage.length > 0 else { return 0 }
    var past: CGFloat = 0
    let at = manager.characterIndex(
      for: point, in: container, fractionOfDistanceBetweenInsertionPoints: &past)
    let letter = (storage.string as NSString).rangeOfComposedCharacterSequence(at: at)
    guard past > 0.5 else { return letter.location }
    return isLastOfLine(letter) ? letter.location : NSMaxRange(letter)
  }

  func lineWidths() -> [Double] {
    var widths: [Double] = []
    manager.enumerateLineFragments(forGlyphRange: manager.glyphRange(for: container)) {
      _, used, _, _, _ in widths.append(used.width)
    }
    return widths
  }

  /// Where the caret is before the character at `place`, as tall as its line.
  func caret(before place: Int) -> CGRect {
    let length = storage.length
    guard length > 0 else { return CGRect(x: 0, y: 0, width: 0, height: line) }
    let isAtEnd = place >= length
    let glyph = manager.glyphIndexForCharacter(at: isAtEnd ? length - 1 : max(0, place))
    let lies = manager.lineFragmentRect(forGlyphAt: glyph, effectiveRange: nil)
    let across =
      isAtEnd
      ? manager.boundingRect(
        forGlyphRange: NSRange(location: glyph, length: 1), in: container
      ).maxX
      : lies.minX + manager.location(forGlyphAt: glyph).x
    return CGRect(x: across, y: lies.minY, width: 0, height: lies.height)
  }

  private func isLastOfLine(_ letter: NSRange) -> Bool {
    let end = NSMaxRange(letter)
    guard end < storage.length else { return false }
    let glyph = manager.glyphIndexForCharacter(at: letter.location)
    var glyphs = NSRange()
    manager.lineFragmentRect(forGlyphAt: glyph, effectiveRange: &glyphs)
    return NSMaxRange(manager.characterRange(forGlyphRange: glyphs, actualGlyphRange: nil)) == end
  }
}
