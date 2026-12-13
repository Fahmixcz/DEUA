package com.example.ui.portal

import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.view.PixelCopy
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.graphics.ColorUtils
import com.example.R

interface WebViewCallbacks {
  fun onPageStarted(canGoBack: Boolean)
  fun onProgressChanged(progress: Int)
  fun onPageCommitVisible(canGoBack: Boolean)
  fun onPageFinished(canGoBack: Boolean)
  fun onMainFrameError(description: String?)
  fun onHistoryUpdated(canGoBack: Boolean)
  fun onThemeSynced(isDark: Boolean, backgroundArgb: Int?, primaryArgb: Int?)
  fun onWebAlert(message: String, isImportant: Boolean, jsResult: JsResult)
  fun onWebConfirm(message: String, jsResult: JsResult)
  fun onWebPrompt(message: String, defaultValue: String, jsPromptResult: JsPromptResult)
  fun onWebNotify(title: String, body: String, important: Boolean)
  fun onSaveDataUrlRequested(dataUrl: String, fileName: String, mimeType: String)
  fun onCustomViewShown(view: View, callback: WebChromeClient.CustomViewCallback)
  fun onCustomViewHidden()
  fun onFileChooserRequested(
    callback: ValueCallback<Array<Uri>>,
    params: WebChromeClient.FileChooserParams?,
  ): Boolean
  fun onOpenPopupWindow(popupWebView: WebView)
  fun onClosePopupWindow(popupWebView: WebView)
  fun onNotifyMessage(message: String)
  fun onRenderProcessGone(webView: WebView?, isPopup: Boolean, didCrash: Boolean)
  fun onWebPermissionRequest(request: PermissionRequest)
}

