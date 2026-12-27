import CoreGraphics
import CoreVideo
import ExpoModulesCore
import IOSurface
import Metal

/// One painting, as the app decided it: how many pixels it has each way and to a point, how many
/// each way the tile of the paper has at that sharpness, and the numbers the shaders are told of all
/// of it and of each of its coats.
struct PaintOrder: Record {
  /// The same for the same painting, mix and size.
  @Field var key = ""
  /// The same for the same painting and size, however it's mixed.
  @Field var place = ""
  @Field var shuffle = 0
  @Field var width = 0
  @Field var height = 0
  @Field var density = 1.0
  @Field var tile = 0
  @Field var values: [Double] = []
  @Field var coats: [Double] = []
}

/// Paints watercolours, and the grain of the paper, on the GPU. It takes one painting at a time, all
/// of them from the same queue.
final class Painter {
  private static let numbersInCoat = 28
  private static let picture = MTLPixelFormat.bgra8Unorm
  private static let pigment = MTLPixelFormat.rgba16Float
  private static let height = MTLPixelFormat.r8Unorm

  private let device: MTLDevice
  private let commands: MTLCommandQueue
  private let laying: MTLRenderPipelineState
  private let settling: MTLRenderPipelineState
  private let papering: MTLRenderPipelineState
  private let graining: MTLRenderPipelineState
  private let noise: MTLTexture
  private let paperNoise: MTLTexture
  private var coats: MTLTexture?
  private var tile: MTLTexture?

  /// Builds the shaders from their text. `noise` is a square of random numbers, four bytes in each
  /// place.
  init(shaders: String, noise: Data) throws {
    guard let device = MTLCreateSystemDefaultDevice(), let commands = device.makeCommandQueue()
    else { throw Unable() }
    let library = try device.makeLibrary(source: shaders, options: nil)
    func pipeline(
      _ vertex: String, _ fragment: String, _ format: MTLPixelFormat, isLaidOver: Bool = false
    ) throws -> MTLRenderPipelineState {
      let making = MTLRenderPipelineDescriptor()
      making.vertexFunction = library.makeFunction(name: vertex)
      making.fragmentFunction = library.makeFunction(name: fragment)
      making.colorAttachments[0].pixelFormat = format
      making.colorAttachments[0].isBlendingEnabled = isLaidOver
      making.colorAttachments[0].destinationRGBBlendFactor = .oneMinusSourceAlpha
      making.colorAttachments[0].destinationAlphaBlendFactor = .oneMinusSourceAlpha
      return try device.makeRenderPipelineState(descriptor: making)
    }
    laying = try pipeline("coatVertex", "coatFragment", Self.pigment, isLaidOver: true)
    settling = try pipeline("wholeVertex", "settleFragment", Self.picture)
    papering = try pipeline("wholeVertex", "paperFragment", Self.height)
    graining = try pipeline("wholeVertex", "grainFragment", Self.picture)
    let side = Int(Double(noise.count / 4).squareRoot())
    guard
      let whole = Self.square(side, of: noise, on: device),
      let part = Self.square(side / 4, of: noise, on: device)
    else { throw Unable() }
    self.device = device
    self.commands = commands
    self.noise = whole
    paperNoise = part
  }

  /// Paints a picture and gives it to `done`, on some other thread, or nil when iPadOS doesn't let
  /// it, as while the app is behind others. Paint that hasn't all `soaked` in yet, from 0 to 1, is
  /// still wet and on its way to its edges.
  func paint(_ order: PaintOrder, soaked: Double, done: @escaping (IOSurfaceRef?) -> Void) {
    let (width, height) = (order.width, order.height)
    let numbers = order.coats.map(Float.init)
    let values = order.values.map(Float.init)
    var soaked = Float(soaked)
    guard
      let work = commands.makeCommandBuffer(),
      let picture = Self.surface(width, height),
      let shown = texture(Self.picture, width, height, on: picture),
      let tile = madeTile(for: order, in: work),
      let coats = madeCoats(width, height),
      let laid = device.makeBuffer(bytes: numbers, length: numbers.count * MemoryLayout<Float>.size)
    else { return done(nil) }
    let length = values.count * MemoryLayout<Float>.size
    draw(laying, on: coats, in: work, times: numbers.count / Self.numbersInCoat) {
      $0.setVertexBytes(values, length: length, index: 0)
      $0.setVertexBuffer(laid, offset: 0, index: 1)
      $0.setFragmentBytes(values, length: length, index: 0)
      $0.setFragmentBuffer(laid, offset: 0, index: 1)
      $0.setFragmentBytes(&soaked, length: MemoryLayout<Float>.size, index: 2)
      $0.setFragmentTextures([noise, tile], range: 0..<2)
    }
    draw(settling, on: shown, in: work) {
      $0.setFragmentBytes(values, length: length, index: 0)
      $0.setFragmentBytes(&soaked, length: MemoryLayout<Float>.size, index: 2)
      $0.setFragmentTextures([noise, tile, coats], range: 0..<3)
    }
    work.addCompletedHandler {
      PaintTrial.gpu = ($0.gpuEndTime - $0.gpuStartTime) * 1000
      let isPainted = $0.status == .completed
      if !isPainted { self.tile = nil }
      done(isPainted ? picture : nil)
    }
    work.commit()
  }

