import { makeHandler, json, err, html, esc, now, readJson, v, currentUser, rateLimit, slugify, HttpError, clientIp, verifyTurnstile, emailEnabled, sendEmail } from './core.js';

const PLANS = {
  free: { name: 'Free', price: 0, limits: { spaces: 1, testimonials: 15, branding: true }, features: ['1 wall', '15 testimonials', 'Collection link and embed', 'Video testimonials and Google review import', 'Grid or carousel layout', 'Praisewall badge on your wall'] },
  pro: { name: 'Pro', price: 249, popular: true, limits: { spaces: 5, testimonials: 1000, branding: false }, features: ['5 walls', '1,000 testimonials', 'Remove the Praisewall badge', 'Auto-approve option', 'Priority support'] },
  business: { name: 'Business', price: 699, limits: { spaces: 25, testimonials: 10000, branding: false }, features: ['25 walls for clients', '10,000 testimonials', 'Everything in Pro', 'Best for agencies'] },
};
const lim = (plan) => PLANS[plan]?.limits || PLANS.free.limits;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const RESERVED = ['app', 'api', 'admin', 'www', 'embed', 'wall', 'collect'];

async function auth(env, req) {
  const u = await currentUser(env, req);
  if (!u) throw new HttpError(401, 'Please log in');
  return u;
}
async function ownSpace(env, u, id) {
  const s = await env.DB.prepare('SELECT * FROM spaces WHERE id = ? AND user_id = ?').bind(id, u.id).first();
  if (!s) throw new HttpError(404, 'Wall not found');
  return s;
}
async function ownTestimonial(env, u, id) {
  const t = await env.DB.prepare('SELECT t.* FROM testimonials t JOIN spaces s ON s.id = t.space_id WHERE t.id = ? AND s.user_id = ?').bind(id, u.id).first();
  if (!t) throw new HttpError(404, 'Testimonial not found');
  return t;
}
async function countForUser(env, uid) {
  return (await env.DB.prepare('SELECT COUNT(*) c FROM testimonials t JOIN spaces s ON s.id = t.space_id WHERE s.user_id = ?').bind(uid).first()).c;
}
async function ownerPlan(env, uid) {
  const u = await env.DB.prepare('SELECT plan, plan_expires FROM users WHERE id = ?').bind(uid).first();
  return u && u.plan !== 'free' && u.plan_expires > now() ? u.plan : 'free';
}
// Video testimonials are links to a video hosted elsewhere; we only store the link and embed it.
function videoEmbed(raw) {
  let u; try { u = new URL(String(raw).trim()); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const h = u.hostname.replace(/^www\.|^m\./, '');
  let id;
  if (h === 'youtu.be') id = u.pathname.slice(1);
  else if (h === 'youtube.com') id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/) || [])[1];
  if (id) return /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  if (h === 'loom.com' && (id = (u.pathname.match(/^\/(?:share|embed)\/([a-f0-9]{20,40})/) || [])[1])) return `https://www.loom.com/embed/${id}`;
  if (h === 'vimeo.com' && (id = (u.pathname.match(/^\/(\d{5,12})/) || [])[1])) return `https://player.vimeo.com/video/${id}`;
  if (h === 'drive.google.com' && (id = (u.pathname.match(/^\/file\/d\/([\w-]{10,80})/) || [])[1])) return `https://drive.google.com/file/d/${id}/preview`;
  return null;
}
function testimonialInput(b, partial = false) {
  const o = {};
  if (b.video_url !== undefined) {
    const raw = String(b.video_url || '').trim();
    if (raw && !videoEmbed(raw)) throw new HttpError(400, 'Use a YouTube, Loom, Vimeo or Google Drive video link');
    o.video_url = raw ? raw.slice(0, 300) : null;
  }
  if (!partial || b.name !== undefined) o.name = v.str(b.name, 'Name', 1, 80);
  if (b.title !== undefined) o.title = v.optStr(b.title, 100) || null;
  if (!partial || b.rating !== undefined) o.rating = v.int(b.rating ?? 5, 'Rating', 1, 5);
  if (!partial || b.body !== undefined) o.body = o.video_url ? v.optStr(b.body, 1500) || '' : v.str(b.body, 'Testimonial', 10, 1500);
  if (b.status !== undefined) { if (!['pending', 'approved', 'hidden'].includes(b.status)) throw new HttpError(400, 'Unknown status'); o.status = b.status; }
  return o;
}
const stars = (n, c = '#f5a524') => `<span aria-label="${n} out of 5 stars" style="color:${c};letter-spacing:1px">${'★'.repeat(n)}<span style="color:#d6d3d1">${'★'.repeat(5 - n)}</span></span>`;
const initials = (n) => esc(String(n).split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase());

