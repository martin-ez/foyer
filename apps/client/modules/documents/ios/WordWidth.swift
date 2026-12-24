import UIKit

/// How wide words are on one line in one of the app's fonts, which are registered by names such as
/// `Gabarito-SemiBold`.
enum WordWidth {
  static func of(_ words: String, family: String, size: Double, weight: Int) -> Double {
    let font = Self.font(family: family, size: size, weight: weight)
    return (words as NSString).size(withAttributes: [.font: font]).width
  }

  private static let styles = [400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold"]

  private static func font(family: String, size: Double, weight: Int) -> UIFont {
    let name = "\(family.replacingOccurrences(of: " ", with: ""))-\(styles[weight] ?? "Book")"
    return UIFont(name: name, size: size) ?? .systemFont(ofSize: size)
  }
}