@SuppressLint("SetJavaScriptEnabled")
fun createConfiguredWebView(
  context: Context,
  callbacks: WebViewCallbacks,
  backgroundColor: Int,
  isPopup: Boolean = false,
): WebView {
  val webView =
    (if (isPopup) WebView(context) else DeuaWebView(context)).apply {
      layoutParams =
        ViewGroup.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT,
        )
      setBackgroundColor(backgroundColor)
      scrollBarStyle = View.SCROLLBARS_INSIDE_OVERLAY
      isScrollbarFadingEnabled = true
      isHorizontalScrollBarEnabled = false
      isNestedScrollingEnabled = false
      isFocusable = true
      isFocusableInTouchMode = true
      overScrollMode = View.OVER_SCROLL_NEVER
      setInitialScale(0)
    }

  val cookieManager = CookieManager.getInstance()
  cookieManager.setAcceptCookie(true)
  cookieManager.setAcceptThirdPartyCookies(webView, true)

  webView.settings.apply {
    javaScriptEnabled = true
    domStorageEnabled = true
    databaseEnabled = true
    javaScriptCanOpenWindowsAutomatically = true
    setSupportMultipleWindows(true)
    loadWithOverviewMode = false
    useWideViewPort = true
    textZoom = 100
    // Zoom bawaan WebView dimatikan: cubit/geser di foto tidak boleh memperbesar atau menggeser seluruh halaman.
    builtInZoomControls = false
    displayZoomControls = false
    setSupportZoom(false)
    allowFileAccess = false
    allowContentAccess = false
    loadsImagesAutomatically = true
    blockNetworkImage = false
    mediaPlaybackRequiresUserGesture = false
    mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
    cacheMode = WebSettings.LOAD_DEFAULT
  }

  val bridge =
    DeuaWebBridge(
      context = context,
      onUiNotify = { title, body, important -> callbacks.onWebNotify(title, body, important) },
      onThemeSynced = { isDark, bgArgb, primaryArgb ->
        callbacks.onThemeSynced(isDark, bgArgb, primaryArgb)
      },
      onSaveDataUrlRequested = { dataUrl, fileName, mimeType ->
        callbacks.onSaveDataUrlRequested(dataUrl, fileName, mimeType)
      },
      onToastMessage = { msg -> callbacks.onNotifyMessage(msg) },
    )
  // Jendela popup (mis. tautan eksternal) tidak diberi jembatan: hanya halaman utama yang dipercaya.
  if (!isPopup) {
    webView.addJavascriptInterface(bridge, "DeuaNative")
    webView.addJavascriptInterface(bridge, "AndroidBridge")
  }

  var initialTitleObserved = false
  var lastNotifiedTitle: String? = null

  webView.webViewClient =
    object : WebViewClient() {
      override fun shouldOverrideUrlLoading(
        view: WebView?,
        request: WebResourceRequest?,
      ): Boolean {
        val req = request ?: return false
        val url = req.url?.toString() ?: return false
        // Frame di dalam halaman (iframe Apps Script) dibiarkan memuat sendiri.
        if (!req.isForMainFrame) return false
        if (WebPortalConfig.isWebUrl(url)) {
          val target = WebPortalConfig.unwrapRedirect(url)
          return when (WebPortalConfig.webTarget(target)) {
            WebPortalConfig.WebTarget.APP -> false
            WebPortalConfig.WebTarget.POPUP -> {
              if (isPopup) {
                false
              } else {
                val popup = createConfiguredWebView(context, callbacks, backgroundColor, isPopup = true)
                popup.loadUrl(target)
                callbacks.onOpenPopupWindow(popup)
                true
              }
            }
            WebPortalConfig.WebTarget.EXTERNAL -> {
              launchExternalIntent(context, Intent(Intent.ACTION_VIEW, Uri.parse(target)), callbacks)
              // Popup kosong yang hanya dipakai untuk membuka tautan luar ditutup lagi.
              if (isPopup && view != null && !view.canGoBack()) {
                view.post { callbacks.onClosePopupWindow(view) }
              }
              true
            }
          }
        }
        return handleUrlNavigation(context, view, url, callbacks)
      }

      override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
        super.onPageStarted(view, url, favicon)
        dismissAppsScriptWarningBanner(view, url)
        if (!isPopup) {
          MeetingSession.clear(context) // halaman dimuat ulang: sesi lama sudah tidak ada
          callbacks.onPageStarted(view?.canGoBack() == true)
        } else if (
          view != null && url != null && WebPortalConfig.isWebUrl(url) &&
            WebPortalConfig.webTarget(url) == WebPortalConfig.WebTarget.EXTERNAL
        ) {
          // Popup yang menuju situs luar: buka di browser lalu tutup popup-nya.
          view.stopLoading()
          launchExternalIntent(context, Intent(Intent.ACTION_VIEW, Uri.parse(url)), callbacks)
          view.post { callbacks.onClosePopupWindow(view) }
        }
      }

      override fun onPageCommitVisible(view: WebView?, url: String?) {
        super.onPageCommitVisible(view, url)
        if (!isPopup) {
          callbacks.onPageCommitVisible(view?.canGoBack() == true)
        }
        dismissAppsScriptWarningBanner(view, url)
      }

      override fun onPageFinished(view: WebView?, url: String?) {
        super.onPageFinished(view, url)
        CookieManager.getInstance().flush()
        dismissAppsScriptWarningBanner(view, url)
        if (!isPopup && view != null) {
          callbacks.onPageFinished(view.canGoBack())
          view.postDelayed(
            { sampleWebsiteThemeFromWebView(view, callbacks) },
            550L,
          )
          view.postDelayed(
            { sampleWebsiteThemeFromWebView(view, callbacks) },
            1600L,
          )
        }
      }

      override fun onReceivedError(
        view: WebView?,
        request: WebResourceRequest?,
        error: WebResourceError?,
      ) {
        super.onReceivedError(view, request, error)
        if (!isPopup && request?.isForMainFrame == true) {
          val errorCode = error?.errorCode ?: ERROR_UNKNOWN
          if (errorCode != ERROR_UNSUPPORTED_AUTH_SCHEME) {
            callbacks.onMainFrameError(error?.description?.toString())
          }
        }
      }

      override fun onReceivedHttpError(
        view: WebView?,
        request: WebResourceRequest?,
        errorResponse: WebResourceResponse?,
      ) {
        super.onReceivedHttpError(view, request, errorResponse)
        val status = errorResponse?.statusCode ?: 0
        if (!isPopup && request?.isForMainFrame == true && status >= 500) {
          callbacks.onMainFrameError("HTTP $status")
        }
      }

      // Proses render WebView mati (kehabisan memori / crash). Tanpa penanganan ini seluruh aplikasi ikut tertutup.
      override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
        callbacks.onRenderProcessGone(view, isPopup, detail?.didCrash() == true)
        return true
      }
    }

  webView.webChromeClient =
    object : WebChromeClient() {
      // Kamera & mikrofon hanya untuk halaman Apps Script di tampilan utama.
      override fun onPermissionRequest(request: PermissionRequest?) {
        if (request == null) return
        if (isPopup || !WebPortalConfig.isMediaOrigin(request.origin?.toString())) {
          request.deny()
          return
        }
        callbacks.onWebPermissionRequest(request)
      }

      override fun onProgressChanged(view: WebView?, newProgress: Int) {
        super.onProgressChanged(view, newProgress)
        if (!isPopup) {
          callbacks.onProgressChanged(newProgress)
        }
      }

      override fun onReceivedTitle(view: WebView?, title: String?) {
        super.onReceivedTitle(view, title)
        if (isPopup || title.isNullOrBlank()) return
        val trimmed = title.trim()
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return
        if (!initialTitleObserved) {
          initialTitleObserved = true
          lastNotifiedTitle = trimmed
          return
        }
        if (trimmed == lastNotifiedTitle) return
        val hasUnreadBadge = Regex("^\\(\\d+\\).*").matches(trimmed)
        val isUrgent = NotificationHelper.isImportantMessage(trimmed, null)
        if (hasUnreadBadge || isUrgent) {
          lastNotifiedTitle = trimmed
          NotificationHelper.showWebSyncedNotification(
            context = context,
            title = context.getString(R.string.app_name),
            body = trimmed,
            forceImportant = isUrgent,
          )
        }
      }

      override fun onJsAlert(
        view: WebView?,
        url: String?,
        message: String?,
        result: JsResult?,
      ): Boolean {
        if (result == null) return false
        val body = message?.trim().orEmpty()
        val isImportant = NotificationHelper.isImportantMessage(null, body)
        if (body.isNotEmpty() && isImportant) {
          NotificationHelper.showWebSyncedNotification(
            context = context,
            title =
              if (isImportant) {
                context.getString(R.string.web_alert_title_important)
              } else {
                context.getString(R.string.app_name)
              },
            body = body,
            forceImportant = isImportant,
          )
        }
        callbacks.onWebAlert(body, isImportant, result)
        return true
      }

      override fun onJsConfirm(
        view: WebView?,
        url: String?,
        message: String?,
        result: JsResult?,
      ): Boolean {
        if (result == null) return false
        callbacks.onWebConfirm(message?.trim().orEmpty(), result)
        return true
      }

      override fun onJsPrompt(
        view: WebView?,
        url: String?,
        message: String?,
        defaultValue: String?,
        result: JsPromptResult?,
      ): Boolean {
        if (result == null) return false
        callbacks.onWebPrompt(
          message?.trim().orEmpty(),
          defaultValue.orEmpty(),
          result,
        )
        return true
      }

      override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
        if (view != null && callback != null) {
          callbacks.onCustomViewShown(view, callback)
        } else {
          super.onShowCustomView(view, callback)
        }
      }

      override fun onHideCustomView() {
        callbacks.onCustomViewHidden()
        super.onHideCustomView()
      }

      override fun onShowFileChooser(
        webView: WebView?,
        filePathCallback: ValueCallback<Array<Uri>>?,
        fileChooserParams: FileChooserParams?,
      ): Boolean {
        if (filePathCallback == null) return false
        return callbacks.onFileChooserRequested(filePathCallback, fileChooserParams)
      }

      override fun onCreateWindow(
        view: WebView?,
        isDialog: Boolean,
        isUserGesture: Boolean,
        resultMsg: Message?,
      ): Boolean {
        val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
        val popupWebView =
          createConfiguredWebView(
            context = context,
            callbacks = callbacks,
            backgroundColor = backgroundColor,
            isPopup = true,
          )
        transport.webView = popupWebView
        resultMsg.sendToTarget()
        callbacks.onOpenPopupWindow(popupWebView)
        return true
      }

      override fun onCloseWindow(window: WebView?) {
        super.onCloseWindow(window)
        if (window != null && isPopup) {
          callbacks.onClosePopupWindow(window)
        }
      }
    }

  webView.setDownloadListener(
    DownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
      enqueueDownload(webView, context, url, userAgent, contentDisposition, mimetype, callbacks)
    }
  )

  return webView
}

