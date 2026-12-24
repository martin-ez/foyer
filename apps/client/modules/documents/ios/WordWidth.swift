import UIKit

/// How wide words are on one line in one of the app's fonts.
enum WordWidth {
  static func of(_ words: String, family: String, size: Double, weight: Int) -> Double {
    let font = Fonts.font(family: family, size: size, weight: weight)
    return (words as NSString).size(withAttributes: [.font: font]).width
  }
}
