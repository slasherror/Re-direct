// Run from the project folder: node --test tests/redirect.test.mjs
// Needs a Node that loads .ts files: 22.18 or later from nodejs.org, not the Ubuntu package.
// AC-n ids: FEAT-0012, specs/mss-install-source-attribution/spec.md in the workspace.
import assert from "node:assert/strict";
import { test } from "node:test";
import handler from "../netlify/edge-functions/redirect.ts";

const LISTING =
  "https://play.google.com/store/apps/details?id=com.neuralsound.musicseparation";
const CHROME_ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const INSTAGRAM_ANDROID =
  "Mozilla/5.0 (Linux; Android 14; SM-S911B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 Instagram 358.0.0.51.95 Android (34/14; 480dpi)";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 358.0";
const DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

function visit(query, userAgent, headers = {}) {
  const response = handler(
    new Request(`https://example.test/${query}`, {
      headers: { "user-agent": userAgent, ...headers },
    }),
  );
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("cache-control"), "no-store");
  return response.headers.get("location");
}

// What Play hands to the app: the referrer parameter, decoded once.
const referrerOf = (link) => new URL(link).searchParams.get("referrer");

test("AC-1: the master link opened inside Instagram gives the exact link from the guide", () => {
  assert.equal(visit("", INSTAGRAM_ANDROID), `${LISTING}&referrer=utm_source%3Dinstagram`);
});

test("AC-1: medium and campaign are kept and encoded once", () => {
  const link = visit(
    "?utm_source=instagram&utm_medium=story&utm_campaign=new_year_2027",
    INSTAGRAM_ANDROID,
  );
  assert.equal(
    link,
    `${LISTING}&referrer=utm_source%3Dinstagram%26utm_medium%3Dstory%26utm_campaign%3Dnew_year_2027`,
  );
});

test("AC-1: an untagged link opened inside Instagram counts as instagram", () => {
  assert.equal(referrerOf(visit("", INSTAGRAM_ANDROID)), "utm_source=instagram");
  assert.equal(referrerOf(visit("?fbclid=abc", INSTAGRAM_ANDROID)), "utm_source=instagram");
  assert.equal(
    referrerOf(visit("", CHROME_ANDROID, { referer: "https://l.instagram.com/" })),
    "utm_source=instagram",
  );
});

test("AC-1: ig and capitals become the listed instagram value", () => {
  assert.equal(referrerOf(visit("?utm_source=ig", CHROME_ANDROID)), "utm_source=instagram");
  assert.equal(referrerOf(visit("?utm_source=Instagram", CHROME_ANDROID)), "utm_source=instagram");
});

test("AC-2: the other channels work, and a tag beats the browser it opens in", () => {
  for (const source of ["website", "tiktok", "youtube", "facebook"]) {
    assert.equal(
      referrerOf(visit(`?utm_source=${source}`, INSTAGRAM_ANDROID)),
      `utm_source=${source}`,
    );
  }
});

test("the plain bio link counts as instagram when the browser gives no clue", () => {
  assert.equal(visit("", CHROME_ANDROID), `${LISTING}&referrer=utm_source%3Dinstagram`);
  assert.equal(
    visit("", CHROME_ANDROID, { referer: "android-app://com.instagram.android/" }),
    `${LISTING}&referrer=utm_source%3Dinstagram`,
  );
  assert.equal(
    referrerOf(visit("?utm_medium=bio", CHROME_ANDROID)),
    "utm_source=instagram&utm_medium=bio",
  );
});

test("other known places keep their own name on the plain link", () => {
  const from = (referer) => referrerOf(visit("", CHROME_ANDROID, { referer }));
  assert.equal(from("https://l.facebook.com/"), "utm_source=facebook");
  assert.equal(from("https://www.tiktok.com/"), "utm_source=tiktok");
  assert.equal(from("https://www.youtube.com/"), "utm_source=youtube");
  assert.equal(from("https://neuralsound.org/blog"), "utm_source=website");
  assert.equal(
    referrerOf(visit("", `${CHROME_ANDROID} [FB_IAB/FB4A;FBAV/480.0.0.0;]`)),
    "utm_source=facebook",
  );
  assert.equal(
    referrerOf(visit("", `${CHROME_ANDROID} trill_350103 BytedanceWebview/d8a21c6`)),
    "utm_source=tiktok",
  );
});

test("a visit from some other site is not called instagram", () => {
  for (const referer of [
    "https://notinstagram.com/",
    "https://www.google.com/",
    "https://evil.test/?u=https://instagram.com/",
  ]) {
    assert.equal(visit("", CHROME_ANDROID, { referer }), LISTING);
  }
});

test("odd values cannot break out of the link", () => {
  const nasty = "a;end#Intent;package=evil&gclid=1";
  const link = visit(`?utm_source=${encodeURIComponent(nasty)}`, CHROME_ANDROID);
  assert.equal(new URL(link).searchParams.get("id"), "com.neuralsound.musicseparation");
  assert.equal(new URL(link).hash, "");
  const tags = new URLSearchParams(referrerOf(link));
  assert.equal(tags.get("gclid"), null);
  assert.equal(tags.get("utm_source"), nasty.toLowerCase());
});

const APP_STORE =
  "https://apps.apple.com/us/app/neuralsound-vocal-remover-ai/id6756906827";
const WEB = "https://neuralsound.org/tools/music-separation";
const FROM_INSTAGRAM = { referer: "https://l.instagram.com/" };
const IPAD = "Mozilla/5.0 (iPad; CPU OS 12_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/16A366";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";

test("iPhone and iPad from Instagram: App Store link tagged with ct", () => {
  const tagged = `${APP_STORE}?ct=instagram&mt=8`;
  assert.equal(visit("", IPHONE), tagged);
  assert.equal(visit("", SAFARI_IPHONE, FROM_INSTAGRAM), tagged);
  assert.equal(visit("", IPAD, FROM_INSTAGRAM), tagged);
  assert.equal(visit("", `${IPAD} Instagram 358.0`), tagged);
});

test("any other device from Instagram: website link tagged with utm_source", () => {
  for (const userAgent of [DESKTOP, MAC, `${MAC} Instagram 358.0`, "SomeNewDevice/1.0", ""]) {
    assert.equal(visit("", userAgent, FROM_INSTAGRAM), `${WEB}?utm_source=instagram`);
  }
  assert.equal(
    visit("?utm_source=instagram&utm_medium=bio", DESKTOP),
    `${WEB}?utm_source=instagram&utm_medium=bio`,
  );
});

test("iPhone and desktop: no clue counts as instagram, another site stays untagged", () => {
  const google = { referer: "https://www.google.com/" };
  assert.equal(visit("", SAFARI_IPHONE), `${APP_STORE}?ct=instagram&mt=8`);
  assert.equal(visit("", DESKTOP), `${WEB}?utm_source=instagram`);
  assert.equal(visit("", SAFARI_IPHONE, google), APP_STORE);
  assert.equal(visit("", DESKTOP, google), WEB);
  assert.equal(visit("", MAC, google), WEB);
});