  /// Draws a tile of the paper, `side` pixels each way with `density` of them to a point, or gives nil
  /// when iPadOS doesn't let it.
  func grain(isDark: Bool, side: Int, density: Double) -> CGImage? {
    let bytesInRow = side * 4
    let numbers: [Float] = [Float(1 / density), isDark ? 1 : 0]
    guard
      let work = commands.makeCommandBuffer(),
      let shown = texture(Self.picture, side, side, isRead: true),
      let colours = CGColorSpace(name: CGColorSpace.sRGB),
      let context = CGContext(
        data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: bytesInRow,
        space: colours,
        bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue
          | CGBitmapInfo.byteOrder32Little.rawValue),
      let pixels = context.data
    else { return nil }
    draw(graining, on: shown, in: work) {
      $0.setFragmentBytes(numbers, length: 2 * MemoryLayout<Float>.size, index: 0)
      $0.setFragmentTexture(paperNoise, index: 0)
    }
    work.commit()
    work.waitUntilCompleted()
    guard work.status == .completed else { return nil }
    let whole = MTLRegionMake2D(0, 0, side, side)
    shown.getBytes(pixels, bytesPerRow: bytesInRow, from: whole, mipmapLevel: 0)
    return context.makeImage()
  }

  private func madeTile(for order: PaintOrder, in work: MTLCommandBuffer) -> MTLTexture? {
    if let tile, tile.width == order.tile { return tile }
    tile = texture(Self.height, order.tile, order.tile)
    guard let tile else { return nil }
    var point = Float(1 / order.density)
    draw(papering, on: tile, in: work) {
      $0.setFragmentBytes(&point, length: MemoryLayout<Float>.size, index: 0)
      $0.setFragmentTexture(paperNoise, index: 0)
    }
    return tile
  }

  private func madeCoats(_ width: Int, _ height: Int) -> MTLTexture? {
    if let coats, coats.width == width, coats.height == height { return coats }
    coats = texture(Self.pigment, width, height)
    return coats
  }

  private func draw(
    _ pipeline: MTLRenderPipelineState, on target: MTLTexture, in work: MTLCommandBuffer,
    times: Int = 1, telling tell: (MTLRenderCommandEncoder) -> Void
  ) {
    let pass = MTLRenderPassDescriptor()
    pass.colorAttachments[0].texture = target
    pass.colorAttachments[0].loadAction = .clear
    pass.colorAttachments[0].clearColor = MTLClearColorMake(0, 0, 0, 0)
    pass.colorAttachments[0].storeAction = .store
    guard let encoder = work.makeRenderCommandEncoder(descriptor: pass) else { return }
    encoder.setRenderPipelineState(pipeline)
    tell(encoder)
    encoder.drawPrimitives(
      type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: times)
    encoder.endEncoding()
  }

  private func texture(
    _ format: MTLPixelFormat, _ width: Int, _ height: Int, on surface: IOSurfaceRef? = nil,
    isRead: Bool = false
  ) -> MTLTexture? {
    let making = MTLTextureDescriptor.texture2DDescriptor(
      pixelFormat: format, width: width, height: height, mipmapped: false)
    making.usage = [.renderTarget, .shaderRead]
    making.storageMode = surface != nil || isRead ? .shared : .private
    guard let surface else { return device.makeTexture(descriptor: making) }
    return device.makeTexture(descriptor: making, iosurface: surface, plane: 0)
  }

  private static func square(_ side: Int, of noise: Data, on device: MTLDevice) -> MTLTexture? {
    let making = MTLTextureDescriptor.texture2DDescriptor(
      pixelFormat: .rgba8Unorm, width: side, height: side, mipmapped: false)
    let texture = device.makeTexture(descriptor: making)
    noise.withUnsafeBytes { bytes in
      guard let start = bytes.baseAddress else { return }
      texture?.replace(
        region: MTLRegionMake2D(0, 0, side, side), mipmapLevel: 0, withBytes: start,
        bytesPerRow: side * 4)
    }
    return texture
  }

  private static func surface(_ width: Int, _ height: Int) -> IOSurfaceRef? {
    let making: [CFString: Any] = [
      kIOSurfaceWidth: width,
      kIOSurfaceHeight: height,
      kIOSurfaceBytesPerElement: 4,
      kIOSurfaceBytesPerRow: IOSurfaceAlignProperty(kIOSurfaceBytesPerRow, width * 4),
      kIOSurfacePixelFormat: kCVPixelFormatType_32BGRA,
    ]
    let surface = IOSurfaceCreate(making as CFDictionary)
    if let surface, let colours = CGColorSpace(name: CGColorSpace.sRGB)?.copyPropertyList() {
      IOSurfaceSetValue(surface, kIOSurfaceColorSpace, colours)
    }
    return surface
  }

  private struct Unable: Error {}
}
