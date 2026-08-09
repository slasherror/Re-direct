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
 * Two details worth keeping:
 *   - Android gets bare `market://`, never `intent://` with
 *     S.browser_fallback_url. When a launch is declined the browser silently
 *     follows that fallback to the Play *web* page, which is impossible to
 *     distinguish from the handoff never happening.
 *   - Response.redirect() rejects non-http(s) URLs, so the Location header is
 *     set manually.
 */

const IOS_APP_ID = "6756906827";
const ANDROID_PKG = "com.neuralsound.musicseparation";
const WEB_URL = "https://neuralsound.org/tools/music-separation";

// Fire tablets report Android but ship no Play Store, so a store link is a
// dead end. Matches the whole KF* model family, not just the Silk browser.
const FIRE = /\bSilk\/|\bKF[A-Z]{2,5}\b|Kindle Fire/i;

// Either a real Mac or an iPad in desktop mode — Safari sends an identical
// user-agent for both. Only navigator.maxTouchPoints separates them, and that
// is client-side, so this one case needs a page.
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

  const webUrl = withParams(WEB_URL, params);

  if (kind === "ambiguous") {
    // Renders nothing; reads a touch-point count the edge cannot see, then
    // redirects itself. MacBook -> web, iPad -> App Store.
    const iosUrl = `itms-appss://apps.apple.com/us/app/id${IOS_APP_ID}?mt=8`;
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

  let dest: string;
  if (kind === "ios") {
    dest = `itms-appss://apps.apple.com/us/app/id${IOS_APP_ID}?mt=8`;
  } else if (kind === "android") {
    // Play Console reads &referrer= for install attribution.
    const ref = params ? `&referrer=${encodeURIComponent(params)}` : "";
    dest = `market://details?id=${ANDROID_PKG}${ref}`;
  } else {
    dest = webUrl;
  }

  return new Response(null, {
    status: 302,
    headers: { Location: dest, "Cache-Control": "no-store" },
  });
};

export const config = { path: "/" };
