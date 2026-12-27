import CoreText
import ExpoModulesCore
import UIKit

/// How words are set: in which font, how far apart their lines are, and how much closer their letters
/// are than usual.
struct Letters: Record {
  @Field var family = ""
  @Field var size = 16.0
  @Field var weight = 400
  @Field var line = 22.0
  @Field var spacing = 0.0

  /// The font React Native draws such words in, with numbers as tall as capitals.
  var font: UIFont {
    let plain = Fonts.font(family: family, size: size, weight: weight)
    let feature: [UIFontDescriptor.FeatureKey: Int] = [
      .type: kNumberCaseType, .selector: kUpperCaseNumbersSelector,
    ]
    let descriptor = plain.fontDescriptor.addingAttributes([.featureSettings: [feature]])
    return UIFont(descriptor: descriptor, size: size)
  }

  /// What sets words exactly as React Native does, so that each letter lies where it draws it.
  var attributes: [NSAttributedString.Key: Any] {
    let font = self.font
    let paragraph = NSMutableParagraphStyle()
    paragraph.minimumLineHeight = line
    paragraph.maximumLineHeight = line
    var all: [NSAttributedString.Key: Any] = [.font: font, .paragraphStyle: paragraph]
    if spacing != 0 { all[.kern] = spacing }
    if line >= font.lineHeight { all[.baselineOffset] = (line - font.lineHeight) / 2 }
    return all
  }

  func isSame(as other: Letters) -> Bool {
    family == other.family && size == other.size && weight == other.weight && line == other.line
      && spacing == other.spacing
  }

  /// A place to lay words out in as React Native does, once it has some.
  static func container(width: Double) -> NSTextContainer {
    let container = NSTextContainer(
      size: CGSize(width: width, height: .greatestFiniteMagnitude))
    container.lineFragmentPadding = 0
    container.lineBreakMode = .byClipping
    return container
  }
}

/// The app's fonts, which are registered by names such as `Gabarito-SemiBold`.
enum Fonts {
  static func font(family: String, size: Double, weight: Int) -> UIFont {
    let name = family.replacingOccurrences(of: " ", with: "")
    let styles = [styles[weight], "Book"].compactMap { $0 }
    return styles.lazy.compactMap { UIFont(name: "\(name)-\($0)", size: size) }.first
      ?? .systemFont(ofSize: size)
  }

  /// How wide words are on one line.
  static func width(of words: String, family: String, size: Double, weight: Int) -> Double {
    let face = font(family: family, size: size, weight: weight)
    return (words as NSString).size(withAttributes: [.font: face]).width
  }

  private static let styles = [400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold"]
}
