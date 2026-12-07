// Auto-generated cloaking Function. Do not edit by hand.
const BOT = /(gptbot|chatgpt|claudebot|anthropic|perplexitybot|amazonbot|bytespider|ccbot|google-extended|applebot-extended|duckassistbot|cohere-ai|meta-externalagent|bot|crawl|spider|scraper|preview|http-client|curl|wget|python-requests|python-urllib|node-fetch|okhttp)/i;

async function sign(keyStr, msg) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(keyStr),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(sig))
    .map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

function _clean(v) {
  return (v || '').replace(/[\x00-\x1f\x7f]/g, '').trim();
}

function _shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// A destination is refused unless it is https and points at neither a redirector
// node, the ref link, nor this site itself (the go_destination_allowed check).
// The one exception: the service says the tracker answered with no offer for
// this visitor (x-ref-fallback: 1) and sends them to this slot's own ref link,
// on purpose. Only that host, and only then.
function _allowed(dest, nodes, refUrl, siteHost, fallback) {
  let p;
  try { p = new URL(dest); } catch (_) { return false; }
  if (p.protocol !== 'https:') return false;
  const host = p.hostname.toLowerCase();
  let refHost = '';
  try { if (refUrl) refHost = new URL(refUrl).hostname.toLowerCase(); } catch (_) {}
  if (fallback && refHost && host === refHost) return true;
  const forbidden = [siteHost.toLowerCase()];
  for (const n of nodes) { try { forbidden.push(new URL(n).hostname.toLowerCase()); } catch (_) {} }
  try { if (refUrl) forbidden.push(new URL(refUrl).hostname.toLowerCase()); } catch (_) {}
  for (const bad of forbidden) {
    if (bad && (host === bad || host.endsWith('.' + bad))) return false;
  }
  return true;
}

// Ask one redirector node. Returns {location, cookie, maxAge, fallback} on a
// redirect, or {check} when the service answered a check: a link asked about,
// not a visit (200 + x-ref-check: 1, a JSON body, no click recorded).
// Throws {next:true} when the node was provably never reached (try the next),
// {next:false} on a definitive non-redirect answer OR a timeout (stop — the node
// may already have recorded the click, and re-asking would double-count it).
async function _askNode(url, headers, timeoutMs) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let resp;
  try {
    resp = await fetch(url, { method: 'GET', redirect: 'manual', headers, signal: ctl.signal });
  } catch (_) {
    throw { next: !ctl.signal.aborted };
  } finally {
    clearTimeout(timer);
  }
  const s = resp.status;
  // Cloudflare's own answers for a request the redirector never served
  // (the list its maintainers gave, 2026-12-03): no click can have been
  // counted, so the next node is asked.
  if (s === 520 || s === 521 || s === 522 || s === 523 || s === 524
      || s === 525 || s === 526 || s === 530) throw { next: true };
  if (s === 200 && (resp.headers.get('x-ref-check') || '') === '1') {
    return { check: await resp.text() };
  }
  const loc = resp.headers.get('location') || '';
  if (s < 300 || s > 399 || !loc) throw { next: false };
  return {
    location: loc,
    cookie: resp.headers.get('x-uniqueness-cookie') || '',
    maxAge: parseInt(resp.headers.get('x-cookie-max-age') || '0', 10) || 0,
    fallback: (resp.headers.get('x-ref-fallback') || '') === '1',
  };
}

// A real person clicked — a plain page beats a browser error (go_unavailable).
function _unavailable() {
  return new Response(
    '<!doctype html><meta charset="utf-8"><title>Please try again</title>'
    + '<p style="font:16px/1.5 system-ui;margin:3rem auto;max-width:30rem;text-align:center">'
    + 'This link is temporarily unavailable. Please try again in a minute.</p>',
    { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
                              'referrer-policy': 'no-referrer' } }
  );
}