private fun handleUrlNavigation(
  context: Context,
  view: WebView?,
  url: String,
  callbacks: WebViewCallbacks,
): Boolean {
  return when (val route = WebPortalConfig.resolveUrlRoute(url)) {
    WebPortalConfig.UrlRoute.LoadInWebView -> false
    WebPortalConfig.UrlRoute.Ignore -> true
    is WebPortalConfig.UrlRoute.OpenExternalApp -> {
      launchExternalIntent(context, Intent(Intent.ACTION_VIEW, route.uri), callbacks)
      true
    }
    is WebPortalConfig.UrlRoute.OpenIntentUri -> {
      val handled =
        runCatching {
            val intent = Intent.parseUri(route.rawUrl, Intent.URI_INTENT_SCHEME)
            intent.addCategory(Intent.CATEGORY_BROWSABLE)
            intent.component = null
            intent.selector = null
            if (intent.resolveActivity(context.packageManager) != null) {
              context.startActivity(intent)
              true
            } else {
              false
            }
          }
          .getOrDefault(false)

      if (!handled) {
        val fallbackUrl = WebPortalConfig.extractBrowserFallbackUrl(route.rawUrl)
        if (fallbackUrl != null) {
          view?.loadUrl(fallbackUrl)
        } else {
          callbacks.onNotifyMessage(context.getString(R.string.external_app_unavailable))
        }
      }
      true
    }
  }
}

