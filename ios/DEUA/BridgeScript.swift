import Foundation

// Skrip yang disuntikkan ke WebView. Web DEUA memakai objek window.DeuaNative yang sama
// dengan di Android, jadi tidak perlu kode web khusus iOS.
enum BridgeScript {
    static var source: String {
        #"""
        (function () {
          if (window.DeuaNative) return;
          var h = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.deua;
          if (!h) return;
          function send(fn, args) { try { h.postMessage({ fn: fn, args: args }); } catch (e) {} }
          window.DeuaNative = {
            appInfo: function () { return JSON.stringify({ name: 'DEUA', versionName: '\#(Config.appVersion)', versionCode: \#(Config.buildNumber), platform: 'ios' }); },
            saveDataUrl: function (d, n, t) { send('saveDataUrl', [d, n, t]); },
            copyText: function (t) { send('copyText', [String(t == null ? '' : t)]); },
            share: function (a, b, c) { send('share', [a, b, c]); },
            syncTheme: function (g, b, p) { send('syncTheme', [!!g, b, p]); },
            temaLengkap: function (j) { send('temaLengkap', [j]); },
            notify: function (a, b) { send('notify', [a, b]); },
            vibrate: function () { send('vibrate', []); },
            sesi: function (a, j, t) { send('sesi', [!!a, String(j || ''), String(t || '')]); }
          };
        })();
        """#
    }

    // Menyembunyikan banner "Aplikasi ini dibuat oleh pengguna Google Apps Script".
    static let banner: String = #"""
    (function () {
      if (window.__deuaBanner) { window.__deuaBanner(); return; }
      function teksBanner(t) {
        t = (t || '').toLowerCase();
        return t.indexOf('google apps script') !== -1 && (t.indexOf('laporkan penyalahgunaan') !== -1 || t.indexOf('report abuse') !== -1 || t.indexOf('pelajari lebih lanjut') !== -1 || t.indexOf('learn more') !== -1);
      }
      function cari() {
        var known = document.querySelector('#warning, #warning-bar, #warning-bar-table, .warning-bar, [data-warning-bar]');
        if (known && !known.querySelector('iframe')) return known;
        var c = document.querySelectorAll('body > div, body > header, body > section, body > table, div'), best = null;
        for (var i = 0; i < c.length; i++) {
          var el = c[i];
          if (!el || el.querySelector('iframe')) continue;
          var r = el.getBoundingClientRect();
          if (r.height <= 0 || r.height > 140 || r.top > 80) continue;
          if (teksBanner(el.innerText || el.textContent)) best = el;
        }
        return best;
      }
      function pinFrame() {
        var f = document.getElementById('sandboxFrame');
        if (!f) return;
        f.style.setProperty('top', '0px', 'important');
        f.style.setProperty('height', '100%', 'important');
        var p = f.parentElement;
        if (p && p !== document.body && p !== document.documentElement) {
          ['top', 'padding-top', 'margin-top'].forEach(function (k) { p.style.setProperty(k, '0px', 'important'); });
          p.style.setProperty('height', '100%', 'important');
        }
      }
      function hilang() {
        pinFrame();
        var b = cari();
        if (!b) return false;
        if (b.dataset && b.dataset.deuaDismissed === '1') return true;
        if (b.dataset) b.dataset.deuaDismissed = '1';
        var x = b.querySelector('#warning-bar-dismiss, #warning-bar-close, #dismiss-button, [aria-label*="tutup" i], [aria-label*="close" i], [aria-label*="dismiss" i], [title*="tutup" i], [title*="close" i]');
        if (x) { try { x.click(); } catch (e) {} }
        b.style.setProperty('display', 'none', 'important');
        b.style.setProperty('height', '0px', 'important');
        pinFrame();
        return true;
      }
      window.__deuaBanner = hilang;
      hilang();
      if (document.body && typeof MutationObserver !== 'undefined') {
        var mo = new MutationObserver(hilang);
        mo.observe(document.body, { childList: true, subtree: true });
        setTimeout(function () { mo.disconnect(); }, 20000);
      }
    })();
    """#
}
