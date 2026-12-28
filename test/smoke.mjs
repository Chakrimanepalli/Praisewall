// Run: node test/smoke.mjs https://your-deployment   (or http://localhost:8787)
import { client, commonTests } from './lib.mjs';
const base = (process.argv[2] || 'http://localhost:8787').replace(/\/$/, '');
const t = client(base);
await commonTests(t, base);

let r = await t.post('/api/spaces', { name: 'x', slug: 'ab' });
t.check('wall link name validated', r.status === 400, r.data);
const slug = 'acme-' + Date.now().toString(36);
r = await t.post('/api/spaces', { name: 'Acme Coaching', slug, brand_color: '#123456' });
t.check('create wall', r.status === 201 && r.data.space.slug === slug, r.data);
const sid = r.data.space?.id;
r = await t.post('/api/spaces', { name: 'Second', slug: slug + 'b' });
t.check('free plan limited to 1 wall', r.status === 402, r.data);
r = await t.get(`/c/${slug}`);
t.check('public collection form renders', r.status === 200 && String(r.data).includes('Send testimonial'), r.status);

const pub = client(base); // anonymous customer
r = await pub.post(`/api/public/collect/${slug}`, { name: 'Asha', body: 'Too short', rating: 5, consent: 'on' });
t.check('collection validates length', r.status === 400, r.data);
r = await pub.post(`/api/public/collect/${slug}`, { name: 'Asha', body: 'The sessions really helped me prepare for interviews.', rating: 5 });
t.check('collection requires consent', r.status === 400, r.data);
r = await pub.post(`/api/public/collect/${slug}`, { name: 'Asha K', title: 'Student', email: 'asha@example.com', body: 'The sessions really helped me prepare for interviews.', rating: 5, consent: 'on' });
t.check('customer submits testimonial without account', r.status === 201, r.data);
r = await pub.post(`/api/public/collect/${slug}`, { name: 'Bot', body: 'Buy cheap things at my spam site now', rating: 5, consent: 'on', website: 'spam.example' });
t.check('honeypot spam silently dropped', r.status === 200, r.data);
r = await t.get(`/api/spaces/${sid}/testimonials`);
t.check('owner sees 1 waiting testimonial (spam not stored)', r.status === 200 && r.data.testimonials.length === 1 && r.data.testimonials[0].status === 'pending', r.data);
const tid = r.data.testimonials[0]?.id;
r = await t.get(`/api/public/wall/${slug}`);
t.check('waiting testimonial not shown publicly', r.status === 200 && r.data.testimonials.length === 0, r.data);
r = await t.patch(`/api/testimonials/${tid}`, { status: 'approved' });
t.check('approve testimonial', r.status === 200 && r.data.testimonial.status === 'approved', r.data);
r = await t.get(`/api/public/wall/${slug}`);
t.check('approved testimonial in public JSON, email hidden', r.status === 200 && r.data.testimonials.length === 1 && !('email' in r.data.testimonials[0]) && r.headers.get('access-control-allow-origin') === '*', r.data);
r = await t.get(`/w/${slug}`);
t.check('public wall page shows it with badge on free plan', r.status === 200 && String(r.data).includes('Asha K') && String(r.data).includes('Made with'), r.status);
t.check('wall page can be framed (no DENY)', r.headers.get('x-frame-options') === null, r.headers.get('x-frame-options'));
r = await t.get(`/w/${slug}?embed=1`);
t.check('embed mode posts its height', String(r.data).includes('postMessage'), '');
r = await t.get('/embed.js');
t.check('embed script served', r.status === 200 && String(r.data).includes('data-praisewall'), r.status);
r = await t.post(`/api/spaces/${sid}/testimonials`, { name: 'Ravi', body: 'Imported from a WhatsApp message we received.', rating: 4 });
t.check('owner adds an existing testimonial', r.status === 201 && r.data.testimonial.status === 'approved', r.data);
r = await t.patch(`/api/testimonials/${r.data.testimonial.id}`, { body: 'Edited text that is long enough.' });
t.check('edit testimonial', r.status === 200 && r.data.testimonial.body.startsWith('Edited'), r.data);
r = await t.patch(`/api/spaces/${sid}`, { auto_approve: true });
t.check('auto-approve is a paid feature', r.status === 402, r.data);
r = await t.patch(`/api/spaces/${sid}`, { headline: 'How did we do?', brand_color: '#00aa55' });
t.check('update wall settings', r.status === 200 && r.data.space.brand_color === '#00aa55', r.data);
r = await t.get('/api/overview');
t.check('overview counts', r.status === 200 && r.data.spaces[0].total === 2 && r.data.spaces[0].approved === 2, r.data);

const t2 = client(base);
await t2.post('/api/auth/signup', { name: 'Other', email: `other+${Date.now()}@example.com`, password: 'another pass 1' });
r = await t2.get(`/api/spaces/${sid}/testimonials`);
t.check("other users can't read someone else's wall", r.status === 404, r.status);
r = await t2.patch(`/api/testimonials/${tid}`, { status: 'hidden' });
t.check("other users can't change someone else's testimonial", r.status === 404, r.status);
await t2.del('/api/me');

r = await t.del(`/api/testimonials/${tid}`);
t.check('delete testimonial', r.status === 200, r.data);
r = await t.del(`/api/spaces/${sid}`);
t.check('delete wall', r.status === 200, r.data);
r = await t.get(`/w/${slug}`);
t.check('deleted wall is gone', r.status === 404, r.status);
t.summary();
