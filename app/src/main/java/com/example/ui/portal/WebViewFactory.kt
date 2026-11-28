package com.example.ui.portal

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Environment
import android.os.Message
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import com.example.R

interface WebViewCallbacks {
  fun onPageStarted(canGoBack: Boolean)
  fun onProgressChanged(progress: Int)
  fun onPageFinished(canGoBack: Boolean)
  fun onMainFrameError(description: String?)
  fun onHistoryUpdated(canGoBack: Boolean)
  fun onFileChooserRequested(
    callback: ValueCallback<Array<Uri>>,
    params: WebChromeClient.FileChooserParams?,
  ): Boolean
  fun onOpenPopupWindow(popupWebView: WebView)
  fun onClosePopupWindow(popupWebView: WebView)
  fun onNotifyMessage(message: String)
}

@SuppressLint("SetJavaScriptEnabled")
fun createConfiguredWebView(
  context: Context,
  callbacks: WebViewCallbacks,
  backgroundColor: Int,
  isPopup: Boolean = false,
): WebView {
  val webView =
    WebView(context).apply {
      layoutParams =
        ViewGroup.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT,
        )
      setBackgroundColor(backgroundColor)
      setLayerType(View.LAYER_TYPE_HARDWARE, null)
      scrollBarStyle = View.SCROLLBARS_INSIDE_OVERLAY
      isScrollbarFadingEnabled = true
      isHorizontalScrollBarEnabled = false
      isNestedScrollingEnabled = true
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
    builtInZoomControls = true
    displayZoomControls = false
    setSupportZoom(true)
    allowFileAccess = true
    allowContentAccess = true
    loadsImagesAutomatically = true
    blockNetworkImage = false
    offscreenPreRaster = true
    mediaPlaybackRequiresUserGesture = false
    mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
    cacheMode = WebSettings.LOAD_DEFAULT
  }

  webView.webViewClient =
    object : WebViewClient() {
      override fun shouldOverrideUrlLoading(
        view: WebView?,
        request: WebResourceRequest?,
      ): Boolean {
        val url = request?.url?.toString() ?: return false
        return handleUrlNavigation(context, view, url, callbacks)
      }

      override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
        super.onPageStarted(view, url, favicon)
        if (!isPopup) {
          callbacks.onPageStarted(view?.canGoBack() == true)
        }
      }

      override fun onPageCommitVisible(view: WebView?, url: String?) {
        super.onPageCommitVisible(view, url)
        if (!isPopup) {
          callbacks.onHistoryUpdated(view?.canGoBack() == true)
        }
        dismissAppsScriptWarningBanner(view, url)
      }

      override fun onPageFinished(view: WebView?, url: String?) {
        super.onPageFinished(view, url)
        CookieManager.getInstance().flush()
        dismissAppsScriptWarningBanner(view, url)
        if (!isPopup) {
          callbacks.onPageFinished(view?.canGoBack() == true)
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
    }

  webView.webChromeClient =
    object : WebChromeClient() {
      override fun onProgressChanged(view: WebView?, newProgress: Int) {
        super.onProgressChanged(view, newProgress)
        if (!isPopup) {
          callbacks.onProgressChanged(newProgress)
        }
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
      enqueueDownload(context, url, userAgent, contentDisposition, mimetype, callbacks)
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
  context: Context,
  url: String?,
  userAgent: String?,
  contentDisposition: String?,
  mimetype: String?,
  callbacks: WebViewCallbacks,
) {
  if (url.isNullOrBlank() || (!url.startsWith("http://") && !url.startsWith("https://"))) {
    callbacks.onNotifyMessage(context.getString(R.string.download_failed))
    return
  }

  runCatching {
      val fileName = URLUtil.guessFileName(url, contentDisposition, mimetype)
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

private fun dismissAppsScriptWarningBanner(view: WebView?, url: String?) {
  if (view == null || url.isNullOrBlank()) return
  if (!url.contains("script.google.com", ignoreCase = true)) return

  val script =
    """
    (function() {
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

      function dismissBanner() {
        ensureMobileViewport();
        var banner = findBannerContainer();
        if (!banner) return false;
        if (banner.dataset && banner.dataset.deuaDismissed === '1') return true;
        if (banner.dataset) banner.dataset.deuaDismissed = '1';
        clickDismissInside(banner);
        banner.style.setProperty('display', 'none', 'important');
        banner.style.setProperty('height', '0px', 'important');
        banner.style.setProperty('overflow', 'hidden', 'important');
        var frame = document.getElementById('sandboxFrame');
        if (frame) {
          frame.style.setProperty('top', '0px', 'important');
          frame.style.setProperty('height', '100%', 'important');
          if (frame.parentElement) {
            frame.parentElement.style.setProperty('top', '0px', 'important');
            frame.parentElement.style.setProperty('padding-top', '0px', 'important');
            frame.parentElement.style.setProperty('margin-top', '0px', 'important');
            frame.parentElement.style.setProperty('height', '100%', 'important');
          }
        }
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
