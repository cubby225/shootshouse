package com.shootshouse.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Application
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.provider.MediaStore
import android.util.Base64
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts.RequestMultiplePermissions
import androidx.lifecycle.lifecycleScope
import com.meta.wearable.dat.core.Wearables
import com.meta.wearable.dat.core.types.Permission
import com.meta.wearable.dat.core.types.PermissionStatus
import com.meta.wearable.dat.core.types.RegistrationState
import com.meta.wearable.dat.core.voiceinvocations.isVoiceInvocationsIntent
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileOutputStream
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject

class App : Application()

class MainActivity : ComponentActivity() {
  private lateinit var web: WebView
  private lateinit var glasses: Glasses
  private var pageReady = false
  private val waiting = mutableListOf<Pair<String, String>>()
  private var sdkReady = false
  private var afterPermission: (() -> Unit)? = null

  private val phonePermissions = registerForActivityResult(RequestMultiplePermissions()) { got ->
    if (got[Manifest.permission.BLUETOOTH_CONNECT] == true && !sdkReady) {
      Wearables.initialize(this).onFailure { e, _ -> tell("note", e.description) }
      sdkReady = true
      glasses.listenForLaunch()
    }
  }
  private val glassesPermission = registerForActivityResult(Wearables.RequestPermissionContract()) { r ->
    val next = afterPermission
    afterPermission = null
    if (r.getOrDefault(PermissionStatus.Denied) == PermissionStatus.Granted) next?.invoke()
    else tell("note", "Meta AI did not allow that. You can try again any time.")
  }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(saved: Bundle?) {
    super.onCreate(saved)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    glasses = Glasses(lifecycleScope, ::tell)
    web = WebView(this)
    web.fitsSystemWindows = true
    web.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      mediaPlaybackRequiresUserGesture = false
      allowFileAccess = false
      allowContentAccess = false
    }
    web.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? =
          if (r.url.host == HOST) serve(r.url.path ?: "/") else null

