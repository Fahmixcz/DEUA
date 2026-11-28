package com.example.ui.portal

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Environment
import android.os.Message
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
  isPopup: Boolean = false,
): WebView {
  val webView =
    WebView(context).apply {
      layoutParams =
        ViewGroup.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT,
        )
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
    loadWithOverviewMode = true
    useWideViewPort = true
    builtInZoomControls = false
    displayZoomControls = false
    setSupportZoom(false)
    allowFileAccess = true
    allowContentAccess = true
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
      }

      override fun onPageFinished(view: WebView?, url: String?) {
        super.onPageFinished(view, url)
        CookieManager.getInstance().flush()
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
