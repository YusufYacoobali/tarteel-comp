import AVFoundation
import ExpoModulesCore

public class QuranAudioStreamModule: Module {
  private let control = DispatchQueue(label: "tilawah.capture.control")
  private let delivery = DispatchQueue(label: "tilawah.capture.delivery")
  private let lock = NSLock()
  private var engine: AVAudioEngine?
  private var generation = 0
  private var active = false
  private var pending = 0
  private var offset: Int64 = 0
  private var observers: [NSObjectProtocol] = []

  public func definition() -> ModuleDefinition {
    Name("QuranAudioStream")
    Events("onPcm", "onError", "onStopped")
    AsyncFunction("excludeFromBackupAsync") { (name: String) throws in
      guard ["recitations", "tilawa-v2"].contains(name) else { throw self.failure("Unknown private directory.") }
      let documents = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      var directory = documents.appendingPathComponent(name, isDirectory: true)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try directory.setResourceValues(values)
    }
    AsyncFunction("startAsync") { () throws -> [String: Int] in
      try self.control.sync { try self.start() }
    }
    AsyncFunction("ackAsync") { (id: Int) in
      self.lock.lock()
      if self.generation == id { self.pending = max(0,self.pending - 1) }
      self.lock.unlock()
    }
    AsyncFunction("stopAsync") { self.control.sync { self.stop("stopped") } }
    OnAppEntersBackground { self.control.async { self.stop("background") } }
    OnDestroy { self.control.sync { self.stop("disposed") } }
  }

  private func failure(_ text: String) -> NSError {
    NSError(domain: "Tilawah.Capture", code: 1, userInfo: [NSLocalizedDescriptionKey: text])
  }

  private func start() throws -> [String: Int] {
    guard engine == nil else { throw failure("Capture is already active.") }
    let session = AVAudioSession.sharedInstance()
    guard session.recordPermission == .granted else { throw failure("Microphone permission is required.") }
    try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker])
    try session.setActive(true)
    let audio = AVAudioEngine()
    let input = audio.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0, format.commonFormat == .pcmFormatFloat32, !format.isInterleaved else {
      try? session.setActive(false)
      throw failure("Microphone format is unavailable.")
    }
    lock.lock()
    generation += 1
    let id = generation
    pending = 0
    offset = 0
    active = true
    lock.unlock()
    engine = audio
    input.installTap(onBus: 0, bufferSize: AVAudioFrameCount(format.sampleRate / 10), format: format) { [weak self] buffer, _ in
      self?.accept(buffer, id: id, rate: Int(format.sampleRate))
    }
    do { try audio.start() } catch { stop("start-failed"); throw error }
    let center = NotificationCenter.default
    observers = [center.addObserver(forName: AVAudioSession.interruptionNotification, object: session, queue: nil) { [weak self] _ in
      self?.control.async { self?.stop("interrupted") }
    }, center.addObserver(forName: AVAudioSession.routeChangeNotification, object: session, queue: nil) { [weak self] note in
      let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
      if reason != AVAudioSession.RouteChangeReason.categoryChange.rawValue {
        self?.control.async { self?.stop("audio-route-changed") }
      }
    }]
    return ["streamId":id,"sampleRate":Int(format.sampleRate),"channels":1]
  }

  private func accept(_ buffer: AVAudioPCMBuffer, id: Int, rate: Int) {
    lock.lock()
    defer { lock.unlock() }
    guard active, id == generation else { return }
    guard pending < 8, let channels = buffer.floatChannelData else {
      active = false
      control.async {
        self.sendEvent("onError", ["streamId":id,"message":"Audio capture could not keep up."])
        self.stop("capture-error")
      }
      return
    }
    let n = Int(buffer.frameLength), channelCount = Int(buffer.format.channelCount)
    guard n > 0 else { return }
    var samples = [Float](repeating:0, count:n)
    for c in 0..<channelCount {
      for i in 0..<n { samples[i] += channels[c][i] / Float(channelCount) }
    }
    let start = offset
    offset += Int64(n)
    pending += 1
    let packet = samples
    delivery.async { self.sendEvent("onPcm", ["streamId":id,"channels":1,"sampleRate":rate,"frameOffset":Double(start),"samples":packet]) }
  }

  private func stop(_ reason: String) {
    guard let audio = engine else { return }
    lock.lock(); active = false; lock.unlock()
    audio.inputNode.removeTap(onBus:0)
    audio.stop()
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers.removeAll()
    delivery.sync {}
    engine = nil
    try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)
    sendEvent("onStopped", ["reason":reason,"streamId":generation,"frames":Double(offset)])
  }
}
