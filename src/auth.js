// Password sign-in for when the app is on the internet (e.g. Railway).
// Set APP_PASSWORD to turn it on. Signing in sets a cookie that lasts 180 days, so tablets and
// phones (including the pit board added to an iPad home screen) only ask once.
// Changing APP_PASSWORD signs everyone out.
const crypto = require('crypto');

const PASSWORD = process.env.APP_PASSWORD || '';
const COOKIE = 'lt_auth';
const MAX_AGE = 180 * 24 * 3600;
const TOKEN = PASSWORD ? crypto.createHmac('sha256', PASSWORD).update('lap-timers-session-v1').digest('base64url') : '';
// Reachable without signing in: the login page itself, the health check, and the pit board's
// home-screen icon (iOS fetches the manifest without cookies).
const PUBLIC = new Set(['/login', '/logout', '/pitboard.webmanifest', '/pitboard.svg']);

function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function cookieToken(req) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
  return m ? m[1] : '';
}

function safeNext(n) {
  // Same-site paths only: "//host" and "/\host" would send the browser to another site.
  return typeof n === 'string' && /^\/(?![\/\\])/.test(n) && !/[\\\r\n]/.test(n) && !n.startsWith('/login') ? n : '/';
}

function setCookie(req, res, value, maxAge) {
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`);
}

function readForm(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => { d += c; if (d.length > 1e4) req.destroy(); });
    req.on('end', () => resolve(new URLSearchParams(d)));
  });
}

function page(res, code, { next = '/', error = '' } = {}) {
  res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in · Lap Timers</title>
<style>
:root { color-scheme: light; --bg:#f4f4f2; --surface:#fcfcfb; --border:#e2e1dc; --text:#0b0b0b; --muted:#6b6a65; --accent:#eb6834; --accent-ink:#fff; --bad:#c03030; }
@media (prefers-color-scheme: dark) { :root { color-scheme: dark; --bg:#121211; --surface:#1a1a19; --border:#2f2f2c; --text:#f0efec; --muted:#8d8c85; --accent:#f07a45; --accent-ink:#1a1a19; --bad:#f06d6d; } }
* { box-sizing: border-box; }
body { margin:0; min-height:100vh; display:grid; place-items:center; padding:16px; background:var(--bg); color:var(--text); font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
form { width:100%; max-width:340px; background:var(--surface); border:1px solid var(--border); border-radius:14px; padding:24px; }
h1 { font-size:20px; margin:0 0 4px; } h1::before { content:""; display:inline-block; width:10px; height:10px; border-radius:2px; background:var(--accent); margin-right:8px; }
p { margin:0 0 18px; color:var(--muted); font-size:14px; }
label { display:block; font-size:13px; font-weight:600; margin-bottom:6px; }
input { width:100%; height:44px; padding:0 12px; border-radius:8px; border:1px solid var(--border); background:var(--bg); color:var(--text); font:inherit; font-size:16px; }
button { width:100%; height:44px; margin-top:14px; border:0; border-radius:8px; background:var(--accent); color:var(--accent-ink); font:inherit; font-weight:600; cursor:pointer; }
.err { color:var(--bad); font-size:13px; margin-top:10px; }
</style></head>
<body><form method="post" action="/login">
<h1>Lap Timers</h1><p>Enter the team password.</p>
<input type="hidden" name="next" value="${esc(next)}">
<label for="pw">Password</label>
<input id="pw" name="password" type="password" autocomplete="current-password" autofocus required>
<button type="submit">Sign in</button>
${error ? `<div class="err" role="alert">${esc(error)}</div>` : ''}
</form></body></html>`);
}

// Returns true when it has answered the request (login page, redirect or 401).
async function handle(req, res, u) {
  if (!PASSWORD) return false;
  if (u.pathname === '/logout') {
    setCookie(req, res, '', 0);
    res.writeHead(302, { Location: '/login' });
    res.end();
    return true;
  }
  if (u.pathname === '/login') {
    if (req.method === 'POST') {
      const f = await readForm(req);
      const next = safeNext(f.get('next'));
      if (same(f.get('password') || '', PASSWORD)) {
        setCookie(req, res, TOKEN, MAX_AGE);
        res.writeHead(302, { Location: next });
        res.end();
      } else {
        await new Promise((r) => setTimeout(r, 1000)); // slow down guessing
        page(res, 401, { next, error: 'Wrong password.' });
      }
      return true;
    }
    if (same(cookieToken(req), TOKEN)) { res.writeHead(302, { Location: safeNext(u.searchParams.get('next')) }); res.end(); return true; }
    page(res, 200, { next: safeNext(u.searchParams.get('next')) });
    return true;
  }
  if (PUBLIC.has(u.pathname) || same(cookieToken(req), TOKEN)) return false;
  if (u.pathname.startsWith('/api/')) {
    res.writeHead(401, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: 'Signed out. Reload the page to sign in again.' }));
  } else {
    res.writeHead(302, { Location: '/login?next=' + encodeURIComponent(u.pathname + u.search) });
    res.end();
  }
  return true;
}

module.exports = { handle, enabled: !!PASSWORD };