private fun launchExternalIntent(
  context: Context,
  intent: Intent,
  callbacks: WebViewCallbacks,
) {
  runCatching {
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }
    .onFailure {
      callbacks.onNotifyMessage(context.getString(R.string.external_app_unavailable))
    }
}

private fun enqueueDownload(
  webView: WebView,
  context: Context,
  url: String?,
  userAgent: String?,
  contentDisposition: String?,
  mimetype: String?,
  callbacks: WebViewCallbacks,
) {
  if (url.isNullOrBlank()) {
    callbacks.onNotifyMessage(context.getString(R.string.download_failed))
    return
  }

  val rawFileName = URLUtil.guessFileName(url, contentDisposition, mimetype)
  val fileName =
    rawFileName.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(180).ifEmpty { "unduhan_deua" }
  val safeMime = mimetype?.takeIf { it.isNotBlank() } ?: "*/*"

  if (url.startsWith("data:", ignoreCase = true)) {
    callbacks.onSaveDataUrlRequested(url, fileName, safeMime)
    return
  }

  if (url.startsWith("blob:", ignoreCase = true)) {
    val escapedUrl = url.replace("\\", "\\\\").replace("'", "\\'")
    val escapedName = fileName.replace("\\", "\\\\").replace("'", "\\'")
    val escapedMime = safeMime.replace("\\", "\\\\").replace("'", "\\'")
    val failedMsg = context.getString(R.string.download_failed).replace("'", "\\'")
    val blobBridgeJs =
      """
      (function() {
        fetch('$escapedUrl')
          .then(function(r) { return r.blob(); })
          .then(function(blob) {
            var reader = new FileReader();
            reader.onloadend = function() {
              if (window.DeuaNative && reader.result) {
                window.DeuaNative.saveDataUrl(reader.result, '$escapedName', blob.type || '$escapedMime');
              }
            };
            reader.readAsDataURL(blob);
          })
          .catch(function() {
            if (window.DeuaNative && window.DeuaNative.postMessage) {
              window.DeuaNative.notify('DEUA', '$failedMsg', false);
            }
          });
      })();
      """.trimIndent()
    webView.evaluateJavascript(blobBridgeJs, null)
    return
  }

  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    callbacks.onNotifyMessage(context.getString(R.string.download_failed))
    return
  }

  runCatching {
      val request =
        DownloadManager.Request(Uri.parse(url)).apply {
          setMimeType(mimetype)
          val cookies = CookieManager.getInstance().getCookie(url)
          if (!cookies.isNullOrBlank()) {
            addRequestHeader("Cookie", cookies)
          }
          if (!userAgent.isNullOrBlank()) {
            addRequestHeader("User-Agent", userAgent)
          }
          setTitle(fileName)
          setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
          setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
        }
      val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      manager.enqueue(request)
      callbacks.onNotifyMessage(context.getString(R.string.download_started, fileName))
    }
    .onFailure {
      callbacks.onNotifyMessage(context.getString(R.string.download_failed))
    }
}

