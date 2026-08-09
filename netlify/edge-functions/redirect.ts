import type { Config } from "@netlify/edge-functions";

// Short id form with ?mt=8 — the exact shape AppsFlyer sends. Apple's server
// 301s this to itms-appss:// when it sees an iOS user-agent, so the App Store
// app opens rather than the web listing.
const IOS_URL =
  "https://apps.apple.com/us/app/id6756906827?mt=8";

// market://, not https://play.google.com. Google performs no equivalent of
// Apple's scheme conversion: the https URL returns 200 and renders the store
// as a web page. market:// has no web handler, so the Play Store app takes it.
const ANDROID_URL =
  "market://details?id=com.neuralsound.musicseparation";

const WEB_URL =
  "https://neuralsound.org/tools/music-separation";

function redirect(url: string): Response {
  return new Response(null, {
    status: 302,
    headers: {
      Location: url,
      "Cache-Control": "no-store",
    },
  });
}

export default (request: Request): Response => {
  const ua = request.headers.get("user-agent") ?? "";

  // Android
  if (/Android/i.test(ua)) {
    return redirect(ANDROID_URL);
  }

  // iPhone / iPad / iPod
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return redirect(IOS_URL);
  }

  // iOS browsers such as Chrome / Firefox / Edge
  if (/CriOS|FxiOS|EdgiOS/i.test(ua)) {
    return redirect(IOS_URL);
  }

  // Desktop / laptop / everything else
  return redirect(WEB_URL);
};

export const config: Config = {
  path: "/",
};