      // Only the app's own page ever loads here, because it can reach the glasses.
      override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = r.url.host != HOST
    }
    web.webChromeClient = object : WebChromeClient() {
      override fun onPermissionRequest(r: PermissionRequest) = runOnUiThread {
        if (r.origin.host == HOST) r.grant(r.resources.filter { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE }.toTypedArray()) else r.deny()
      }
    }
    web.addJavascriptInterface(Bridge(), "ShootsNative")
    setContentView(web)
    web.loadUrl("https://$HOST/index.html")
    phonePermissions.launch(arrayOf(Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.CAMERA))
    if (saved == null && isVoiceInvocationsIntent(intent)) tell("launch", "")
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    if (isVoiceInvocationsIntent(intent)) tell("launch", "")
  }

  override fun onDestroy() {
    glasses.stop()
    web.destroy()
    super.onDestroy()
  }

  /** Sends a message to the page, or holds it until the page is up. */
  private fun tell(kind: String, data: String) = runOnUiThread {
    if (!pageReady) waiting += kind to data
    else web.evaluateJavascript("SH.native(${JSONObject.quote(kind)},${JSONObject.quote(data)})", null)
  }

  private fun serve(path: String): WebResourceResponse {
    if (path == "/glasses/frame") {
      val f = runBlocking { withTimeoutOrNull(1500) { glasses.frames.receive() } } ?: return reply(204, "No Content", "text/plain", ByteArray(0))
      return reply(200, "OK", "image/jpeg", f.jpeg, mapOf("X-Seq" to "${f.seq}", "X-Age" to "${SystemClock.elapsedRealtime() - f.at}"))
    }
    val name = path.trimStart('/').ifEmpty { "index.html" }
    val type = when (name.substringAfterLast('.')) { "html" -> "text/html"; "js" -> "text/javascript"; "mp3" -> "audio/mpeg"; else -> "application/octet-stream" }
    return try { reply(200, "OK", type, assets.open("web/$name").use { it.readBytes() }) } catch (e: java.io.IOException) { reply(404, "Not Found", "text/plain", ByteArray(0)) }
  }

  private fun reply(code: Int, reason: String, type: String, body: ByteArray, extra: Map<String, String> = emptyMap()) =
      WebResourceResponse(type, if (type.startsWith("text")) "utf-8" else null, code, reason, extra + ("Cache-Control" to "no-store"), ByteArrayInputStream(body))

  /** Runs [then] once the app is approved in Meta AI and has the permission it needs. */
  private fun withGlasses(p: Permission, then: () -> Unit) {
    if (!sdkReady) {
      phonePermissions.launch(arrayOf(Manifest.permission.BLUETOOTH_CONNECT))
      tell("note", "Allow Bluetooth so the app can reach your glasses, then try again.")
      return
    }
    if (Wearables.registrationState.value != RegistrationState.REGISTERED) {
      tell("note", "Approve Shoots House in the Meta AI app, then pick Meta glasses again.")
      Wearables.startRegistration(this)
      return
    }
    lifecycleScope.launch {
      Wearables.checkPermissionStatus(p)
          .onSuccess { if (it == PermissionStatus.Granted) then() else { afterPermission = then; glassesPermission.launch(p) } }
          .onFailure { e, _ -> tell("note", e.description) }
    }
  }

  private inner class Bridge {
    private var file: File? = null
    private var out: FileOutputStream? = null
    private var name = ""
    private var type = ""

    @JavascriptInterface fun ready() = runOnUiThread { pageReady = true; val w = waiting.toList(); waiting.clear(); w.forEach { tell(it.first, it.second) } }
    @JavascriptInterface fun startGlasses() = runOnUiThread { withGlasses(Permission.CAMERA) { glasses.start() } }
    @JavascriptInterface fun stopGlasses() = runOnUiThread { glasses.stop() }
    @JavascriptInterface fun startSpeech() = runOnUiThread { withGlasses(Permission.MICROPHONE) { glasses.startSpeech() } }
    @JavascriptInterface fun stopSpeech() = runOnUiThread { glasses.stopSpeech() }

    // Targets and videos arrive in pieces, are kept in Downloads, and targets also open the print screen.
    @JavascriptInterface fun fileBegin(n: String, t: String) { name = n.replace(Regex("[^A-Za-z0-9._-]"), "-"); type = t; file = File(cacheDir, "out.tmp").also { out = FileOutputStream(it) } }
    @JavascriptInterface fun filePart(b64: String) { out?.write(Base64.decode(b64, Base64.DEFAULT)) }
    @JavascriptInterface fun fileEnd(print: Boolean) {
      out?.close(); out = null
      val f = file ?: return
      val row = ContentValues().apply { put(MediaStore.Downloads.DISPLAY_NAME, name); put(MediaStore.Downloads.MIME_TYPE, type); put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Shoots House") }
      val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, row)
      if (uri != null) contentResolver.openOutputStream(uri)?.use { o -> f.inputStream().use { it.copyTo(o) } }
      tell("note", if (uri != null) "Saved to Downloads, Shoots House." else "The file could not be saved.")
      if (print) { val copy = f.copyTo(File(cacheDir, "print.pdf"), overwrite = true); runOnUiThread { printPdf(copy, name) } }
    }
  }

  private fun printPdf(f: File, title: String) {
    val job = object : PrintDocumentAdapter() {
      override fun onLayout(old: PrintAttributes?, new: PrintAttributes, c: CancellationSignal, cb: LayoutResultCallback, b: Bundle?) =
          cb.onLayoutFinished(PrintDocumentInfo.Builder(title).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), old != new)

      override fun onWrite(p: Array<out PageRange>, to: ParcelFileDescriptor, c: CancellationSignal, cb: WriteResultCallback) {
        try { f.inputStream().use { i -> FileOutputStream(to.fileDescriptor).use { i.copyTo(it) } }; cb.onWriteFinished(arrayOf(PageRange.ALL_PAGES)) } catch (e: java.io.IOException) { cb.onWriteFailed(e.message) }
      }
    }
    val page = PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.NA_LETTER).setColorMode(PrintAttributes.COLOR_MODE_MONOCHROME).build()
    (getSystemService(Context.PRINT_SERVICE) as PrintManager).print(title, job, page)
  }

  companion object { private const val HOST = "shootshouse.local" }
}