private fun sampleWebsiteThemeFromWebView(
  webView: WebView,
  callbacks: WebViewCallbacks,
) {
  if (!webView.isAttachedToWindow || webView.width <= 0 || webView.height <= 0) return

  val themeProbeJs =
    """
    (function() {
      var metaTheme = document.querySelector('meta[name="theme-color"]');
      var metaColor = metaTheme ? metaTheme.getAttribute('content') : '';
      var root = document.documentElement;
      var body = document.body;
      var rootBg = root ? getComputedStyle(root).backgroundColor : '';
      var bodyBg = body ? getComputedStyle(body).backgroundColor : '';
      var cls = ((root ? root.className : '') + ' ' + (body ? body.className : '')).toLowerCase();
      var attr = ((root ? root.getAttribute('data-theme') : '') || (body ? body.getAttribute('data-theme') : '') || '').toLowerCase();
      return JSON.stringify({ metaColor: metaColor || '', rootBg: rootBg || '', bodyBg: bodyBg || '', cls: cls, attr: attr });
    })();
    """.trimIndent()

  webView.evaluateJavascript(themeProbeJs) { rawResult ->
    if (!webView.isAttachedToWindow) return@evaluateJavascript
    var metaPrimaryArgb: Int? = null
    var cssBgArgb: Int? = null
    var explicitDarkHint: Boolean? = null

    runCatching {
      val unquoted =
        rawResult?.trim()?.removeSurrounding("\"")?.replace("\\\"", "\"")?.replace("\\\\", "\\")
      if (!unquoted.isNullOrBlank() && unquoted.startsWith("{")) {
        val json = org.json.JSONObject(unquoted)
        metaPrimaryArgb = WebPortalViewModel.parseCssColorArgb(json.optString("metaColor"))
        cssBgArgb =
          WebPortalViewModel.parseCssColorArgb(json.optString("bodyBg"))
            ?: WebPortalViewModel.parseCssColorArgb(json.optString("rootBg"))
        val hintText = "${json.optString("cls")} ${json.optString("attr")}"
        if (hintText.contains("dark")) explicitDarkHint = true
        else if (hintText.contains("light")) explicitDarkHint = false
      }
    }

    sampleRenderedEdgeColorSafe(webView) { sampledEdgeColor ->
      val luminanceColor = sampledEdgeColor ?: cssBgArgb ?: metaPrimaryArgb
      val resolvedDark =
        when {
          luminanceColor != null -> ColorUtils.calculateLuminance(luminanceColor) < 0.4
          explicitDarkHint != null -> explicitDarkHint
          else -> null
        }

      if (resolvedDark != null) {
        callbacks.onThemeSynced(resolvedDark, cssBgArgb, metaPrimaryArgb)
      }
    }
  }
}

private tailrec fun Context.findActivity(): Activity? =
  when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
  }

