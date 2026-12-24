import ExpoModulesCore
import UIKit

/// How words are set: in which of the app's fonts, how large, and how much further apart than usual
/// their letters are.
struct WordsSet: Record {
  @Field var family = ""
  @Field var size = 0.0
  @Field var weight = 400
  @Field var spacing = 0.0
}

/// How wide words are on one line in one of the app's fonts, which are registered by names such as
/// `Gabarito-SemiBold`.
enum WordWidth {
  static func of(_ words: String, family: String, size: Double, weight: Int) -> Double {
    let font = Self.font(family: family, size: size, weight: weight)
    return (words as NSString).size(withAttributes: [.font: font]).width
  }

  /// How wide each line of the words is, broken as a view as wide as `within` breaks them.
  static func ofLines(_ words: String, _ set: WordsSet, within: Double) -> [Double] {
    let font = Self.font(family: set.family, size: set.size, weight: set.weight)
    var letters: [NSAttributedString.Key: Any] = [.font: font]
    if set.spacing != 0 { letters[.kern] = set.spacing }
    let text = NSTextStorage(string: words, attributes: letters)
    let room = NSTextContainer(size: CGSize(width: within, height: .greatestFiniteMagnitude))
    room.lineFragmentPadding = 0
    let layout = NSLayoutManager()
    layout.addTextContainer(room)
    text.addLayoutManager(layout)
    var widths: [Double] = []
    layout.enumerateLineFragments(forGlyphRange: layout.glyphRange(for: room)) { _, used, _, _, _ in
      widths.append(used.width)
    }
    return widths
  }

  private static let styles = [400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold"]

  private static func font(family: String, size: Double, weight: Int) -> UIFont {
    let name = "\(family.replacingOccurrences(of: " ", with: ""))-\(styles[weight] ?? "Book")"
    return UIFont(name: name, size: size) ?? .systemFont(ofSize: size)
  }
}
