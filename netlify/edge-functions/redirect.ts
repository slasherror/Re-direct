import type { Config } from "@netlify/edge-functions";

const IOS_URL =
  "https://apps.apple.com/us/app/neuralsound-vocal-remover-ai/id6756906827";

const ANDROID_URL =
  "https://play.google.com/store/apps/details?id=com.neuralsound.musicseparation";

const WEB_URL =
  "https://neuralsound.org/tools/music-separation";

// Apple counts App Store campaigns only when this is filled in: App Store
// Connect > Analytics > generate a campaign link, and copy the number after pt=.
const APPLE_PROVIDER_TOKEN = "";

function redirect(url: string): Response {
  return new Response(null, {
    status: 302,
    headers: {
      Location: url,
      "Cache-Control": "no-store",
    },
  });
}

function tag(query: URLSearchParams, name: string): string {
  return (query.get(name) ?? "").trim().toLowerCase().slice(0, 100);
}

// The plain link sits in the Instagram bio, so a visit that carries no clue at
// all counts as this. Set it to "" if the link is shared widely elsewhere.
const DEFAULT_SOURCE = "instagram";

// What each app writes in its built-in browser's user agent.
const APP_BROWSERS: [string, RegExp][] = [
  ["instagram", /\bInstagram\b/i],
  ["facebook", /\bFB(AN|AV|_IAB)\b/i],
  ["tiktok", /musical_ly|BytedanceWebview|\btrill_/i],
];

// The site, or Android app, that the visitor came from.
const REFERRERS: [string, RegExp][] = [
  ["instagram", /(^|\.)instagram\.com$|^com\.instagram\.android$/],
  ["facebook", /(^|\.)facebook\.com$|^com\.facebook\.\w+$/],
  ["tiktok", /(^|\.)tiktok\.com$/],
  ["youtube", /(^|\.)youtube\.com$|^com\.google\.android\.youtube$/],
  ["website", /(^|\.)neuralsound\.org$/],
];

function match(list: [string, RegExp][], text: string): string {
  return list.find(([, pattern]) => pattern.test(text))?.[0] ?? "";
}

function detectSource(request: Request, ua: string): string {
  const app = match(APP_BROWSERS, ua);
  if (app) return app;
  const referer = request.headers.get("referer") ?? "";
  if (!referer) return DEFAULT_SOURCE;
  // A referrer that is not listed is a known other place, so nothing is guessed.
  const host = /^[a-z-]+:\/\/([^/?#:]+)/i.exec(referer)?.[1] ?? "";
  return match(REFERRERS, host.toLowerCase());
}

// Where the visitor came from, such as utm_source=instagram; null when not known.
function sourceTags(request: Request, ua: string): URLSearchParams | null {
  const query = new URL(request.url).searchParams;
  let source = tag(query, "utm_source") || detectSource(request, ua);
  // The app and backend only know the full name.
  if (source === "ig") source = "instagram";
  if (!source) return null;

  const tags = new URLSearchParams({ utm_source: source });
  for (const name of ["utm_medium", "utm_campaign"]) {
    const value = tag(query, name);
    if (value) tags.set(name, value);
  }
  return tags;
}

// Play gives the referrer text to the app after install.
function androidUrl(tags: URLSearchParams | null): string {
  if (!tags) return ANDROID_URL;
  return `${ANDROID_URL}&referrer=${encodeURIComponent(tags.toString())}`;
}

// The App Store ignores utm tags; ct is its own campaign tag.
function iosUrl(tags: URLSearchParams | null): string {
  if (!tags) return IOS_URL;
  const campaign = new URLSearchParams({ ct: tags.get("utm_source") ?? "", mt: "8" });
  if (APPLE_PROVIDER_TOKEN) campaign.set("pt", APPLE_PROVIDER_TOKEN);
  return `${IOS_URL}?${campaign}`;
}

function webUrl(tags: URLSearchParams | null): string {
  return tags ? `${WEB_URL}?${tags}` : WEB_URL;
}

export default (request: Request): Response => {
  const ua = request.headers.get("user-agent") ?? "";
  const tags = sourceTags(request, ua);

  // Android
  if (/Android/i.test(ua)) {
    return redirect(androidUrl(tags));
  }

  // iPhone / iPad / iPod
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return redirect(iosUrl(tags));
  }

  // iOS Chrome / Firefox / Edge
  if (/CriOS|FxiOS|EdgiOS/i.test(ua)) {
    return redirect(iosUrl(tags));
  }

  // Desktop / everything else
  return redirect(webUrl(tags));
};

export const config: Config = {
  path: "/",
};
