import CoreGraphics
import Foundation
import IOSurface
import ImageIO
import Metal
import UniformTypeIdentifiers

struct Case: Decodable {
  let name: String, width: Int, height: Int, density: Double, tile: Int, soaked: Double
  let values: [Double], coats: [Double]
}
func save(_ image: CGImage, _ name: String) {
  let url = URL(fileURLWithPath: "out/\(name).raw.png") as CFURL
  let to = CGImageDestinationCreateWithURL(url, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(to, image, nil)
  CGImageDestinationFinalize(to)
}
func image(_ surface: IOSurfaceRef) -> CGImage {
  IOSurfaceLock(surface, .readOnly, nil)
  let context = CGContext(
    data: IOSurfaceGetBaseAddress(surface), width: IOSurfaceGetWidth(surface), height: IOSurfaceGetHeight(surface),
    bitsPerComponent: 8, bytesPerRow: IOSurfaceGetBytesPerRow(surface), space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
  let made = context.makeImage()!
  IOSurfaceUnlock(surface, .readOnly, nil)
  return made
}
func milliseconds(_ since: Date) -> String { String(format: "%.1f ms", Date().timeIntervalSince(since) * 1000) }

let device = MTLCreateSystemDefaultDevice()!
print("GPU:", device.name, "apple7:", device.supportsFamily(.apple7))
let shaders = try! String(contentsOfFile: "shaders.txt", encoding: .utf8)
let noise = try! Data(contentsOf: URL(fileURLWithPath: "noise.bin"))
let cases = try! JSONDecoder().decode([Case].self, from: Data(contentsOf: URL(fileURLWithPath: "orders.json")))
var since = Date()
let painter: Painter
do { painter = try Painter(shaders: shaders, noise: noise) } catch { print("FAILED", error); exit(1) }
print("Built the shaders in", milliseconds(since))
since = Date()
_ = try! Painter(shaders: shaders, noise: noise)
print("Built them again in", milliseconds(since))
for each in cases {
  var order = PaintOrder()
  order.key = each.name
  order.width = each.width
  order.height = each.height
  order.density = each.density
  order.tile = each.tile
  order.values = each.values
  order.coats = each.coats
  for time in 1...3 {
    let since = Date()
    let isDone = DispatchSemaphore(value: 0)
    var picture: IOSurfaceRef?
    painter.paint(order, soaked: each.soaked) { picture = $0; isDone.signal() }
    let held = milliseconds(since)
    isDone.wait()
    if time != 2 { print(each.name, "\(each.width) × \(each.height)", "coats", each.coats.count / 28, "time", time, "asked in", held, "painted in", milliseconds(since)) }
    if time == 3 { if let picture { save(image(picture), each.name) } else { print("NOTHING PAINTED") } }
  }
}
for isDark in [false, true] {
  let since = Date()
  let grain = painter.grain(isDark: isDark, side: 512, density: 2)
  print("grain in", milliseconds(since))
  if let grain { save(grain, "grain-\(isDark ? "dark" : "light")") }
}