private fun sampleRenderedEdgeColorSafe(
  webView: WebView,
  onResult: (Int?) -> Unit,
) {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || !webView.isAttachedToWindow) {
    onResult(null)
    return
  }
  val window = webView.context.findActivity()?.window
  if (window == null || webView.width < 16 || webView.height < 16) {
    onResult(null)
    return
  }
  val location = IntArray(2)
  webView.getLocationInWindow(location)
  val srcRect =
    Rect(
      location[0],
      location[1],
      location[0] + webView.width,
      location[1] + webView.height,
    )
  if (srcRect.isEmpty) {
    onResult(null)
    return
  }

  val sampleSize = 12
  val bitmap = Bitmap.createBitmap(sampleSize, sampleSize, Bitmap.Config.ARGB_8888)
  runCatching {
      PixelCopy.request(
        window,
        srcRect,
        bitmap,
        { copyResult ->
          val color =
            if (copyResult == PixelCopy.SUCCESS) {
              listOf(
                  bitmap.getPixel(2, 1),
                  bitmap.getPixel(sampleSize / 2, 1),
                  bitmap.getPixel(sampleSize - 3, 1),
                  bitmap.getPixel(2, sampleSize - 2),
                )
                .firstOrNull { android.graphics.Color.alpha(it) > 200 }
            } else {
              null
            }
          bitmap.recycle()
          onResult(color)
        },
        Handler(Looper.getMainLooper()),
      )
    }
    .onFailure {
      bitmap.recycle()
      onResult(null)
    }
}

