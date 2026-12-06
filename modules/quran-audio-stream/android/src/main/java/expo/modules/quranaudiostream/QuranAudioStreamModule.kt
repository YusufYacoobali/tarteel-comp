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

  override fun definition() = ModuleDefinition {
    Name("QuranAudioStream")
    Events("onPcm", "onError", "onStopped")
    AsyncFunction("startAsync") { startCapture() }
    AsyncFunction("stopAsync") { stopCapture(true) }
    AsyncFunction("ackAsync") { id: Int -> synchronized(lock) { if (id == streamId) pending = maxOf(0, pending - 1) } }
    OnActivityEntersBackground { stopCapture(false) }
    OnActivityDestroys { stopCapture(false) }
    OnDestroy { stopCapture(false) }
  }

  private fun startCapture(): Map<String, Int> = synchronized(lock) {
    check(worker?.isAlive != true) { "The previous audio stream is still stopping." }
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
    running = true
    worker = Thread({
      var offset = 0L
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
            check(pending < 8) { "Audio processing fell behind. Please restart listening." }
            pending++
          }
          sendEvent("onPcm", mapOf("samples" to buffer.take(count).map { it.toDouble() / 32768.0 },
            "sampleRate" to rate, "channels" to 1, "frameOffset" to offset.toDouble(), "streamId" to id))
          offset += count
        }
      } catch (error: Throwable) {
        if (running) sendEvent("onError", mapOf("streamId" to id, "message" to (error.message ?: "Microphone capture failed.")))
      } finally {
        synchronized(lock) {
          running = false
          if (recorder === audio) recorder = null
          audio.release()
          worker = null
        }
        sendEvent("onStopped", mapOf("reason" to "capture-ended", "streamId" to id, "frames" to offset.toDouble()))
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
