package expo.modules.quranaudiostream

import android.Manifest
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class QuranAudioStreamModule : Module() {
  private val lock = Any()
  @Volatile private var running = false
  private var recorder: AudioRecord? = null
  private var worker: Thread? = null
  private var streamId = 0
  private var pending = 0
  private var rateHz = 0
  private var ring = ShortArray(0)
  private var captured = 0L
  private var queued = 0
  private var sent = 0L
  private var ended = false
  private var firstMs = 0.0
  private var firstNanos = 0L
  private var hardwareClock = false

  // Keep the bridge window small. JS stalls accumulate in the native PCM ring.
  private fun dispatch() {
    while (queued > 0 && pending < 2) {
      val count = minOf(queued, rateHz * 4 / 10)
      val bytes = ByteArray(count * 2)
      var cursor = (sent % ring.size).toInt()
      for (i in 0 until count) {
        val sample = ring[cursor].toInt()
        bytes[2*i] = sample.toByte()
        bytes[2*i+1] = (sample shr 8).toByte()
        cursor = (cursor + 1) % ring.size
      }
      val offset = sent
      sent += count
      queued -= count
      pending++
      sendEvent("onPcm", mapOf("pcm16" to android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP),
        "sampleRate" to rateHz, "channels" to 1, "frameOffset" to offset.toDouble(), "streamId" to streamId,
        "capturedMonoMs" to (firstNanos / 1e6 + offset * 1000.0 / rateHz), "hardwareClock" to hardwareClock,
        "nativeDispatchMs" to ((System.nanoTime() - firstNanos) / 1e6 - offset * 1000.0 / rateHz),
        "capturedAt" to firstMs + offset * 1000.0 / rateHz))
    }
    if (ended && queued == 0 && pending == 0) {
      ended = false
      ring = ShortArray(0)
      sendEvent("onStopped", mapOf("reason" to "capture-ended", "streamId" to streamId, "frames" to captured.toDouble()))
    }
  }

  private val memoryCallbacks = object : android.content.ComponentCallbacks2 {
    override fun onConfigurationChanged(config: android.content.res.Configuration) {}
    override fun onLowMemory() { sendEvent("onMemoryPressure", emptyMap<String, Any>()) }
    override fun onTrimMemory(level: Int) {
      if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) onLowMemory()
    }
  }
  override fun definition() = ModuleDefinition {
    Name("QuranAudioStream")
    Events("onPcm", "onError", "onStopped","onMemoryPressure")
    OnCreate { appContext.reactContext?.applicationContext?.registerComponentCallbacks(memoryCallbacks) }
    Function("monotonicMs") { System.nanoTime() / 1e6 }
    AsyncFunction("startAsync") { startCapture() }
    AsyncFunction("stopAsync") { stopCapture(true) }
    AsyncFunction("ackAsync") { id: Int -> synchronized(lock) { if (id == streamId) { pending = maxOf(0, pending - 1); dispatch() } } }
    AsyncFunction("zipDiagnostics") { id: String, destination: String ->
      require(Regex("[a-zA-Z0-9-]{1,100}").matches(id))
      val context = appContext.reactContext ?: error("App is unavailable")
      val dir = java.io.File(java.io.File(appContext.persistentFilesDirectory, "ai-diagnostics"), id)
      require(java.io.File(dir, "session.json").isFile) { "Incomplete diagnostic capture. Check available storage and finish the session before exporting." }
      val uri = android.net.Uri.parse(destination)
      require(uri.scheme == "content")
      val output = context.contentResolver.openOutputStream(uri, "wt") ?: error("Cannot open destination")
      java.util.zip.ZipOutputStream(output.buffered()).use { zip ->
        zip.setLevel(1)
        for (file in dir.listFiles()?.sortedBy { it.name } ?: error("Cannot read session")) {
          if (!file.isFile || file.name == "capture-status.txt") continue
          zip.putNextEntry(java.util.zip.ZipEntry(file.name))
          file.inputStream().buffered().use { it.copyTo(zip) }
          zip.closeEntry()
        }
      }
    }
    Function("resources") {
      val context = appContext.reactContext ?: error("App is unavailable")
      val battery = context.registerReceiver(null, android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED))
      val level = battery?.getIntExtra("level", -1) ?: -1
      val scale = battery?.getIntExtra("scale", -1) ?: -1
      val power = context.getSystemService(android.content.Context.POWER_SERVICE) as android.os.PowerManager
      mapOf("pssBytes" to android.os.Debug.getPss() * 1024.0, "processCpuMs" to android.os.Process.getElapsedCpuTime().toDouble(),
        "batteryPercent" to if (level >= 0 && scale > 0) 100.0 * level / scale else null,
        "thermalStatus" to if (android.os.Build.VERSION.SDK_INT >= 29) power.currentThermalStatus else null)
    }
    OnActivityEntersBackground { stopCapture(false) }
    OnActivityDestroys { stopCapture(false) }
    OnDestroy { appContext.reactContext?.applicationContext?.unregisterComponentCallbacks(memoryCallbacks); stopCapture(false) }
  }

  private fun startCapture(): Map<String, Int> = synchronized(lock) {
    check(worker?.isAlive != true && !ended && pending == 0) { "The previous audio stream is still stopping." }
    val context = appContext.reactContext ?: error("The app is unavailable.")
    check(ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
      "Microphone permission is required before starting a stream."
    }
    val rate = listOf(16000, 48000, 44100).firstOrNull {
      AudioRecord.getMinBufferSize(it, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT) > 0
    } ?: error("No supported microphone sample rate.")
    val minimum = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    check(minimum > 0) { "This device does not support 16 kHz microphone capture." }
    val audio = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, rate,
      AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(minimum * 2, 6400))
    try {
      check(audio.state == AudioRecord.STATE_INITIALIZED) { "The microphone could not be initialized." }
      audio.startRecording()
      check(audio.recordingState == AudioRecord.RECORDSTATE_RECORDING) { "The microphone could not start." }
    } catch (error: Throwable) { audio.release(); throw error }
    recorder = audio
    val id = ++streamId
    pending = 0
    queued = 0
    sent = 0L
    captured = 0L
    rateHz = rate
    ring = ShortArray(rate * 6)
    ended = false
    hardwareClock = false
    firstNanos = System.nanoTime()
    firstMs = System.currentTimeMillis().toDouble()
    running = true
    worker = Thread({

      var routeId: Int? = null
      val buffer = ShortArray(rate / 10)
      try {
        while (running) {
          val count = audio.read(buffer, 0, buffer.size, AudioRecord.READ_BLOCKING)
          if (!running && count <= 0) break
          check(count > 0) { "Microphone read failed ($count)." }
          // AudioRecord can continue yielding silence after a call takes the input.
          if (android.os.Build.VERSION.SDK_INT >= 29 && audio.activeRecordingConfiguration?.isClientSilenced == true) {
            error("Another app or a call interrupted microphone access.")
          }
          val route = audio.routedDevice?.id
          if (routeId != null && route != null && route != routeId) error("Microphone route changed. Restart listening to use the new input.")
          if (route != null) routeId = route
          synchronized(lock) {
            if (captured == 0L) {
              val stamp = android.media.AudioTimestamp()
              if (audio.getTimestamp(stamp, android.media.AudioTimestamp.TIMEBASE_MONOTONIC) == AudioRecord.SUCCESS && stamp.nanoTime > 0) {
                val origin = stamp.nanoTime - stamp.framePosition * 1000000000L / rateHz
                firstMs += (origin - firstNanos) / 1e6
                firstNanos = origin
                hardwareClock = true
              }
            }
            val start = captured
            captured += count
            check(queued + count <= ring.size) { "Microphone buffer filled during a scheduling delay. The session was interrupted." }
            val cursor = (start % ring.size).toInt()
            val first = minOf(count, ring.size - cursor)
            buffer.copyInto(ring, cursor, 0, first)
            if (first < count) buffer.copyInto(ring, 0, first, count)
            queued += count
            dispatch()
          }
        }
      } catch (error: Throwable) {
        if (running) sendEvent("onError", mapOf("streamId" to id, "message" to (error.message ?: "Microphone capture failed.")))
      } finally {
        synchronized(lock) {
          running = false
          if (recorder === audio) recorder = null
          audio.release()
          worker = null
          ended = true
          dispatch()
        }

      }
    }, "QuranPcmCapture").also { it.start() }
    mapOf("sampleRate" to rate, "channels" to 1, "streamId" to id)
  }

  private fun stopCapture(wait: Boolean) {
    val thread = synchronized(lock) {
      running = false
      try { recorder?.stop() } catch (_: IllegalStateException) { }
      worker
    }
    if (wait && thread !== Thread.currentThread()) thread?.join()
  }
}
