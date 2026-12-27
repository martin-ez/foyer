import ExpoModulesCore
import ImageIO
import UniformTypeIdentifiers

/// The most a picture's file may be: pixels on its longest side, and bytes.
struct PictureLimit: Record {
  @Field var side = 0
  @Field var bytes = 0
}

/// How the household keeps a picture: the most its two files may be, the JPEG qualities to try, best
/// first, and the colour behind one that's see-through.
struct PictureOptions: Record {
  @Field var picture = PictureLimit()
  @Field var thumbnail = PictureLimit()
  @Field var qualities: [Double] = []
  @Field var behind = UIColor.white
}

/// A photo made into the two JPEGs the household keeps of it, upright and with nothing of where or when
/// it was taken.
enum HouseholdPicture {
  /// Makes a photo's file a picture, or gives nil when it isn't one or can't be made small enough.
  static func from(_ file: Data, _ options: PictureOptions) -> [String: Any]? {
    let limit = options.picture.side
    guard
      let photo = upright(file, side: limit),
      let large = drawn(photo, side: limit, behind: options.behind),
      let small = drawn(large, side: options.thumbnail.side, behind: options.behind),
      let picture = jpeg(large, within: options.picture.bytes, options.qualities),
      let thumbnail = jpeg(small, within: options.thumbnail.bytes, options.qualities)
    else { return nil }
    return [
      "picture": picture, "thumbnail": thumbnail, "width": large.width, "height": large.height,
    ]
  }

  private static func upright(_ file: Data, side: Int) -> CGImage? {
    guard let source = CGImageSourceCreateWithData(file as CFData, nil) else { return nil }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: side,
    ]
    return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
  }

  private static func drawn(_ image: CGImage, side: Int, behind: UIColor) -> CGImage? {
    let scale = min(1, Double(side) / Double(max(image.width, image.height)))
    let width = max(1, Int((Double(image.width) * scale).rounded()))
    let height = max(1, Int((Double(image.height) * scale).rounded()))
    guard
      let colours = CGColorSpace(name: CGColorSpace.sRGB),
      let context = CGContext(
        data: nil,
        width: width,
        height: height,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: colours,
        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
      )
    else { return nil }
    let whole = CGRect(x: 0, y: 0, width: width, height: height)
    context.setFillColor(behind.cgColor)
    context.fill(whole)
    context.interpolationQuality = .high
    context.draw(image, in: whole)
    return context.makeImage()
  }

  private static func jpeg(_ image: CGImage, within bytes: Int, _ qualities: [Double]) -> Data? {
    for quality in qualities {
      let file = NSMutableData()
      let type = UTType.jpeg.identifier as CFString
      guard let destination = CGImageDestinationCreateWithData(file, type, 1, nil) else { return nil }
      let options = [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary
      CGImageDestinationAddImage(destination, image, options)
      guard CGImageDestinationFinalize(destination) else { return nil }
      if file.length <= bytes { return file as Data }
    }
    return nil
  }
}
