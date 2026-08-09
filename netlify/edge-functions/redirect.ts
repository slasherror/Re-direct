/**
 * Device-aware redirect for NeuralSound, run at the edge.
 *
 *   desktop / laptop  ->  web app
 *   iPhone / iPad     ->  App Store app
 *   Android           ->  Play Store app
 *
 * Why this is an edge function and not JavaScript in the page
 * ----------------------------------------------------------
 * In-app browsers (Instagram, Facebook, TikTok) block *scripted* navigation
 * to an app scheme. A `location.replace("itms-appss://...")` running after
 * the page has loaded is refused, so the user sits on an interstitial. The
 * same URL delivered as an HTTP redirect is part of the browser's own
 * top-level navigation, and the webview hands it to the system.
 *
 * That is the difference, not the scheme. AppsFlyer's links (moises.app)
 * work this way: 301 -> 301 -> itms-appss:// with no HTML in between.
 *
 * Three details worth keeping:
 *   - iOS goes to the https apps.apple.com URL, not itms-appss: directly.
 *     Apple's own server converts the scheme when it sees an iOS user-agent,
 *     and a webview is likelier to honour an app-scheme redirect issued by
 *     apple.com than one issued by our domain. Costs one extra hop, and is
 *     exactly what the AppsFlyer chain does.
 *   - Android gets bare `market://`, never `intent://` with
 *     S.browser_fallback_url. When a launch is declined the browser silently
 *     follows that fallback to the Play *web* page, which is impossible to
 *     distinguish from the handoff never happening. Note the asymmetry with
 *     iOS: Google performs no equivalent conversion, so the https Play URL
 *     renders the store as a web page and cannot be used here.
 *   - Response.redirect() rejects non-http(s) URLs, so the Location header is
 *     set manually. This also lets us send Cache-Control: no-store, which
 *     matters because the response varies by device.
 */

import type { Config } from "@netlify/edge-functions";

const IOS_URL =
  "https://apps.apple.com/us/app/neuralsound-vocal-remover-ai/id6756906827";
const ANDROID_PKG = "com.neuralsound.musicseparation";
const WEB_URL = "https://neuralsound.org/tools/music-separation";

// Fire tablets report Android but ship no Play Store, so a store link is a
// dead end. Matches the whole KF* model family, not just the Silk browser.
const FIRE = /\bSilk\/|\bKF[A-Z]{2,5}\b|Kindle Fire/i;

// Either a real Mac or an iPad in desktop mode — Safari sends an identical
// user-agent for both, and desktop mode is the iPad default. Only
// navigator.maxTouchPoints separates them, and that is client-side, so this
// one case needs a page. Matching on /iPad/ alone misses most iPads.
const MAC_LIKE = /Macintosh|Mac OS X/i;

type Kind = "ios" | "android" | "web" | "ambiguous";

function detect(ua: string): Kind {
  if (/android/i.test(ua)) return FIRE.test(ua) ? "web" : "android";
  if (/iPad|iPhone|iPod/.test(ua)) return "ios";
  if (MAC_LIKE.test(ua)) return "ambiguous";
  if (/CriOS|FxiOS|EdgiOS/i.test(ua)) return "ios";
  return "web";
}

function withParams(url: string, params: string): string {
  if (!params) return url;
  return url + (url.includes("?") ? "&" : "?") + params;
}

function redirect(url: string): Response {
  return new Response(null, {
    status: 302,
    headers: { Location: url, "Cache-Control": "no-store" },
  });
}

export default async (request: Request): Promise<Response> => {
  const url = new URL(request.url);
  const ua = request.headers.get("user-agent") ?? "";

  // ?platform=ios|android|web forces a branch, for testing.
  const forced = (url.searchParams.get("platform") ?? "").toLowerCase();
  url.searchParams.delete("platform");
  const params = url.searchParams.toString();

  const kind: Kind =
    forced === "ios" || forced === "android" || forced === "web"
      ? (forced as Kind)
      : detect(ua);

  const iosUrl = withParams(IOS_URL, params);
  const webUrl = withParams(WEB_URL, params);

  if (kind === "ambiguous") {
    // Renders nothing; reads a touch-point count the edge cannot see, then
    // redirects itself. MacBook -> web, iPad -> App Store.
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>NeuralSound</title><style>html{background:#0A0C11}</style></head><body>
<script>
location.replace((navigator.maxTouchPoints || 0) > 1
  ? ${JSON.stringify(iosUrl)}
  : ${JSON.stringify(webUrl)});
</script></body></html>`;
    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  if (kind === "ios") return redirect(iosUrl);

  if (kind === "android") {
    // Play Console reads &referrer= for install attribution.
    const ref = params ? `&referrer=${encodeURIComponent(params)}` : "";
    return redirect(`market://details?id=${ANDROID_PKG}${ref}`);
  }

  return redirect(webUrl);
};

export const config: Config = {
  path: "/",
};