function collectHtml(s, tsKey) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Share your experience with ${esc(s.name)}</title>
<meta name="robots" content="noindex"><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/app.css">
${tsKey ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : ''}
<style>:root{--brand:${s.brand_color};--brand-hover:${s.brand_color};--ring:${s.brand_color}40}.st{display:flex;flex-direction:row-reverse;justify-content:flex-end;gap:4px}.st input{position:absolute;opacity:0}.st label{font-size:32px;color:#d6d3d1;cursor:pointer;margin:0}
.st input:checked~label,.st label:hover,.st label:hover~label{color:#f5a524}.st input:focus-visible+label{outline:3px solid var(--ring);border-radius:6px}</style></head>
<body><main style="max-width:560px;margin:0 auto;padding:48px 18px"><div class="card" style="padding:32px">
<div style="width:52px;height:52px;border-radius:14px;background:${s.brand_color};color:#fff;display:grid;place-items:center;font:700 22px var(--font-display)">${initials(s.name)}</div>
<h1 style="font-size:28px;margin-top:18px">${esc(s.headline || `How was your experience with ${s.name}?`)}</h1>
<p class="muted">${esc(s.question || 'Your words help others decide. It takes about a minute.')}</p>
<div id="done" hidden><h2>Thank you! 🎉</h2><p class="muted">Your testimonial was sent to ${esc(s.name)}.</p></div>
<form id="f"><div id="msg"></div>
<fieldset style="border:0;padding:0;margin:0 0 14px"><legend style="font-weight:600;font-size:13px;margin-bottom:6px">Your rating</legend><div class="st">
${[5, 4, 3, 2, 1].map((n) => `<input type="radio" id="r${n}" name="rating" value="${n}" ${n === 5 ? 'checked' : ''}><label for="r${n}" title="${n} stars">★</label>`).join('')}</div></fieldset>
<div class="field"><label for="b">Your testimonial</label><textarea id="b" name="body" maxlength="1500" placeholder="What did you like? What changed for you?"></textarea></div>
<div class="field"><label for="vu">Video link (optional)</label><input id="vu" name="video_url" type="url" inputmode="url" maxlength="300" placeholder="https://www.loom.com/share/... or a YouTube link"><div class="small muted" style="margin-top:4px">Record a short video on your phone, upload it to YouTube (unlisted is fine), Loom, Vimeo or Google Drive, and paste the link. With a video, the written part is optional.</div></div>
<div class="grid g2"><div class="field"><label for="n">Your name</label><input id="n" name="name" required maxlength="80" autocomplete="name"></div>
<div class="field"><label for="t">Role or company (optional)</label><input id="t" name="title" maxlength="100" placeholder="Founder, Acme"></div></div>
<div class="field"><label for="e">Email (optional, never shown)</label><input id="e" name="email" type="email" autocomplete="email"></div>
<input type="text" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
${tsKey ? `<div class="cf-turnstile" data-sitekey="${esc(tsKey)}" style="margin-bottom:14px"></div>` : ''}
<label class="row small" style="font-weight:500;gap:8px"><input type="checkbox" name="consent" required style="width:auto"> I agree that ${esc(s.name)} may show this testimonial publicly.</label>
<button class="btn btn-primary" style="width:100%;margin-top:14px;height:46px">Send testimonial</button></form></div>
<p class="small muted" style="text-align:center;margin-top:18px">Collected with <a href="/">Praisewall</a></p></main>
<script>document.getElementById('f').onsubmit=async e=>{e.preventDefault();const b=Object.fromEntries(new FormData(e.target));b.turnstile=b['cf-turnstile-response'];const btn=e.target.querySelector('button');btn.disabled=true;btn.textContent='Sending…';
try{const r=await fetch('/api/public/collect/${esc(s.slug)}',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});const d=await r.json();if(!r.ok)throw new Error(d.error);e.target.hidden=true;document.getElementById('done').hidden=false}
catch(x){document.getElementById('msg').innerHTML='<div class="alert" role="alert"></div>';document.querySelector('#msg .alert').textContent=x.message||'Could not send. Try again.';btn.disabled=false;btn.textContent='Send testimonial';window.turnstile&&turnstile.reset()}}</script></body></html>`;
}

const videoBox = (t) => { const src = t.video_url && videoEmbed(t.video_url); return src ? `<div class="v"><iframe src="${esc(src)}" title="Video testimonial from ${esc(t.name)}" loading="lazy" allow="fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>` : ''; };
function wallHtml(s, items, branding, embed, layout) {
  const avg = items.length ? (items.reduce((a, t) => a + t.rating, 0) / items.length).toFixed(1) : null;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>What customers say about ${esc(s.name)}</title>
<link rel="icon" href="/favicon.svg"><style>
body{margin:0;font:15px/1.6 Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1c1917;background:${embed ? 'transparent' : '#faf7f2'}}
.w{max-width:1100px;margin:0 auto;padding:${embed ? '8px' : '48px 18px'}}h1{font:700 clamp(26px,4vw,40px)/1.15 Fraunces,Georgia,serif;letter-spacing:-.02em;margin:0 0 8px;text-align:center}
.sub{text-align:center;color:#78716c;margin-bottom:32px}.grid{columns:3 300px;column-gap:16px}.car{display:flex;gap:16px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:10px}.car .t{flex:0 0 min(320px,85%);scroll-snap-align:start;margin:0}
.t{break-inside:avoid;background:#fff;border:1px solid #ece7df;border-radius:16px;padding:20px;margin:0 0 16px;box-shadow:0 1px 2px rgba(0,0,0,.03),0 8px 24px -12px rgba(0,0,0,.08)}
.t p{margin:10px 0 14px;white-space:pre-line}.who{display:flex;gap:10px;align-items:center}.av{width:38px;height:38px;border-radius:50%;background:${s.brand_color};color:#fff;display:grid;place-items:center;font-weight:700;font-size:14px;flex:none}
.v{position:relative;padding-top:56.25%;border-radius:12px;overflow:hidden;margin:10px 0 4px;background:#000}.v iframe{position:absolute;inset:0;width:100%;height:100%;border:0}.n{font-weight:600}.r{font-size:13px;color:#78716c}.b{text-align:center;margin-top:20px;font-size:12px}.b a{color:#78716c;text-decoration:none}.e{text-align:center;color:#78716c;padding:40px}</style></head>
<body><div class="w">${embed ? '' : `<h1>Loved by ${esc(s.name)} customers</h1><div class="sub">${avg ? `${stars(Math.round(avg))} <strong>${avg}</strong> from ${items.length} review${items.length > 1 ? 's' : ''}` : ''}</div>`}
${items.length ? `<div class="${layout === 'carousel' ? 'car' : 'grid'}">${items.map((t) => `<figure class="t" style="margin:0 0 16px">${stars(t.rating)}${videoBox(t)}${t.body ? `<p>${esc(t.body)}</p>` : '<div style="height:12px"></div>'}<figcaption class="who"><span class="av" aria-hidden="true">${initials(t.name)}</span><span><span class="n">${esc(t.name)}</span>${t.title ? `<br><span class="r">${esc(t.title)}</span>` : ''}</span></figcaption></figure>`).join('')}</div>` : '<div class="e">No testimonials to show yet.</div>'}
${branding ? '<div class="b"><a href="/" target="_blank" rel="noopener">Made with ♥ Praisewall</a></div>' : ''}</div>
${embed ? `<script>const s=()=>parent.postMessage({praisewall:'${esc(s.slug)}',h:document.documentElement.scrollHeight},'*');addEventListener('load',s);new ResizeObserver(s).observe(document.body)</script>` : ''}</body></html>`;
}

async function wallData(env, slug) {
  const s = await env.DB.prepare('SELECT * FROM spaces WHERE slug = ?').bind(slug).first();
  if (!s) return null;
  const items = (await env.DB.prepare(`SELECT id, name, title, rating, body, video_url, created_at FROM testimonials WHERE space_id = ? AND status = 'approved' ORDER BY created_at DESC LIMIT 200`).bind(s.id).all()).results;
  const plan = await ownerPlan(env, s.user_id);
  return { s, items, branding: lim(plan).branding };
}

async function route(req, env, url, ctx) {
  const p = url.pathname, M = req.method;
  let m;
  if ((m = p.match(/^\/c\/([a-z0-9-]+)$/)) && M === 'GET') {
    const s = await env.DB.prepare('SELECT * FROM spaces WHERE slug = ?').bind(m[1]).first();
    if (!s) return html('<h1 style="font-family:system-ui;text-align:center;margin-top:20vh">This link is not active</h1>', 404);
    return html(collectHtml(s, env.TURNSTILE_SITE_KEY));
  }
  if ((m = p.match(/^\/w\/([a-z0-9-]+)$/)) && M === 'GET') {
    const d = await wallData(env, m[1]);
    if (!d) return html('<p style="font-family:system-ui;text-align:center">Wall not found</p>', 404);
    return html(wallHtml(d.s, d.items, d.branding, url.searchParams.has('embed'), url.searchParams.get('layout')), 200, { 'cache-control': 'no-cache' });
  }
  if ((m = p.match(/^\/api\/public\/wall\/([a-z0-9-]+)$/)) && M === 'GET') {
    const d = await wallData(env, m[1]);
    if (!d) return err(404, 'Not found');
    return json({ name: d.s.name, brand_color: d.s.brand_color, branding: d.branding, testimonials: d.items.map(({ name, title, rating, body, video_url, created_at }) => ({ name, title, rating, body, video: (video_url && videoEmbed(video_url)) || null, created_at })) }, 200, { 'access-control-allow-origin': '*', 'cache-control': 'no-cache' });
  }
  if ((m = p.match(/^\/api\/public\/collect\/([a-z0-9-]+)$/)) && M === 'POST') {
    const ip = clientIp(req);
    if (!(await rateLimit(env, `collect:${ip}`, 8, 3600))) return err(429, 'Too many submissions from your network. Try again later.');
    const s = await env.DB.prepare('SELECT * FROM spaces WHERE slug = ?').bind(m[1]).first();
    if (!s) return err(404, 'This link is not active');
    const b = await readJson(req);
    if (b.website) return json({ ok: true }); // honeypot: pretend success
    if (!(await verifyTurnstile(env, b.turnstile, ip))) return err(400, 'Please complete the bot check');
    if (!b.consent) return err(400, 'Please tick the box to allow your testimonial to be shown');
    const d = testimonialInput(b);
    const email = b.email ? v.email(b.email) : null;
    const plan = await ownerPlan(env, s.user_id);
    if ((await countForUser(env, s.user_id)) >= lim(plan).testimonials) return err(403, `${s.name} isn't collecting new testimonials right now.`);
    await env.DB.prepare('INSERT INTO testimonials (space_id, name, title, email, rating, body, video_url, status, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(s.id, d.name, d.title ?? null, email, d.rating, d.body, d.video_url ?? null, s.auto_approve && plan !== 'free' ? 'approved' : 'pending', d.video_url ? 'video' : 'form', now()).run();
    if (emailEnabled(env) && ctx) {
      const owner = await env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(s.user_id).first();
      if (owner) ctx.waitUntil(sendEmail(env, { fromName: 'Praisewall', to: owner.email, subject: `New ${d.rating}-star testimonial for ${s.name}`, replyTo: email || undefined,
        text: `${d.name}${d.title ? ` (${d.title})` : ''} left a ${d.rating}-star testimonial for ${s.name}:\n\n${d.body || '(video only)'}${d.video_url ? `\n\nVideo: ${d.video_url}` : ''}\n\nApprove it to show it on your wall: ${url.origin}/app#/app/wall/${s.id}` }));
    }
    return json({ ok: true }, 201);
  }
  if (!p.startsWith('/api/')) return null;

  if (p === '/api/overview' && M === 'GET') {
    const u = await auth(env, req);
    const spaces = (await env.DB.prepare(`SELECT s.id, s.name, s.slug, (SELECT COUNT(*) FROM testimonials WHERE space_id = s.id) total,
      (SELECT COUNT(*) FROM testimonials WHERE space_id = s.id AND status = 'pending') pending, (SELECT COUNT(*) FROM testimonials WHERE space_id = s.id AND status = 'approved') approved,
      (SELECT AVG(rating) FROM testimonials WHERE space_id = s.id AND status = 'approved') avg FROM spaces s WHERE s.user_id = ? ORDER BY s.id`).bind(u.id).all()).results;
    const recent = (await env.DB.prepare(`SELECT t.id, t.name, t.rating, t.body, t.status, t.created_at, s.name space, s.id space_id FROM testimonials t JOIN spaces s ON s.id = t.space_id WHERE s.user_id = ? ORDER BY t.created_at DESC LIMIT 6`).bind(u.id).all()).results;
    return json({ spaces, recent });
  }
  if (p === '/api/spaces' && M === 'GET') {
    const u = await auth(env, req);
    return json({ spaces: (await env.DB.prepare('SELECT * FROM spaces WHERE user_id = ? ORDER BY id').bind(u.id).all()).results, limits: lim(u.plan) });
  }
  if (p === '/api/spaces' && M === 'POST') {
    const u = await auth(env, req);
    const c = await env.DB.prepare('SELECT COUNT(*) c FROM spaces WHERE user_id = ?').bind(u.id).first();
    if (c.c >= lim(u.plan).spaces) return err(402, `Your plan allows ${lim(u.plan).spaces} wall${lim(u.plan).spaces > 1 ? 's' : ''}. Upgrade to add more.`);
    const b = await readJson(req);
    const name = v.str(b.name, 'Brand name', 1, 80);
    let slug = slugify(b.slug || name);
    if (slug.length < 3) return err(400, 'Link name must be at least 3 letters or numbers');
    if (RESERVED.includes(slug)) return err(400, 'That link name is reserved');
    const color = COLOR.test(b.brand_color || '') ? b.brand_color : '#e2553b';
    try {
      const row = await env.DB.prepare('INSERT INTO spaces (user_id, slug, name, headline, question, brand_color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *')
        .bind(u.id, slug, name, v.optStr(b.headline, 120) || null, v.optStr(b.question, 300) || null, color, now()).first();
      return json({ space: row }, 201);
    } catch (e) { if (String(e.message).includes('UNIQUE')) return err(409, 'That link name is taken. Try another.'); throw e; }
  }
  if ((m = p.match(/^\/api\/spaces\/(\d+)$/))) {
    const u = await auth(env, req);
    const s = await ownSpace(env, u, Number(m[1]));
    if (M === 'GET') return json({ space: s });
    if (M === 'PATCH') {
      const b = await readJson(req);
      const color = b.brand_color === undefined ? s.brand_color : COLOR.test(b.brand_color) ? b.brand_color : null;
      if (!color) return err(400, 'Brand colour must look like #e2553b');
      const auto = b.auto_approve === undefined ? s.auto_approve : b.auto_approve ? 1 : 0;
      if (auto && u.plan === 'free') return err(402, 'Auto-approve is on the Pro plan');
      await env.DB.prepare('UPDATE spaces SET name = ?, headline = ?, question = ?, brand_color = ?, auto_approve = ? WHERE id = ?')
        .bind(b.name === undefined ? s.name : v.str(b.name, 'Brand name', 1, 80), b.headline === undefined ? s.headline : v.optStr(b.headline, 120) || null,
          b.question === undefined ? s.question : v.optStr(b.question, 300) || null, color, auto, s.id).run();
      return json({ space: await ownSpace(env, u, s.id) });
    }
    if (M === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM testimonials WHERE space_id = ?').bind(s.id), env.DB.prepare('DELETE FROM spaces WHERE id = ?').bind(s.id)]);
      return json({ ok: true });
    }
  }
  if ((m = p.match(/^\/api\/spaces\/(\d+)\/testimonials$/))) {
    const u = await auth(env, req);
    const s = await ownSpace(env, u, Number(m[1]));
    if (M === 'GET') {
      const status = url.searchParams.get('status');
      const q = status && ['pending', 'approved', 'hidden'].includes(status)
        ? env.DB.prepare('SELECT * FROM testimonials WHERE space_id = ? AND status = ? ORDER BY created_at DESC LIMIT 500').bind(s.id, status)
        : env.DB.prepare('SELECT * FROM testimonials WHERE space_id = ? ORDER BY created_at DESC LIMIT 500').bind(s.id);
      return json({ testimonials: (await q.all()).results });
    }
    if (M === 'POST') {
      if ((await countForUser(env, u.id)) >= lim(u.plan).testimonials) return err(402, `Your plan holds ${lim(u.plan).testimonials} testimonials. Upgrade to add more.`);
      const d = testimonialInput(await readJson(req));
      const row = await env.DB.prepare('INSERT INTO testimonials (space_id, name, title, rating, body, video_url, status, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *')
        .bind(s.id, d.name, d.title ?? null, d.rating, d.body, d.video_url ?? null, d.status || 'approved', 'manual', now()).first();
      return json({ testimonial: row }, 201);
    }
  }
  // Import reviews the owner already has (for example a Google review export or a CSV). Rows are parsed in the browser.
  if ((m = p.match(/^\/api\/spaces\/(\d+)\/import$/)) && M === 'POST') {
    const u = await auth(env, req);
    const s = await ownSpace(env, u, Number(m[1]));
    const b = await readJson(req, 400000);
    const rows = Array.isArray(b.rows) ? b.rows.slice(0, 500) : [];
    if (!rows.length) return err(400, 'No reviews found to import');
    const source = ['google', 'import'].includes(b.source) ? b.source : 'import';
    const room = lim(u.plan).testimonials - (await countForUser(env, u.id));
    if (room <= 0) return err(402, `Your plan holds ${lim(u.plan).testimonials} testimonials. Upgrade to add more.`);
    const stmts = [], skipped = [];
    for (const [i, r] of rows.entries()) {
      if (stmts.length >= room) { skipped.push({ row: i + 1, reason: 'plan limit' }); continue; }
      const name = String(r.name ?? '').trim().slice(0, 80), body = String(r.body ?? '').trim().slice(0, 1500);
      const rating = Math.round(Number(r.rating) || 5);
      if (!name || body.length < 2 || rating < 1 || rating > 5) { skipped.push({ row: i + 1, reason: 'needs a name, review text and a 1-5 rating' }); continue; }
      const t = Date.parse(r.date || ''), at = Number.isFinite(t) && t < Date.now() ? Math.floor(t / 1000) : now();
      stmts.push(env.DB.prepare('INSERT INTO testimonials (space_id, name, title, rating, body, status, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(s.id, name, String(r.title ?? '').trim().slice(0, 100) || null, rating, body, b.approve ? 'approved' : 'pending', source, at));
    }
    for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
    return json({ imported: stmts.length, skipped }, 201);
  }
  if ((m = p.match(/^\/api\/testimonials\/(\d+)$/))) {
    const u = await auth(env, req);
    const t = await ownTestimonial(env, u, Number(m[1]));
    if (M === 'PATCH') {
      const d = testimonialInput(await readJson(req), true);
      const keys = Object.keys(d);
      if (!keys.length) return err(400, 'Nothing to change');
      await env.DB.prepare(`UPDATE testimonials SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...keys.map((k) => d[k]), t.id).run();
      return json({ testimonial: await ownTestimonial(env, u, t.id) });
    }
    if (M === 'DELETE') { await env.DB.prepare('DELETE FROM testimonials WHERE id = ?').bind(t.id).run(); return json({ ok: true }); }
  }
  return null;
}

export default makeHandler({
  name: 'Praisewall',
  PLANS,
  route,
  async scheduled(event, env) {
    await env.DB.batch([env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(now() - 86400), env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now())]);
  },
  async usage(env, u) {
    const c = await env.DB.prepare('SELECT COUNT(*) c FROM spaces WHERE user_id = ?').bind(u.id).first();
    return [{ label: 'Walls', used: c.c, limit: lim(u.plan).spaces }, { label: 'Testimonials', used: await countForUser(env, u.id), limit: lim(u.plan).testimonials }];
  },
  async adminStats(env) {
    const c = await env.DB.prepare(`SELECT (SELECT COUNT(*) FROM spaces) s, (SELECT COUNT(*) FROM testimonials) t, (SELECT COUNT(*) FROM testimonials WHERE created_at > ?) t7`).bind(now() - 7 * 86400).first();
    return [{ label: 'Walls', value: c.s }, { label: 'Testimonials', value: c.t }, { label: 'Collected this week', value: c.t7 }];
  },
  async deleteUserData(env, uid) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM testimonials WHERE space_id IN (SELECT id FROM spaces WHERE user_id = ?)').bind(uid),
      env.DB.prepare('DELETE FROM spaces WHERE user_id = ?').bind(uid),
    ]);
  },
});
