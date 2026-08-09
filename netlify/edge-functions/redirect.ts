import type { Config } from "@netlify/edge-functions";

const IOS_URL =
  "https://apps.apple.com/us/app/neuralsound-vocal-remover-ai/id6756906827";

const ANDROID_URL =
  "https://play.google.com/store/apps/details?id=com.neuralsound.musicseparation";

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

  // Android → Google Play
  if (/Android/i.test(ua)) {
    return redirect(ANDROID_URL);
  }

  // iPhone / iPad / iPod → Apple App Store
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return redirect(IOS_URL);
  }

  // Chrome / Firefox / Edge on iOS
  if (/CriOS|FxiOS|EdgiOS/i.test(ua)) {
    return redirect(IOS_URL);
  }

  // Desktop / laptop / everything else → NeuralSound Web
  return redirect(WEB_URL);
};

export const config: Config = {
  path: "/",
};