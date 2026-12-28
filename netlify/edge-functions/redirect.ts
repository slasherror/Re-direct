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

function openedFromInstagram(request: Request, ua: string): boolean {
  const referer = request.headers.get("referer") ?? "";
  return /\bInstagram\b/i.test(ua) ||
    /^https?:\/\/([\w-]+\.)*instagram\.com(\/|$)/i.test(referer);
}

// Where the visitor came from, such as utm_source=instagram; null when not known.
function sourceTags(request: Request, ua: string): URLSearchParams | null {
  const query = new URL(request.url).searchParams;
  let source = tag(query, "utm_source");
  if (!source && openedFromInstagram(request, ua)) source = "instagram";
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