import Network

/// Follows whether the iPad is on a network, until it's stopped or gone.
final class Networks {
  private var monitor: NWPathMonitor?

  deinit {
    stop()
  }

  /// Calls `changed` on the main thread with whether the iPad is on any network: once at first, then
  /// each time something about its networks changes, whether or not the answer does.
  func follow(_ changed: @escaping @Sendable (Bool) -> Void) {
    stop()
    let monitor = NWPathMonitor()
    monitor.pathUpdateHandler = { changed($0.status != .unsatisfied) }
    monitor.start(queue: .main)
    self.monitor = monitor
  }

  func stop() {
    monitor?.cancel()
    monitor = nil
  }
}
