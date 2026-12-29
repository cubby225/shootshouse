package com.shootshouse.app

import android.graphics.ImageFormat
import android.graphics.Rect
import android.graphics.YuvImage
import android.os.SystemClock
import android.util.Log
import com.meta.wearable.dat.camera.Camera
import com.meta.wearable.dat.camera.addCamera
import com.meta.wearable.dat.camera.types.StreamConfiguration
import com.meta.wearable.dat.camera.types.VideoFrame
import com.meta.wearable.dat.camera.types.VideoQuality
import com.meta.wearable.dat.core.Wearables
import com.meta.wearable.dat.core.selectors.AutoDeviceSelector
import com.meta.wearable.dat.core.session.DeviceSession
import com.meta.wearable.dat.core.session.DeviceSessionState
import com.meta.wearable.dat.core.types.RegistrationState
import com.meta.wearable.dat.core.voiceinvocations.startVoiceInvocationsStream
import com.meta.wearable.dat.core.voiceinvocations.types.actions.LaunchApp
import com.meta.wearable.dat.speech.Speech
import com.meta.wearable.dat.speech.addSpeech
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/** One picture from the glasses, ready for the page. */
class Shot(val seq: Long, val at: Long, val jpeg: ByteArray)

/** Everything that talks to the glasses: camera, spoken commands, and "Hey Meta, start Shoots House". */
class Glasses(private val scope: CoroutineScope, private val tell: (kind: String, data: String) -> Unit) {
  private var session: DeviceSession? = null
  private var camera: Camera? = null
  private var speech: Speech? = null
  private var jobs = mutableListOf<Job>()
  private var speechJob: Job? = null
  private var wantSpeech = false
  private var seq = 0L

  // A short queue instead of "latest only": a laser pulse lasts 2 or 3 frames, so dropping frames drops shots.
  val frames = Channel<Shot>(8, BufferOverflow.DROP_OLDEST)

  fun start() {
    if (session != null) return
    Wearables.createSession(AutoDeviceSelector())
        .fold(
            onSuccess = { s ->
              session = s
              jobs += scope.launch { s.errors.collect { tell("note", it.description) } }
              jobs += scope.launch {
                s.state.collect { state ->
                  if (state == DeviceSessionState.STARTED) {
                    openCamera(s)
                    if (wantSpeech) openSpeech(s)
                  } else if (state == DeviceSessionState.STOPPED) {
                    tell("note", "The glasses disconnected. Pick the view again to reconnect.")
                    clear()
                  }
                }
              }
              s.start()
            },
            onFailure = { e, _ -> tell("note", e.description) },
        )
  }

  private fun openCamera(s: DeviceSession) {
    if (camera != null) return
    // Highest detail the glasses offer, 30 frames a second so the shortest pulses are seen.
    s.addCamera(StreamConfiguration(videoQuality = VideoQuality.HIGH, frameRate = 30))
        .fold(
            onSuccess = { c ->
              camera = c
              jobs += scope.launch(Dispatchers.Default) { c.stream.videoStream.collect { take(it) } }
              jobs += scope.launch { c.stream.errorStream.collect { tell("note", it.description) } }
              c.stream.start().onFailure { e, _ -> tell("note", e.description) }
            },
            onFailure = { e, _ -> tell("note", e.description) },
        )
  }

  /** The SDK hands over I420 (all Y, then U, then V). Android's JPEG writer wants NV21 (Y, then V and U interleaved). */
  private fun take(f: VideoFrame) {
    if (f.isCompressed) return
    val at = SystemClock.elapsedRealtime()
    val w = f.width
    val h = f.height
    val src = f.buffer.duplicate()
    val size = w * h
    val need = size * 3 / 2
    if (src.remaining() < need) return
    val i420 = ByteArray(need).also { src.get(it) }
    val nv = ByteArray(need)
    System.arraycopy(i420, 0, nv, 0, size)
    val q = size / 4
    for (i in 0 until q) {
      nv[size + 2 * i] = i420[size + q + i]
      nv[size + 2 * i + 1] = i420[size + i]
    }
    val out = ByteArrayOutputStream(size / 6)
    YuvImage(nv, ImageFormat.NV21, w, h, null).compressToJpeg(Rect(0, 0, w, h), 90, out)
    frames.trySend(Shot(++seq, at, out.toByteArray()))
  }

  fun startSpeech() {
    wantSpeech = true
    val s = session
    if (s != null && s.state.value == DeviceSessionState.STARTED) openSpeech(s)
    else tell("note", "Voice start turns on once the glasses view is running.")
  }

  private fun openSpeech(s: DeviceSession) {
    if (speech != null) {
      speech?.start()
      return
    }
    s.addSpeech()
        .fold(
            onSuccess = { sp ->
              speech = sp
              speechJob = scope.launch { sp.transcriptions.collect { r -> if (r != null && r.isFinal) tell("speech", r.text) } }
              sp.start().onFailure { e, _ -> tell("note", e.description) }
            },
            onFailure = { e, _ -> tell("note", "Voice start is not available: ${e.description}") },
        )
  }

  fun stopSpeech() {
    wantSpeech = false
    speech?.stop()
  }

  /** Meta AI waits for an answer to every launch, so reply at once, then start the round. */
  fun listenForLaunch() {
    scope.launch {
      Wearables.registrationState.first { it == RegistrationState.REGISTERED }
      while (isActive) {
        val stream = Wearables.startVoiceInvocationsStream(AutoDeviceSelector())
        val calls = launch {
          stream.invocations.collect { call ->
            if (call is LaunchApp) {
              call.responseHandle.sendSuccess(actionOutput = null)
              tell("launch", "")
            }
          }
        }
        // An error means the line dropped (glasses folded, out of range): close it and listen again.
        val e = stream.errors.first()
        Log.w("ShootsHouse", "voice launch: ${e.description}")
        calls.cancel()
        stream.close()
        delay(5000)
      }
    }
  }

  fun stop() {
    camera?.stop()
    session?.stop()
    clear()
  }

  private fun clear() {
    speechJob?.cancel()
    speechJob = null
    val old = jobs
    jobs = mutableListOf()
    session = null
    camera = null
    speech = null
    old.forEach { it.cancel() }
    while (frames.tryReceive().isSuccess) Unit
  }
}
