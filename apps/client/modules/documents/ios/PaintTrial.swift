import ExpoModulesCore
import QuartzCore

/// For a trial alone: times the paintings, and watches how long the main thread is held.
@MainActor
final class PaintTrial {
  static let shared = PaintTrial()
  nonisolated(unsafe) static var gpu = 0.0

  /// How many paintings the views have shown since it began to watch.
  var shown = 0

  /// How long after the app's process started it showed its first painting, in milliseconds.
  private(set) var opened = 0.0

  private var observer: CFRunLoopObserver?
  private var link: CADisplayLink?
  private var began = 0.0
  private var woke = 0.0
  private var longest = 0.0
  private var held = 0.0
  private var frames = 0

  func time(_ order: PaintOrder, _ times: Int, done: @escaping ([[Double]]) -> Void) {
    guard let painter = Studio.shared.painter else { return done([[], []]) }
    Studio.shared.queue.async {
      var whole: [Double] = []
      var gpu: [Double] = []
      for _ in 0..<times {
        let painted = DispatchSemaphore(value: 0)
        let since = CACurrentMediaTime()
        painter.paint(order, soaked: 1) { _ in painted.signal() }
        painted.wait()
        whole.append((CACurrentMediaTime() - since) * 1000)
        gpu.append(Self.gpu)
      }
      let timed = [whole, gpu]
      DispatchQueue.main.async { done(timed) }
    }
  }

  func open() {
    guard opened == 0 else { return }
    var process = kinfo_proc()
    var size = MemoryLayout<kinfo_proc>.stride
    var name = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
    guard sysctl(&name, 4, &process, &size, nil, 0) == 0 else { return }
    let start = process.kp_proc.p_un.__p_starttime
    let since = Double(start.tv_sec) + Double(start.tv_usec) / 1_000_000
    opened = (Date().timeIntervalSince1970 - since) * 1000
  }

  func watch() {
    stop()
    (longest, held, frames, shown) = (0, 0, 0, 0)
    began = CACurrentMediaTime()
    woke = began
    let activities: CFRunLoopActivity = [.afterWaiting, .beforeWaiting]
    let observer = CFRunLoopObserverCreateWithHandler(nil, activities.rawValue, true, .max) {
      _, activity in
      MainActor.assumeIsolated { PaintTrial.shared.note(activity) }
    }
    CFRunLoopAddObserver(CFRunLoopGetMain(), observer, .commonModes)
    self.observer = observer
    let link = CADisplayLink(target: self, selector: #selector(drew))
    link.add(to: .main, forMode: .common)
    self.link = link
  }

  func watched() -> [Double] {
    let all = (CACurrentMediaTime() - began) * 1000
    stop()
    return [longest * 1000, held * 1000, all, Double(frames), Double(shown)]
  }

  private func note(_ activity: CFRunLoopActivity) {
    let now = CACurrentMediaTime()
    if activity == .afterWaiting {
      woke = now
    } else {
      longest = max(longest, now - woke)
      held += now - woke
      woke = now
    }
  }

  @objc private func drew() {
    frames += 1
  }

  private func stop() {
    if let observer { CFRunLoopRemoveObserver(CFRunLoopGetMain(), observer, .commonModes) }
    link?.invalidate()
    observer = nil
    link = nil
  }
}
