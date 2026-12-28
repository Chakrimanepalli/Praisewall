window.PRODUCT = {
  name: 'Praisewall',
  logo: '<svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#e2553b"/><path d="M9 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7l-5 4v-4H9a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z" fill="#fff"/></svg>',
  authArt: { title: 'Turn happy customers into your best sales page.', points: ['Send one link, collect testimonials in a minute', 'Approve the best ones from your inbox', 'Show them on any website with one line of code'] },
  nav: [
    { id: 'overview', label: 'Overview', icon: 'home' },
    { id: 'walls', label: 'Walls', icon: 'star' },
  ],
  views: {},
};
(() => {
  const V = window.PRODUCT.views;
  const st = (n) => `<span style="color:#f5a524" aria-label="${n} stars">${'★'.repeat(n)}<span style="color:var(--line-strong)">${'★'.repeat(5 - n)}</span></span>`;
  const sBadge = (s) => s === 'approved' ? '<span class="badge ok">Shown</span>' : s === 'pending' ? '<span class="badge warn">Waiting</span>' : '<span class="badge">Hidden</span>';

  V.overview = async (el, A) => {
    el.innerHTML = `<div class="topbar"><h1>Overview</h1></div>${A.skeleton(4)}`;
    const d = await A.api('/api/overview');
    const total = d.spaces.reduce((a, s) => a + s.total, 0), pend = d.spaces.reduce((a, s) => a + s.pending, 0), appr = d.spaces.reduce((a, s) => a + s.approved, 0);
    const steps = [
      { label: 'Create your wall', done: d.spaces.length > 0, href: '#/app/walls' },
      { label: 'Get your first testimonial', done: total > 0, href: d.spaces[0] ? `#/app/wall/${d.spaces[0].id}` : '#/app/walls' },
      { label: 'Approve one to show it', done: appr > 0, href: d.spaces[0] ? `#/app/wall/${d.spaces[0].id}` : '#/app/walls' },
    ];
    const n = steps.filter((s) => s.done).length;
    el.innerHTML = `<div class="topbar"><h1>Hi ${A.esc(A.me.name.split(' ')[0])}</h1><div class="spacer"></div><a class="btn btn-primary" href="#/app/walls">${d.spaces.length ? 'Your walls' : '+ Create a wall'}</a></div>
      ${n < 3 ? `<div class="card" style="margin-bottom:18px"><div class="row"><h3 style="margin:0">Get set up</h3><span class="muted small">${n} of 3 done</span></div><div class="progress" style="margin:12px 0"><i style="width:${(n / 3) * 100}%"></i></div>
        ${steps.map((s) => `<a class="check ${s.done ? 'done' : ''}" href="${s.href}" style="color:inherit;text-decoration:none"><span class="box">${s.done ? '✓' : ''}</span><span>${s.label}</span></a>`).join('')}</div>` : ''}
      ${pend ? `<div class="alert info"><strong>${pend} testimonial${pend > 1 ? 's are' : ' is'} waiting for your review.</strong></div>` : ''}
      <div class="grid g4" style="margin-bottom:18px"><div class="card stat"><div class="k">Walls</div><div class="v">${d.spaces.length}</div></div><div class="card stat"><div class="k">Collected</div><div class="v">${total}</div></div>
        <div class="card stat"><div class="k">Shown</div><div class="v" style="color:var(--ok)">${appr}</div></div><div class="card stat"><div class="k">Waiting</div><div class="v">${pend}</div></div></div>
      <div class="card"><h3>Latest testimonials</h3>${d.recent.length ? d.recent.map((t) => `<a href="#/app/wall/${t.space_id}" style="display:block;color:inherit;text-decoration:none;padding:12px 0;border-bottom:1px solid var(--line)"><div class="row">${st(t.rating)}<strong>${A.esc(t.name)}</strong><span class="small muted">${A.esc(t.space)} · ${A.ago(t.created_at)}</span><span class="spacer"></span>${sBadge(t.status)}</div><div class="muted" style="margin-top:4px">${A.esc(t.body.slice(0, 160))}${t.body.length > 160 ? '…' : ''}</div></a>`).join('') : '<p class="muted">Nothing yet. Share your collection link to get the first one.</p>'}</div>`;
  };

  function wallForm(A, s = {}) {
    return `<div class="field"><label for="wn">Brand or product name</label><input id="wn" name="name" required maxlength="80" value="${A.esc(s.name || '')}" placeholder="Acme Coaching"></div>
      ${s.id ? '' : '<div class="field"><label for="ws">Link name</label><input id="ws" name="slug" pattern="[a-z0-9-]{3,40}" placeholder="acme"><div class="hint">Used in your links. Lowercase letters, numbers and dashes.</div></div>'}
      <div class="field"><label for="wh">Question at the top of the form</label><input id="wh" name="headline" maxlength="120" value="${A.esc(s.headline || '')}" placeholder="How was your experience with us?"></div>
      <div class="field"><label for="wq">Prompt under it</label><input id="wq" name="question" maxlength="300" value="${A.esc(s.question || '')}" placeholder="What did you like? What changed for you?"></div>
      <div class="field"><label for="wc">Brand colour</label><input id="wc" name="brand_color" type="color" value="${s.brand_color || '#e2553b'}" style="height:44px;padding:4px"></div>`;
  }

  V.walls = async (el, A) => {
    el.innerHTML = `<div class="topbar"><h1>Walls</h1></div>${A.skeleton()}`;
    const d = await A.api('/api/spaces');
    el.innerHTML = `<div class="topbar"><h1>Walls</h1><span class="badge">${d.spaces.length} of ${d.limits.spaces}</span><div class="spacer"></div><button class="btn btn-primary" id="nw">+ New wall</button></div>
      ${d.spaces.length ? `<div class="grid g3">${d.spaces.map((s) => `<a class="card" href="#/app/wall/${s.id}" style="color:inherit;text-decoration:none"><div style="width:40px;height:40px;border-radius:12px;background:${A.esc(s.brand_color)};margin-bottom:12px"></div><h3>${A.esc(s.name)}</h3><div class="mono small muted">/w/${A.esc(s.slug)}</div></a>`).join('')}</div>`
        : `<div class="empty"><h3>Create your first wall</h3><p>A wall gives you a link to collect testimonials and a page to show them.</p><button class="btn btn-primary" id="nw2">Create a wall</button></div>`}`;
    const open = () => A.modal(`<h3>New wall</h3><div id="wm"></div><form id="wf">${wallForm(A)}<div class="row" style="justify-content:flex-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary">Create wall</button></div></form>`,
      (m, close) => { m.querySelector('#wf').onsubmit = async (e) => { e.preventDefault(); try { const r = await A.api('/api/spaces', { method: 'POST', body: A.formData(e.target) }); close(); A.toast('Wall created'); A.go(`#/app/wall/${r.space.id}`); } catch (er) { m.querySelector('#wm').innerHTML = A.errorBox(er); } }; });
    el.querySelector('#nw').onclick = open; el.querySelector('#nw2')?.addEventListener('click', open);
  };

  V.wall = async (el, A, id, tab) => {
    el.innerHTML = A.skeleton(5);
    const [{ space: s }, list] = await Promise.all([A.api(`/api/spaces/${id}`), A.api(`/api/spaces/${id}/testimonials`)]);
    const base = location.origin;
    const filter = el.dataset.filter || 'all';
    const items = list.testimonials.filter((t) => filter === 'all' || t.status === filter);
    const cnt = (k) => list.testimonials.filter((t) => t.status === k).length;
    el.innerHTML = `<div class="topbar"><div><a class="small muted" href="#/app/walls">← Walls</a><h1>${A.esc(s.name)}</h1></div><div class="spacer"></div><a class="btn btn-ghost btn-sm" href="/w/${s.slug}" target="_blank" rel="noopener">View wall</a><button class="btn btn-primary btn-sm" id="add">+ Add one yourself</button></div>
      <div class="grid g2" style="margin-bottom:18px"><div class="card"><h3>1. Share this link with customers</h3><p class="small muted">Send it on WhatsApp, email or after a sale.</p><div class="row"><input readonly value="${base}/c/${s.slug}" id="cl" class="mono" aria-label="Collection link"><button class="btn btn-ghost btn-sm" data-copy="cl">Copy</button></div>
          <div class="row" style="margin-top:10px"><a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Could you share a few words about your experience with ${s.name}? It takes a minute: ${base}/c/${s.slug}`)}">Share on WhatsApp</a><a class="btn btn-ghost btn-sm" href="/c/${s.slug}" target="_blank" rel="noopener">Preview form</a></div></div>
        <div class="card"><h3>2. Show approved ones on your site</h3><p class="small muted">Paste this where the testimonials should appear.</p><pre class="code" id="ec">&lt;div data-praisewall="${A.esc(s.slug)}"&gt;&lt;/div&gt;
&lt;script src="${base}/embed.js" async&gt;&lt;/script&gt;</pre><div class="row" style="margin-top:10px"><button class="btn btn-ghost btn-sm" data-copy="ec">Copy code</button><span class="small muted">Or link to ${base}/w/${A.esc(s.slug)}</span></div></div></div>
      <div class="card" style="padding:0"><div class="row" style="padding:14px 18px;border-bottom:1px solid var(--line)">${[['all', 'All', list.testimonials.length], ['pending', 'Waiting', cnt('pending')], ['approved', 'Shown', cnt('approved')], ['hidden', 'Hidden', cnt('hidden')]].map(([k, l, c]) => `<button class="btn btn-sm ${filter === k ? 'btn-primary' : 'btn-ghost'}" data-f="${k}">${l} · ${c}</button>`).join('')}<span class="spacer"></span><button class="btn btn-ghost btn-sm" id="set">Wall settings</button></div>
      ${items.length ? items.map((t) => `<div style="padding:16px 18px;border-bottom:1px solid var(--line)"><div class="row">${st(t.rating)}<strong>${A.esc(t.name)}</strong>${t.title ? `<span class="small muted">${A.esc(t.title)}</span>` : ''}<span class="small muted">· ${A.ago(t.created_at)}${t.source === 'manual' ? ' · added by you' : ''}</span><span class="spacer"></span>${sBadge(t.status)}</div>
        <p style="margin:8px 0 10px;white-space:pre-line">${A.esc(t.body)}</p>${t.email ? `<div class="small muted">${A.esc(t.email)}</div>` : ''}
        <div class="row">${t.status !== 'approved' ? `<button class="btn btn-primary btn-sm" data-st="approved" data-id="${t.id}">Show on wall</button>` : ''}${t.status !== 'hidden' ? `<button class="btn btn-ghost btn-sm" data-st="hidden" data-id="${t.id}">Hide</button>` : ''}<button class="btn btn-ghost btn-sm" data-edit="${t.id}">Edit</button><button class="btn btn-danger btn-sm" data-del="${t.id}">Delete</button></div></div>`).join('')
        : `<div class="empty" style="margin:18px;border-style:dashed"><h3>${filter === 'all' ? 'No testimonials yet' : 'Nothing here'}</h3><p>${filter === 'all' ? 'Share your collection link above to get the first one.' : 'Try another filter.'}</p></div>`}</div>`;
    const re = () => V.wall(el, A, id);
    el.querySelectorAll('[data-copy]').forEach((b) => b.onclick = async () => { const src = el.querySelector('#' + b.dataset.copy); await navigator.clipboard.writeText(src.value ?? src.textContent); A.toast('Copied'); });
    el.querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { el.dataset.filter = b.dataset.f; re(); });
    el.querySelectorAll('[data-st]').forEach((b) => b.onclick = async () => { try { await A.api(`/api/testimonials/${b.dataset.id}`, { method: 'PATCH', body: { status: b.dataset.st } }); A.toast(b.dataset.st === 'approved' ? 'Now shown on your wall' : 'Hidden'); re(); } catch (e) { A.toast(e.message); } });
    el.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => { if (!confirm('Delete this testimonial for good?')) return; await A.api(`/api/testimonials/${b.dataset.del}`, { method: 'DELETE' }); A.toast('Deleted'); re(); });
    const tForm = (t = {}) => `<div class="field"><label for="tn">Name</label><input id="tn" name="name" required maxlength="80" value="${A.esc(t.name || '')}"></div><div class="field"><label for="tt">Role or company</label><input id="tt" name="title" maxlength="100" value="${A.esc(t.title || '')}"></div>
      <div class="field"><label for="tr">Rating</label><select id="tr" name="rating">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${(t.rating || 5) === n ? 'selected' : ''}>${n} stars</option>`).join('')}</select></div><div class="field"><label for="tb">Testimonial</label><textarea id="tb" name="body" required minlength="10" maxlength="1500">${A.esc(t.body || '')}</textarea></div>`;
    const tModal = (t) => A.modal(`<h3>${t ? 'Edit testimonial' : 'Add a testimonial'}</h3>${t ? '' : '<p class="small muted">For reviews you already have, from Google, WhatsApp or email. Only add real reviews with the customer\'s permission.</p>'}<div id="tm"></div><form id="tf">${tForm(t)}<div class="row" style="justify-content:flex-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary">Save</button></div></form>`,
      (m, close) => { m.querySelector('#tf').onsubmit = async (e) => { e.preventDefault(); const b = A.formData(e.target); b.rating = Number(b.rating); try { await A.api(t ? `/api/testimonials/${t.id}` : `/api/spaces/${s.id}/testimonials`, { method: t ? 'PATCH' : 'POST', body: b }); close(); A.toast('Saved'); re(); } catch (er) { m.querySelector('#tm').innerHTML = A.errorBox(er); } }; });
    el.querySelector('#add').onclick = () => tModal();
    el.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => tModal(list.testimonials.find((t) => t.id == b.dataset.edit)));
    el.querySelector('#set').onclick = () => A.modal(`<h3>Wall settings</h3><div id="sm"></div><form id="sf">${wallForm(A, s)}<label class="row" style="font-weight:500"><input type="checkbox" name="auto_approve" ${s.auto_approve ? 'checked' : ''} style="width:auto"> Show new testimonials without review (Pro)</label>
        <div class="row" style="margin-top:16px"><button type="button" class="btn btn-danger" id="dw">Delete wall</button><span class="spacer"></span><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary">Save</button></div></form>`,
      (m, close) => {
        m.querySelector('#sf').onsubmit = async (e) => { e.preventDefault(); const b = A.formData(e.target); b.auto_approve = !!b.auto_approve; try { await A.api(`/api/spaces/${s.id}`, { method: 'PATCH', body: b }); close(); A.toast('Saved'); re(); } catch (er) { m.querySelector('#sm').innerHTML = A.errorBox(er); } };
        m.querySelector('#dw').onclick = async () => { if (!confirm(`Delete ${s.name} and all its testimonials?`)) return; await A.api(`/api/spaces/${s.id}`, { method: 'DELETE' }); close(); A.toast('Wall deleted'); A.go('#/app/walls'); };
      });
  };
})();
