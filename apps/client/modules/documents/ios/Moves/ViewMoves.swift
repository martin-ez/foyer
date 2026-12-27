import ExpoModulesCore
import QuartzCore

/// A move of one view: how far across and down it lies, how wide and tall it's scaled and how many
/// degrees it's turned in each frame, five numbers a frame, and how much it shows, for `duration`
/// milliseconds.
struct MoveStart: Record {
  @Field var key = ""
  @Field var view = 0
  @Field var duration = 0.0
  @Field var places: [Double] = []
  @Field var shows: [Double] = []
  @Field var fromCorner = false
}

/// Runs moves of views on Core Animation, which keeps their pace however busy the app is. Each one
/// stays as it ended until it's stopped, over what the view's own styles say.
final class ViewMoves {
  private var moving: [String: Moving] = [:]

  func start(_ starts: [MoveStart], find: (Int) -> UIView?) {
    for start in starts {
      guard let view = find(start.view) else { continue }
      let layer = view.layer
      moving[start.key] = Moving(layer: layer)
      if !start.places.isEmpty {
        let places = transforms(of: start, in: view.bounds.size)
        layer.add(frames(places, "transform", start.duration), forKey: placeKey(start.key))
      }
      if !start.shows.isEmpty {
        layer.add(frames(start.shows, "opacity", start.duration), forKey: showsKey(start.key))
      }
    }
  }

  func stop(_ keys: [String]) {
    for key in keys {
      guard let layer = moving.removeValue(forKey: key)?.layer else { continue }
      layer.removeAnimation(forKey: placeKey(key))
      layer.removeAnimation(forKey: showsKey(key))
    }
  }

  private func frames(_ values: [Any], _ path: String, _ duration: Double) -> CAKeyframeAnimation {
    let animation = CAKeyframeAnimation(keyPath: path)
    animation.values = values
    animation.duration = duration / 1000
    animation.calculationMode = .linear
    animation.fillMode = .both
    animation.isRemovedOnCompletion = false
    animation.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
    return animation
  }

  private func transforms(of start: MoveStart, in size: CGSize) -> [NSValue] {
    stride(from: 0, to: start.places.count - 4, by: 5).map { index in
      let (wide, tall) = (start.places[index + 2], start.places[index + 3])
      let corner = start.fromCorner ? 0.5 : 0
      let across = start.places[index] - size.width * corner * (1 - wide)
      let down = start.places[index + 1] - size.height * corner * (1 - tall)
      let moved = CATransform3DMakeTranslation(across, down, 0)
      let turned = CATransform3DRotate(moved, start.places[index + 4] * .pi / 180, 0, 0, 1)
      return NSValue(caTransform3D: CATransform3DScale(turned, wide, tall, 1))
    }
  }

  private func placeKey(_ key: String) -> String { "\(key) place" }
  private func showsKey(_ key: String) -> String { "\(key) shows" }

  private struct Moving {
    weak var layer: CALayer?
  }
}
