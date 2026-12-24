import CoreGraphics
import Foundation

/// The pictures the app has made pixel by pixel, by their keys, for its picture views to show.
final class Pictures {
  static let shared = Pictures()

  private let lock = NSLock()
  private var images: [String: CGImage] = [:]

  subscript(key: String) -> CGImage? {
    lock.withLock { images[key] }
  }

  func keep(_ key: String, width: Int, height: Int, pixels: Data) {
    let image = Self.image(width: width, height: height, pixels: pixels)
    lock.withLock { images[key] = image }
  }

  func forget(_ key: String) {
    lock.withLock { images[key] = nil }
  }

  private static func image(width: Int, height: Int, pixels: Data) -> CGImage? {
    guard
      let colours = CGColorSpace(name: CGColorSpace.sRGB),
      let provider = CGDataProvider(data: pixels as CFData)
    else { return nil }
    return CGImage(
      width: width,
      height: height,
      bitsPerComponent: 8,
      bitsPerPixel: 32,
      bytesPerRow: width * 4,
      space: colours,
      bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue),
      provider: provider,
      decode: nil,
      shouldInterpolate: true,
      intent: .defaultIntent
    )
  }
}
