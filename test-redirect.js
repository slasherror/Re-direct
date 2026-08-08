/* Harness: runs the real <script> from index.html against real-world
   user-agent strings and reports where each device would actually land. */
const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync(__dirname + '/index.html', 'utf8');
const code = html.match(/<script>([\s\S]*?)<\/script>/)[1];

const CASES = [
  // [label, userAgent, platform, maxTouchPoints, uaData, search, expected]
  ['iPhone 15 — Safari iOS 17', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', 'iPhone', 5, null, '', 'ios'],
  ['iPhone — Chrome (CriOS)', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1', 'iPhone', 5, null, '', 'ios'],
  ['iPad Pro — iPadOS 17 (Mac-masked!)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15', 'MacIntel', 5, null, '', 'ios'],
  ['iPad — old iOS 12', 'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1', 'iPad', 5, null, '', 'ios'],
  ['iPod touch', 'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_7 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', 'iPod touch', 5, null, '', 'ios'],
  ['Instagram in-app browser (iOS)', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 330.0.0.40.92', 'iPhone', 5, null, '', 'ios'],

  ['Pixel 8 — Chrome Android', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36', 'Linux armv8l', 5, { platform: 'Android', mobile: true }, '', 'android'],
  ['Samsung Internet', 'Mozilla/5.0 (Linux; Android 13; SAMSUNG SM-S918B) AppleWebKit/537.36 SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36', 'Linux armv8l', 5, null, '', 'android'],
  ['Android tablet — Galaxy Tab', 'Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36', 'Linux armv8l', 5, null, '', 'android'],
  ['Facebook in-app browser (Android)', 'Mozilla/5.0 (Linux; Android 14; SM-S911U) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/468.0.0.51.82;]', 'Linux armv8l', 5, null, '', 'android'],
  ['Amazon Fire HD (no Play Store)', 'Mozilla/5.0 (Linux; Android 9; KFTRWI) AppleWebKit/537.36 Chrome/106.0.0.0 Safari/537.36 Silk/106.4.3 like Chrome/106', 'Linux armv7l', 5, null, '', 'web'],

  ['MacBook — Safari (real Mac)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15', 'MacIntel', 0, null, '', 'web'],
  ['MacBook — Chrome', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36', 'MacIntel', 0, { platform: 'macOS', mobile: false }, '', 'web'],
  ['Windows 11 — Chrome', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36', 'Win32', 0, { platform: 'Windows', mobile: false }, '', 'web'],
  ['Windows — Edge', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0', 'Win32', 0, null, '', 'web'],
  ['Windows touchscreen laptop', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36', 'Win32', 10, null, '', 'web'],
  ['Linux — Firefox', 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0', 'Linux x86_64', 0, null, '', 'web'],
  ['ChromeOS', 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36', 'Linux x86_64', 0, null, '', 'web'],
  ['Googlebot', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', '', 0, null, '', 'web'],

  ['Override ?platform=android on a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', 'MacIntel', 0, null, '?platform=android', 'android'],
  ['UTM passthrough (iPhone)', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', 'iPhone', 5, null, '?utm_source=tiktok&utm_campaign=launch', 'ios'],
  ['Override + UTM (strip platform)', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36', 'Win32', 0, null, '?platform=ios&utm_source=qr', 'ios'],
];

const EXPECT_HOST = { ios: 'apps.apple.com', android: 'play.google.com', web: 'neuralsound.org' };

function run(ua, platform, touch, uaData, search) {
  let landed = null;
  const el = () => ({ style: {}, set textContent(v) {}, set className(v) {} });
  const sandbox = {
    navigator: { userAgent: ua, vendor: '', platform, maxTouchPoints: touch, userAgentData: uaData || undefined },
    location: { search, hash: '', replace(u) { landed = u; }, set href(u) { landed = u; } },
    document: { getElementById: el },
    setTimeout: () => {},
    window: null,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return landed;
}

let pass = 0, fail = 0;
const rows = [];
for (const [label, ua, platform, touch, uaData, search, expected] of CASES) {
  const url = run(ua, platform, touch, uaData, search);
  const host = url ? new URL(url).hostname : '(none)';
  const ok = host === EXPECT_HOST[expected];
  ok ? pass++ : fail++;
  rows.push([ok ? 'PASS' : 'FAIL', label, expected.toUpperCase(), url || '(no redirect)']);
}

const w = rows.reduce((m, r) => Math.max(m, r[1].length), 0);
console.log('');
for (const [s, label, exp, url] of rows) {
  console.log(`${s === 'PASS' ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${label.padEnd(w)}  →  ${exp.padEnd(7)} ${url}`);
}
console.log(`\n${pass} passed, ${fail} failed, ${CASES.length} total\n`);
process.exit(fail ? 1 : 0);