export const onRequest = async ({ request, env }) => {
  const url = new URL(request.url);
  const nf = async () => {
    try {
      const r = await env.ASSETS.fetch(new URL('/404.html', request.url).toString());
      return new Response(r.body, { status: 404, headers: r.headers });
    } catch (_) {
      return new Response('Not Found', { status: 404 });
    }
  };
  const ua = (request.headers.get('user-agent') || '').toLowerCase();
  if (BOT.test(ua)) return nf();
  const sfd = request.headers.get('sec-fetch-dest');
  if (sfd && sfd !== 'document') return nf();
  const sfs = request.headers.get('sec-fetch-site');
  if (sfs && sfs !== 'same-origin' && sfs !== 'same-site') return nf();
  const cookieName = env.COOKIE_NAME;
  if (!cookieName || !env.HMAC_KEY) return nf();
  const m = (request.headers.get('cookie') || '')
    .match(new RegExp('(?:^|;\\s*)' + cookieName + '=([^;]+)'));
  if (!m) return nf();
  const [tsStr, sigHex] = m[1].split('.');
  const ts = parseInt(tsStr, 10);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || !sigHex || (now - ts) > 30 || (now - ts) < -5) {
    return nf();
  }
  const expected = await sign(env.HMAC_KEY, tsStr);
  if (sigHex !== expected) return nf();
  const refUrl = env.REF_URL || '';
  const slot = 'play';
      let nodes;
      try { nodes = JSON.parse(env.GO_URLS || '[]'); } catch (_) { nodes = []; }
      if (!Array.isArray(nodes) || !nodes.length || !refUrl) return _unavailable();

      // Labels on the /play link itself (utm_* / sub_id_*) ride along; the
      // referral link's own query still wins on the redirector side.
      const qs = new URLSearchParams();
      for (const [k, v] of url.searchParams) {
        if (/^(utm_[a-z_]+|sub_id_\d+)$/.test(k)) qs.set(k, v);
      }
      const suffix = qs.toString() ? ('?' + qs.toString()) : '';

      const goCookie = env.GO_COOKIE || '';
      const cookieHdr = request.headers.get('cookie') || '';
      const gc = goCookie
        ? cookieHdr.match(new RegExp('(?:^|;\\s*)' + goCookie + '=([^;]+)'))
        : null;

      const siteHost = url.hostname.replace(/^www\./, '');
      const headers = {};
      const put = (n, val) => { const c = _clean(val); if (c) headers[n] = c; };
      put('X-Request-Token', env.GO_TOKEN);
      // This site relays a check: the service answers it as JSON, not a visit.
      put('X-Ref-Check', '1');
      put('X-Request-Ref', refUrl);
      put('X-Request-Site', siteHost);
      put('X-Request-Slot', slot);
      put('X-Visitor-IP', request.headers.get('CF-Connecting-IP'));
      put('X-Visitor-UA', request.headers.get('user-agent'));
      put('X-Visitor-Lang', (request.headers.get('accept-language') || '').slice(0, 5));
      put('X-Visitor-Country', request.headers.get('CF-IPCountry'));
      put('X-Visitor-Cookie', gc ? gc[1] : '');
      put('X-Visitor-Referer', request.headers.get('referer'));

      let answer = null;
      for (const node of _shuffle(nodes.slice())) {
        try {
          answer = await _askNode(node + suffix, headers, 9000);
          break;
        } catch (e) {
          if (e && e.next) continue;   // provably-unreachable node → try next
          return _unavailable();       // definitive non-redirect / timeout → stop
        }
      }
      if (answer && answer.check !== undefined) {
        return new Response(answer.check, { status: 200, headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
        } });
      }
      if (!answer || !_allowed(answer.location, nodes, refUrl, siteHost, answer.fallback)) {
        return _unavailable();
      }

      const respHeaders = {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store, private',
        'referrer-policy': 'no-referrer',
      };
      if (goCookie && answer.cookie) {
        const secs = answer.maxAge > 0 ? answer.maxAge : 86400;
        respHeaders['set-cookie'] = goCookie + '=' + answer.cookie
          + '; Path=/; Max-Age=' + secs + '; Secure; HttpOnly; SameSite=Lax';
      }
      // Handed over with no referrer (the campaign's blank_referrer step): the
      // script goes first, a plain no-referrer link serves a browser without JS.
      const target = answer.location;
      const jsUrl = JSON.stringify(target).replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/'/g, '\\u0027');
      const htmlUrl = target.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const html = '<!doctype html>\n<meta charset="utf-8">\n'
        + '<meta name="referrer" content="no-referrer">\n<title>&hellip;</title>\n'
        + '<script>location.replace(' + jsUrl + ');</script>\n'
        + '<noscript><a rel="noreferrer" href="' + htmlUrl + '">Continue</a></noscript>';
      return new Response(html, { status: 200, headers: respHeaders });
};
