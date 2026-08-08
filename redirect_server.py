#!/usr/bin/env python3
"""Device-aware redirect for NeuralSound.

    desktop / laptop  ->  web app
    Android           ->  Play Store app
    iPhone / iPad     ->  App Store app

Redirects happen server-side with a 302, before any HTML exists, so the user
never sees an intermediate page.

Two details that are not obvious
--------------------------------
1. Android gets `market://`, not `https://play.google.com/...`. The https URL
   renders the store's *web page* in the browser. It also gets no
   S.browser_fallback_url: when Chrome declines an app launch it does not
   report an error, it silently follows that fallback to the store website —
   which looks identical to the handoff never being attempted. This mirrors
   what AppsFlyer sends for moises.app.

2. Chrome only launches an external app when the navigation carries a user
   gesture. A tapped link qualifies; a URL typed into the address bar does
   not ("the Intent URI is redirected from a typed in URL"). So typing this
   server's address will look like nothing happens on Android. That is the
   documented block, not a bug. Real traffic arrives by tap and works.

Run:  python redirect_server.py
"""

import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, urlencode, quote

# 8080, not 8090: this is the port with an inbound firewall rule. Windows
# silently drops packets on unopened ports, so a phone retransmits and the
# page appears to hang for seconds before timing out.
PORT = 8080

IOS_URL = "https://apps.apple.com/us/app/neuralsound-vocal-remover-ai/id6756906827"
WEB_URL = "https://neuralsound.org/tools/music-separation"
ANDROID_PKG = "com.neuralsound.musicseparation"

# Fire tablets report Android but ship no Play Store, so a store link is a
# dead end for them. Matches the whole KF* model family, not just Silk.
FIRE = re.compile(r"\bSilk/|\bKF[A-Z]{2,5}\b|Kindle Fire", re.I)

# Either a real Mac or an iPad in desktop mode — Safari sends the same UA for
# both. Only navigator.maxTouchPoints separates them, which is client-side.
MAC_LIKE = re.compile(r"Macintosh|Mac OS X", re.I)


def detect(ua):
    """Return 'ios' | 'android' | 'web' | 'ambiguous'."""
    if re.search(r"android", ua, re.I):
        return "web" if FIRE.search(ua) else "android"
    if re.search(r"iPad|iPhone|iPod", ua):
        return "ios"
    if MAC_LIKE.search(ua):
        return "ambiguous"
    if re.search(r"CriOS|FxiOS|EdgiOS", ua, re.I):
        return "ios"
    return "web"


def with_params(url, params):
    if not params:
        return url
    return url + ("&" if "?" in url else "?") + urlencode(params, doseq=True)


def android_url(params):
    """market:// so the Play Store app takes it, never the browser."""
    raw = urlencode(params, doseq=True) if params else ""
    # Play Console reads &referrer= for install attribution.
    ref = "&referrer=" + quote(raw, safe="") if raw else ""
    return "market://details?id=%s%s" % (ANDROID_PKG, ref)


# Sent only to Mac-like clients. Renders nothing; it exists purely to read a
# touch-point count the server cannot see, then redirects immediately.
PAD_CHECK = """<!DOCTYPE html><html><head><meta charset="utf-8">
<title>NeuralSound</title><style>html{{background:#0A0C11}}</style></head><body>
<script>
  /* A MacBook reports 0 touch points; an iPad reports 5. */
  location.replace((navigator.maxTouchPoints || 0) > 1 ? {ios!r} : {web!r});
</script></body></html>"""


class Handler(BaseHTTPRequestHandler):
    server_version = "NeuralSoundRedirect/1.0"
    # Keep-alive, so a browser reuses one connection instead of paying a new
    # TCP handshake for the favicon and any prefetch.
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/favicon.ico":
            # 204 rather than send_error: no body, no extra round trip.
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return

        params = parse_qs(parsed.query, keep_blank_values=True)
        ua = self.headers.get("User-Agent", "")

        # ?platform=ios|android|web forces a branch, for testing.
        forced = (params.pop("platform", [None])[0] or "").lower()
        kind = forced if forced in ("ios", "android", "web") else detect(ua)

        if kind == "ambiguous":
            body = PAD_CHECK.format(
                ios=with_params(IOS_URL, params),
                web=with_params(WEB_URL, params),
            ).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            self.log_message("mac-like -> client checks touch points | %s", ua[:60])
            return

        if kind == "android":
            dest = android_url(params)
        elif kind == "ios":
            dest = with_params(IOS_URL, params)
        else:
            dest = with_params(WEB_URL, params)

        self.send_response(302)
        self.send_header("Location", dest)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", "0")
        self.end_headers()
        self.log_message("%-7s -> %s", kind, dest[:70])

    def log_message(self, fmt, *args):
        print("%s  %s" % (self.log_date_time_string(), fmt % args), flush=True)


if __name__ == "__main__":
    print("NeuralSound redirect on http://0.0.0.0:%d/" % PORT, flush=True)
    print("Phone test (tap a link, do not type):  http://192.168.0.149:%d/" % PORT,
          flush=True)
    # Threaded: a single-threaded server serialises requests, so one phone
    # holding a connection open stalls every other request behind it.
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    server.daemon_threads = True
    server.serve_forever()