private fun dismissAppsScriptWarningBanner(view: WebView?, url: String?) {
  if (view == null || url.isNullOrBlank()) return
  if (!url.contains("script.google.com", ignoreCase = true)) return

  val script =
    """
    (function() {
      function ensureWebFeatureShims() {
        if (window.__deuaFeatureShims) return;
        window.__deuaFeatureShims = true;
        if (window.DeuaNative) {
          var NativeNotify = function(title, options) {
            var opts = options || {};
            var body = opts.body || '';
            var tag = String(opts.tag || '').toLowerCase();
            var important = Boolean(
              opts.requireInteraction ||
              (opts.data && (opts.data.important || opts.data.urgent)) ||
              tag.indexOf('penting') !== -1 ||
              tag.indexOf('important') !== -1 ||
              tag.indexOf('urgent') !== -1
            );
            window.DeuaNative.notify(String(title || 'DEUA'), String(body), important);
            this.title = title;
            this.body = body;
          };
          NativeNotify.permission = 'granted';
          NativeNotify.requestPermission = function(cb) {
            if (typeof cb === 'function') cb('granted');
            return Promise.resolve('granted');
          };
          window.Notification = NativeNotify;

          if (!navigator.share) {
            navigator.share = function(data) {
              var d = data || {};
              window.DeuaNative.share(d.title || '', d.text || '', d.url || '');
              return Promise.resolve();
            };
          }

          window.addEventListener('message', function(ev) {
            var payload = ev && ev.data;
            if (!payload || typeof payload !== 'object') return;
            var t = String(payload.type || payload.deuaAction || '').toLowerCase();
            if (t === 'theme' || t === 'sync_theme' || t === 'notify' || t === 'share' || t === 'copy' || t === 'vibrate') {
              try {
                if (t === 'sync_theme') payload.type = 'theme';
                window.DeuaNative.postMessage(JSON.stringify(payload));
              } catch (e) {}
            }
          });
        }
      }

      function ensureMobileViewport() {
        var head = document.head || document.getElementsByTagName('head')[0] || document.documentElement;
        if (!head) return;
        var meta = document.querySelector('meta[name="viewport"]');
        if (!meta) {
          meta = document.createElement('meta');
          meta.name = 'viewport';
          head.appendChild(meta);
        }
        if (!meta.content || meta.content.indexOf('width=device-width') === -1) {
          meta.content = 'width=device-width, initial-scale=1.0, viewport-fit=cover';
        }
      }

      function injectCropCss() {
        if (document.getElementById('deuaCropCss')) return;
        var st = document.createElement('style');
        st.id = 'deuaCropCss';
        st.textContent = '#warning,#warning-bar,#warning-bar-table,.warning-bar,[data-warning-bar]{display:none!important;height:0!important}' +
          'html,body{margin:0!important;padding:0!important;background:transparent!important}' +
          '#sandboxFrame{top:0!important;height:100%!important}';
        (document.head || document.documentElement).appendChild(st);
      }
      injectCropCss();
      ensureWebFeatureShims();
      ensureMobileViewport();

      if (window.__deuaBannerObserverInstalled) {
        if (typeof window.__deuaDismissBanner === 'function') {
          window.__deuaDismissBanner();
        }
        return;
      }
      window.__deuaBannerObserverInstalled = true;

      function isBannerText(text) {
        if (!text) return false;
        var t = text.toLowerCase();
        return t.indexOf('google apps script') !== -1 &&
          (t.indexOf('laporkan penyalahgunaan') !== -1 ||
           t.indexOf('report abuse') !== -1 ||
           t.indexOf('pelajari lebih lanjut') !== -1 ||
           t.indexOf('learn more') !== -1);
      }

      function findBannerContainer() {
        var known = document.querySelector(
          '#warning, #warning-bar, #warning-bar-table, .warning-bar, [data-warning-bar]'
        );
        if (known && !known.querySelector('iframe')) {
          return known;
        }
        var candidates = document.querySelectorAll(
          'body > div, body > header, body > section, body > table, div'
        );
        var best = null;
        for (var i = 0; i < candidates.length; i++) {
          var el = candidates[i];
          if (!el || el.querySelector('iframe')) continue;
          var rect = el.getBoundingClientRect();
          if (rect.height <= 0 || rect.height > 140 || rect.top > 80) continue;
          if (isBannerText(el.innerText || el.textContent)) {
            best = el;
          }
        }
        return best;
      }

      function clickDismissInside(banner) {
        var directDismiss = banner.querySelector(
          '#warning-bar-dismiss, #warning-bar-close, #dismiss-button, ' +
          '[aria-label*="tutup" i], [aria-label*="close" i], [aria-label*="dismiss" i], ' +
          '[title*="tutup" i], [title*="close" i], [title*="dismiss" i]'
        );
        if (directDismiss) {
          directDismiss.click();
          return true;
        }
        var clickables = banner.querySelectorAll('button, [role="button"], a, span, div, svg');
        var bestTarget = null;
        var maxRight = -1;
        for (var i = 0; i < clickables.length; i++) {
          var item = clickables[i];
          var label = (item.innerText || item.textContent || '').trim().toLowerCase();
          if (label.indexOf('laporkan') !== -1 || label.indexOf('report') !== -1 ||
              label.indexOf('pelajari') !== -1 || label.indexOf('learn') !== -1 ||
              label.indexOf('google apps script') !== -1) {
            continue;
          }
          var r = item.getBoundingClientRect();
          if (r.width > 0 && r.width <= 64 && r.height > 0 && r.height <= 64 && r.right >= maxRight) {
            maxRight = r.right;
            bestTarget = item;
          }
        }
        if (bestTarget) {
          if (typeof bestTarget.click === 'function') {
            bestTarget.click();
          } else {
            bestTarget.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          }
          return true;
        }
        return false;
      }

      function pinSandboxFrame() {
        var frame = document.getElementById('sandboxFrame');
        if (frame) {
          frame.style.setProperty('top', '0px', 'important');
          frame.style.setProperty('height', '100%', 'important');
          var p = frame.parentElement;
          if (p && p !== document.body && p !== document.documentElement) {
            p.style.setProperty('top', '0px', 'important');
            p.style.setProperty('padding-top', '0px', 'important');
            p.style.setProperty('margin-top', '0px', 'important');
            p.style.setProperty('height', '100%', 'important');
          }
        }
      }

      function dismissBanner() {
        ensureMobileViewport();
        pinSandboxFrame();
        var banner = findBannerContainer();
        if (!banner) return false;
        if (banner.dataset && banner.dataset.deuaDismissed === '1') return true;
        if (banner.dataset) banner.dataset.deuaDismissed = '1';
        clickDismissInside(banner);
        banner.style.setProperty('display', 'none', 'important');
        banner.style.setProperty('height', '0px', 'important');
        banner.style.setProperty('overflow', 'hidden', 'important');
        pinSandboxFrame();
        return true;
      }

      window.__deuaDismissBanner = dismissBanner;
      dismissBanner();

      if (document.body && typeof MutationObserver !== 'undefined') {
        var observer = new MutationObserver(function() {
          dismissBanner();
        });
        observer.observe(document.body, { childList: true, subtree: true });
        setTimeout(function() { observer.disconnect(); }, 15000);
      }
    })();
    """.trimIndent()

  view.evaluateJavascript(script, null)
}
