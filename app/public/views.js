'use strict';
// P-04 components. Render only; all durable state belongs to the service.
const $ = s => document.querySelector(s),
  esc = x => String(x ?? '').replace(/[&<>"']/g, k => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[k]);
const paths = {
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  plus: 'M5 12h14M12 5v14',
  check: 'M4 12l5 5L20 6',
  copy: 'M9 9h11v12H9zM5 16H3V3h11v2',
  link: 'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  right: 'm9 6 6 6-6 6',
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
  close: 'm6 6 12 12M6 18 18 6',
  chat: 'M7 3h10q4 0 4 4v7q0 4-4 4h-6l-6 4v-4q-3-1-3-4V7q0-4 5-4M7 10h9',
  send: 'M12 20V4m-7 7 7-7 7 7',
  box: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10',
  image: 'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2M3 16l6-6 7 7 2-2 3 3M16 7a1.5 1.5 0 1 0 .1 0',
  zoom: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  clock: 'M12 3a9 9 0 1 1-.1 0M12 7v5l3 2',
  reset: 'M4 10a8.5 8.5 0 1 1 2 8M4 4v6h6',
  chart: 'M4 20V9m8 11V4m8 16v-7'
};
const icon = n => n ? `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[n]}"/></svg>` : '';
const mark = `<span class="mark" aria-hidden="true"><svg viewBox="0 0 44 44" fill="currentColor">${Array.from({
  length: 10
}, (_, i) => `<rect x="19.65" y="${i % 2 ? 4 : 1}" width="4.7" height="${i % 2 ? 14 : 17}" rx="2.35" transform="rotate(${i * 36 - 4} 22 22)"/>`).join('')}<circle cx="22" cy="22" r="2"/></svg></span>`;
const btn = (a, label, c = 'btn', ico = '', attrs = '') => `<button type="button" data-act="${a}" class="${c}" ${attrs}>${label}${icon(ico)}</button>`;
const square = (a, title, ic) => btn(a, '', 'square', ic, `aria-label="${title}" title="${title}"`),
  ai = t => `<div class="row ai">${mark}${t}</div>`,
  picture = (i, c = 'thumb') => `<img class="${c}" src="${photos[i]}" alt="${esc(products[i]?.name ?? 'Amber & Cedar')}" style="object-position:50% ${i === 1 ? '31' : '50'}%">`;
const sources = (a, b = 'Product details') => `<div class="wrap tight">${a ? btn('source:' + a, icon(a === 'reviews' ? 'chat' : 'link') + {
  report: 'Link report',
  listing: 'Store listing',
  reviews: 'Customer reviews',
  sticker: 'Original sticker'
}[a], 'source') : ''}${btn('source:product', icon('box') + b, 'source')}</div>`;
const date = t => new Date(t).toLocaleString('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC'
}) + ' UTC';
const shownLink = v => v.short.replace('https://', '');
function nav() {
  const {
      page,
      shop,
      plan
    } = state,
    simple = ['landing', 'internal'].includes(page);
  return `<header class="rail"><nav class="nav" aria-label="Main">${btn(simple ? 'return' : 'home', mark + 'Lumi', 'word', '', simple ? '' : 'aria-label="Lumi home"')}<span class="sep"></span>${simple ? `<strong class="desktop">${page === 'internal' ? 'Internal metrics' : 'Story Studio'}</strong>` : btn('studio', 'Studio', 'navlink ' + (page !== 'campaigns' ? 'on' : '')) + btn('campaigns', 'Campaigns', 'navlink ' + (page === 'campaigns' ? 'on' : ''))}<div class="row tools end">${btn('demo', 'Demo store', 'demo', 'down')}${simple ? '' : `<span class="sep"></span>${btn('plan', `<span class="meter" style="--pct:${100 * left() / total()}%"></span>${left()} of ${total()} left`, 'quota', '', `aria-label="${plan} plan: ${left()} of ${total()} credits left"`)}<span class="sep"></span>${btn('plan', `<i class="avatar">${esc([...shop][0].toLowerCase())}</i><span>${esc(shop)}</span>`, 'account', 'down', 'aria-label="Account and plan"')}`}</div></nav></header>`;
}
function home() {
  return `<section class="home"><div class="intro">${mark}<h1>What are you sharing today?</h1><p>Choose a product. Lumi helps you write the Story and track its link.</p></div><div class="between"><span class="cap">From your store</span><span class="muted">${products.length} products</span></div><div class="products">${products.map((p, i) => btn('select:' + i, picture(i, '') + `<span class="between"><span><b>${esc(p.name)}</b><small>${p.category} &nbsp;/&nbsp; $${p.price}</small></span><span class="square">${icon('arrow')}</span></span>`, 'product')).join('')}</div><div class="benefits">${[['image', 'Your own product photo'], ['chat', 'Story copy + a tracked link'], ['link', 'You post on Instagram']].map(([n, t]) => `<span class="row">${icon(n)}${t}</span>`).join('')}</div></section>`;
}
function landing() {
  return `<section class="landing"><div class="stack"><span class="cap">Instagram Story Studio</span><h1>See what clicked.<br>Plan your next Story.</h1><p class="lead">Start with your product photo. Get Story copy and a trackable link, then come back to review the clicks.</p><form id="signup" class="stack"><label>Store name<input name="shop" required maxlength="38" placeholder="Your store" value="Ember" autocomplete="off"></label><button class="btn primary">Create workspace ${icon('arrow')}</button></form><small>Free · 5 versions per month. Sample catalog · Local workspace · No payment required.</small></div>${storyImage({
    title:'A quieter evening.',body:'Amber and cedar for slow evenings.',cta:'Find your scent',
    product: 0
  })}</section>`;
}
function storyImage(v, big = false) {
  const withText = v && !state.original,
    p = v?.product ?? state.product,
    words = withText ? `<div class="type ${v.title.length > 21 ? 'long' : ''}"><strong>${v.title === 'A quieter evening.' ? 'A quieter <em>evening.</em>' : esc(v.title)}</strong><span>${esc(v.body)}</span></div><div class="sticker">${icon(job ? 'clock' : 'link')}${job ? 'Draft preview' : esc(v.cta)}</div>` : '';
  return `<div class="story art${p} ${big ? 'big' : ''}" ${!big && state.page !== 'landing' ? 'data-act="zoom"' : ''}>${picture(p, '')}${words}</div>`;
}
function canvas() {
  const v = previewData();
  return `<aside class="canvas" aria-label="Story preview"><div class="between wide"><span class="cap">Story preview</span><div class="row tight"><span class="ratio">9 : 16</span>${square('zoom', 'Enlarge preview', 'zoom')}</div></div>${storyImage(v)}<div class="below"><div class="tabs">${btn('photo', 'Original photo', !v || state.original ? 'on' : '', '', `aria-pressed="${!v || state.original}"`)}${btn('withCopy', 'With copy', v && !state.original ? 'on' : '', '', v ? `aria-pressed="${!state.original}"` : 'disabled')}</div><small>Layout example only. Use your photo in Instagram.</small></div></aside>`;
}
function context(v = current()) {
  return `<div class="between context"><div class="row">${picture(state.product)}<div><b>${esc(item().name)}</b><small>${v ? `Version ${v.version} &nbsp;/&nbsp; ${state.page === 'report' ? 'Link report' : 'Story copy'}` : item().category + ' &nbsp;/&nbsp; Product selected'}</small></div></div>${v ? `<span class="tag ${v.posted ? 'good' : 'pending'}">${icon(v.posted ? 'check' : 'clock')}${v.posted ? 'Marked posted' : 'Not posted'}</span>` : job ? '<span class="tag">Creating…</span>' : btn('new', 'Change product', 'rust')}</div>`;
}
function composer(hint) {
  return `<div class="composer"><textarea id="ask" maxlength="750" rows="2" aria-label="Message Lumi" placeholder="${hint}" ${chatBusy ? 'disabled' : ''}>${esc(state.draft)}</textarea><div class="between"><small class="row tight">${icon('chat')} Questions are free</small>${btn('send', '', 'square primary', 'send', 'aria-label="Send message" ' + (chatBusy ? 'disabled' : ''))}</div></div>`;
}
function messages(start = '') {
  return `<div class="thread" role="log" aria-label="Conversation">${start}${state.messages.map(m => m.me ? `<div class="message me">${esc(m.text)}</div>` : `<div class="guide">${ai('Lumi')}<div class="message">${esc(m.text)}</div>${toolList(m.tools)}</div>`).join('')}${chatBusy ? '<div class="row"><span class="status spin"></span>Asking Lumi…</div>' : ''}</div>`;
}
function authorize(scope, word) {
  return btn('generate:' + scope, (word || {
    new: 'Create Story',
    cta: 'Rewrite CTA only',
    full: 'Rewrite full Story'
  }[scope]) + ' · 1 credit', 'btn primary', 'arrow', chatBusy ? 'disabled' : '');
}
function brief() {
  return context() + messages(`<div class="guide">${ai('Lumi &nbsp;/&nbsp; Story brief')}<p>What do you want people to do after they see this Story?</p></div>`) + (state.messages.length ? `${chatSources('listing')}<div class="row wrap push">${authorize('new')}<small>Charged only when delivered.</small></div>` : `<div class="stack tight"><small>Start with a goal or write your own.</small><div class="wrap">${btn('prompt:goal', item().goal, 'btn')}${btn('prompt:gift', 'Suggest a gift', 'btn')}</div></div>`) + `<div class="${state.messages.length ? '' : 'push'}">${composer('Add a detail or ask a question…')}</div>`;
}
function drawer(v, reportMode) {
  const open = state.drawer;
  if (!open) return btn('drawer', ai('Ask Lumi about this Story') + '<small class="end">Free</small>', 'btn between wide', 'up', 'aria-expanded="false"');
  return `<section class="stack drawer"><div class="between">${btn('drawer', ai('Ask Lumi'), '', 'down', 'aria-expanded="true"')}<small>Version ${v.version} · ${reportMode ? 'From report' : 'Direct edit'}</small></div>${messages(!state.messages.length ? `<div class="guide"><p>${reportMode ? 'What would you like to try next?' : 'Keep the headline and body, or ask for a full rewrite.'}</p><div class="wrap">${btn('prompt:' + (reportMode ? 'clicks' : 'reviews'), reportMode ? 'Did the sticker cost me clicks?' : 'What do shoppers mention?', 'source')}</div></div>` : '')}${state.messages.length ? chatSources(reportMode ? 'report' : 'listing') : ''}<div class="wrap">${authorize('cta')}${btn('full', 'Rewrite full Story', 'quiet', 'right')}</div>${composer('Ask a follow-up…')}</section>`;
}
function report(v) {
  if (state.viewError) return context() + `<div class="stack"><h1>Report unavailable</h1><p>We couldn’t load the clicks for this link. Your Story is saved.</p>${btn('reload', 'Reload report', 'btn primary', 'reset')}</div>`;
  if (!state.report) return context() + '<div class="row"><span class="status spin"></span>Loading report…</div>';
  const r = observed(v),
    empty = !r.all;
  return context() + `<div class="stack tight"><div class="between"><div class="stat">${r.all} <span>link click${r.all === 1 ? '' : 's'}</span></div><small>${r.hours === 24 ? 'First 24 hours' : `Since posting · ${duration(r.hours)}`}</small></div><div class="row linkrow"><span class="muted">${shownLink(v)}</span>${btn('copy:link', '', 'quiet', 'copy', 'aria-label="Copy tracking link"')}${btn('refreshReport', 'Refresh', 'quiet', 'reset')}${btn('inspect:' + v.id, 'View copy', 'quiet posted-copy', 'right')}</div></div><div class="rule stack push">${state.drawer ? '' : `<div class="guide">${ai(empty ? 'Link checklist' : 'Sticker tip')}<h1 class="advice">${empty ? 'Check the link first.' : v.cta === 'Learn more' ? 'Be specific about the next step.' : 'Try a different invitation.'}</h1><p class="lead">${empty ? 'Check that your Instagram link sticker uses the address above. We can’t see Story views, so zero clicks alone can’t tell us why.' : v.cta === 'Learn more' ? `“Learn more” leaves the next step open. Try naming what shoppers will find on the ${esc(item().name)} page.` : `Try naming the next step on your link sticker. Clicks alone can’t tell us which words worked.`}</p></div>${sources(empty ? 'report' : 'sticker')}<div class="guide"><small>CTA only changes the sticker text. Your headline and body stay the same.</small><div class="wrap">${authorize('cta')}${btn('full', 'Full rewrite', 'quiet', 'right')}</div></div>`}${drawer(v, true)}</div>${state.demo ? `<div class="between miniops"><span>Demo only</span><div class="wrap">${btn('simulate', 'Add 1 click', 'quiet', 'plus')}${btn('nextDay', 'Next day', 'quiet', 'clock')}</div></div>` : ''}`;
}
function delivery(v) {
  const parent = getPost(v.parent),
    diff = parent ? `<s>${esc(parent.cta)}</s>${icon('arrow')}` : '';
  const row = (key, title, value) => `<div class="copyrow rule"><div><span class="cap">${title}</span><p class="${key === 'cta' ? 'diff' : ''}">${value}</p></div>${btn('copy:' + key, key === 'link' ? parent ? 'Copy new link' : 'Copy link' : 'Copy', 'btn copy ' + (key === 'link' ? 'primary' : ''), 'copy', `aria-label="Copy ${title.toLowerCase()}"`)}</div>`;
  return `<div class="between"><span class="tag pending">${icon('clock')} Ready to post</span>${parent ? btn('inspect:' + parent.id, 'View version ' + parent.version, 'quiet', 'right') : ''}</div><div class="guide"><h1>Your Story is ready</h1><p>${v.kind === 'cta' ? 'Only the sticker text changed. Use the new link below.' : parent ? 'Here’s a fresh version with its own tracking link.' : 'Copy the text and use this version’s tracking link.'}</p></div>${toolList(state.deliveryTools)}${row('text', 'Story copy', esc(v.title) + '\n' + esc(v.body))}${row('cta', 'Link sticker text', diff + esc(v.cta))}${row('link', parent ? 'New tracking link' : 'Tracking link', shownLink(v))}<div class="box push"><div class="row">${icon('image')}<b id="post-note">${state.savedCopy === 'link' ? 'Link copied. Not marked as posted yet.' : 'Post it yourself on Instagram'}</b></div><p>Use your photo, copy and sticker on Instagram. This local link is for testing on this device only.</p></div><div class="wrap">${btn('posted', 'I posted with this link', 'btn ' + (state.savedCopy === 'link' ? 'primary' : ''), 'check')}${btn('rewrite:' + v.id, icon('chat') + ' Ask Lumi for changes', 'quiet')}</div>`;
}
function work() {
  const v = current(),
    busy = job || state.error,
    main = state.error ? failed() : job ? progress() : state.page === 'create' ? brief() : state.page === 'report' ? report(v) : state.page === 'edit' ? context() + `<h1>Revise your Story</h1><small>Editing version ${v.version} directly. This is not a report-based rewrite.</small>` + drawer(v, false) + btn('backEdit', 'Back to ' + (v.posted ? 'campaigns' : 'delivery'), 'quiet') : delivery(v);
  return `<div class="between crumb"><div class="row">${btn('studio', 'Studio', 'quiet')}${icon('right')}<h3>${v ? esc(v.campaignTitle) : 'New Story'}</h3>${v ? `<span class="tag">Version ${v.version}</span>` : ''}</div>${busy ? `<small>${state.error === 'failed' ? 'Not delivered' : state.error === 'unknown' ? 'Status unknown' : 'In progress'}</small>` : !v ? '<small>Draft &nbsp;/&nbsp; Not posted</small>' : btn('new', 'New Story', 'btn', 'plus')}</div><section class="desk">${canvas()}<div class="panel">${main}</div></section>`;
}
function campaigns() {
  if(state.compareError) return `<section class="listing stack"><h1>Comparison unavailable</h1>${btn('compare','Reload comparison')}${btn('backCompare','Back to selection','quiet')}</section>`;
  const groups = activeCampaigns(),
    selected = state.picks;
  if (state.compare && state.plan === 'Pro') return `<section class="listing stack"><div class="between"><h1>Campaign comparison</h1>${btn('backCompare', 'Back to selection')}</div><p class="lead">Latest posted version in each campaign.</p><small>Comparison counts only the first 24 hours after posting. A Story report also includes later clicks, so its total may be higher.</small><div class="compare-grid">${selected.map(id => {
    const v = getPost(state.comparison.rows.find(r=>r.campaign_id===id).post_id),
      r = observed(v);
    return `<article class="card stack">${picture(v.product, 'compare-photo')}<div><h2>${esc(v.campaignTitle)}</h2><small>Version ${v.version} · Posted ${date(v.posted)}</small></div><div class="stat">${r.clicks} <span>link click${r.clicks === 1 ? '' : 's'}</span></div><div><span class="tag ${r.mature ? 'good' : 'pending'}">${r.mature ? 'Full 24 hours' : `In progress · ${duration(r.hours)} of 24h`}</span></div><p>Sticker: <b>${esc(v.cta)}</b></p>${btn('open:' + v.id, 'View report', 'btn', 'right')}</article>`;
  }).join('')}</div><div class="box">These are link clicks, not unique shoppers. Without view or order data, we can’t compare conversion rates or attribute the difference to one change.</div></section>`;
  return `<section class="listing"><div class="between"><div><h1>Campaigns</h1><p>Pick two posted campaigns to compare their first 24 hours.</p></div>${btn('new', 'New Story', 'btn primary', 'plus')}</div><div class="between rule"><span class="muted">${selected.length} of 2 selected ${groups.filter(latestPosted).length < 2 ? '· Post in two different campaigns first.' : ''}</span>${btn('compare', 'Compare' + (state.plan === 'Free' ? ' · Pro' : ''), 'btn', 'chart', selected.length !== 2 ? 'disabled' : '')}</div>${groups.length ? groups.map(g => {
    const v = g[0];
    return `<article class="card history"><div class="between"><div class="row">${picture(v.product)}<div><h3>${esc(v.campaignTitle)}</h3><small>${esc(products[v.product].name)} · ${g.length} version${g.length === 1 ? '' : 's'}</small></div></div><label class="choose"><input type="checkbox" value="${v.campaign}" ${selected.includes(v.campaign) ? 'checked' : ''} ${!latestPosted(g) || selected.length === 2 && !selected.includes(v.campaign) ? 'disabled' : ''}> Select</label></div>${g.map(p => `<div class="between versions"><div><b>Version ${p.version} · ${esc(p.cta)}</b><small>${p.posted ? date(p.posted) + ' · ' + observed(p).all + ' link click' + (observed(p).all === 1 ? '' : 's') : 'Ready to post'}${p.parent ? ' · From v' + getPost(p.parent).version + (p.report ? ' report' : ' directly') : ''}</small></div><div class="row">${btn('rewrite:' + p.id, 'Rewrite', 'quiet')}${btn('open:' + p.id, p.posted ? 'View report' : 'Open Story', 'btn', 'right')}</div></div>`).join('')}</article>`;
  }).join('') : '<div class="card history stack"><h2>No campaigns yet</h2><p>Your first Story will appear here when it’s ready.</p>' + btn('new', 'Choose a product', 'btn primary') + '</div>'}</section>`;
}
function metrics() {
  const {m1,m2,m3}=state.metrics;
  const pct=r=>r==null?'Pending':Math.round(r*100)+'%';
  const cohorts=[
    ['Month 1','Review & repost',pct(m1.rate),m1.numerator+' of '+m1.denominator+' merchants','Target ≥'+pct(m1.target),(m1.denominator+m1.pending)+' first posts · '+m1.pending+' pending','Within 168h of first confirmation: viewed its report, rewrote from that report and confirmed the child version.',{extend:'Wait for more mature accounts.',revise:'Improve the flow and retest.',pause:'Pause promotion.',target_met:'Check model margin before expanding.'}[m1.next]],
    ['Month 2','New paid merchants',m2.first_paid,m2.ig+' Instagram + '+m2.email+' email','Target ≥'+m2.target,m2.registrations.toLocaleString('en-US')+' registrations · '+(m2.first_paid*100/m2.registrations).toFixed(1)+'% paid','First-touch IG or email. Registered and first paid during the same month. Merchants counted once, refunds excluded.',m2.first_paid>=m2.target?'Target met. Check model margin before expanding.':'Review first-touch acquisition.'],
    ['Month 3','First renewal',pct(m3.rate),m3.numerator+' of '+m3.denominator+' eligible','Target ≥'+pct(m3.target),m2.first_paid+' first payers · '+m3.pending+' pending','Month 2 cohort, 168h past first term. Second payment received by then, net of refunds. Cancellations and failures stay in the denominator.',m3.rate==null?'Wait for a mature cohort.':m3.rate>=m3.target?'Target met for mature accounts. Revisit the other '+m3.pending+'.':'Review renewal friction.']
  ];
  return `<section class="listing stack"><div class="between"><div><div class="cap">Lumi internal · Sample data</div><h1>Pilot decisions</h1></div>${btn('return', 'Back to store')}</div><div class="box">Illustrative cohorts, not live results. Demo activity and simulated payments do not change these figures.</div><div class="three">${cohorts.map(([m, n, a, b, t, label, info, decision]) => `<article class="card stack"><div class="cap">${m}</div><h3>${n}</h3><div class="stat">${a}</div><div><b>${b}</b><small>${label}</small></div><div><span class="tag">${t}</span></div><p class="muted">${info}</p><div class="rule"><b>${decision}</b></div></article>`).join('')}</div><div class="card stack"><h3>Month 1 · Rollout rules</h3><p>Wait for at least 100 merchants with a full 7-day window. Below 15%, pause promotion. From 15% to under 25%, improve and retest. At 25% or higher, check model margin before expanding.</p><p class="muted">Negative model margin blocks expansion. No mature cohort means pending, not 0%. Zero-click reports are eligible.</p></div></section>`;
}
function render(focus = false) {
  const expanded = [...document.querySelectorAll('.step details')].map(d => d.open);
  const page = state.page;
  $('#root').innerHTML = nav() + `<main>${page === 'home' ? home() : page === 'campaigns' ? campaigns() : page === 'landing' ? landing() : page === 'internal' ? metrics() : work()}<footer class="foot">${state.demo?'Demo store · Sample history':'Local workspace · Sample catalog'} · Local links only · ${state.configured?'DeepSeek':'AI key missing'} ${btn('demo', 'Demo controls', 'quiet')}</footer></main>`;
  document.querySelectorAll('.step details').forEach((d, i) => d.open = !!expanded[i]);
  const thread = $('.thread');
  if(thread){
    const answer=thread.querySelector('.guide:last-of-type .message') || [...thread.querySelectorAll('.guide .message')].at(-1);
    thread.scrollTop=answer ? Math.max(0,answer.parentElement.getBoundingClientRect().top-thread.getBoundingClientRect().top) : thread.scrollHeight;
  }
  if (focus && $('#ask')) {
    const el = $('#ask');
    el.focus({
      preventScroll: true
    });
    el.selectionStart = el.selectionEnd = el.value.length;
  }
  monitorVisibility();
}
// 3. Transient overlays keep the workspace mounted underneath.
function modal(title, html) {
  const el = $('#modal');
  el.innerHTML = `<div class="inner stack"><div class="between"><h2 id="modal-title">${title}</h2>${square('close', 'Close', 'close')}</div>${html}</div>`;
  if (!el.open) el.showModal();
  el.scrollTop = 0;
}
// Open prior content without leaving the pending version or starting a report view.
function inspect(v) {
  const rows = [['text', 'Story copy', v.title + '\n' + v.body], ['cta', 'Link sticker text', v.cta], ['link', 'Tracking link', v.short]];
  modal(`Version ${v.version}`, `<div class="row">${picture(v.product)}<div><b>${esc(v.campaignTitle)}</b><small>${v.posted ? 'Marked posted · ' + date(v.posted) : 'Ready to post'}</small></div></div>${rows.map(([k, n, t]) => `<div class="copyrow rule"><div><span class="cap">${n}</span><p>${esc(t)}</p></div>${btn('copy:' + k + ':' + v.id, 'Copy', 'btn copy', 'copy')}</div>`).join('')}<small class="overlay-note" role="status"></small>${btn('close', 'Back to ' + (state.page === 'report' ? 'report' : 'version ' + current().version), 'btn')}`);
}
function paywall(reason) {
  const quota = reason === 'quota',
    pro = state.plan === 'Pro';
  modal(pro ? 'All 100 credits used' : quota ? 'You’ve used your 5 credits' : 'Compare your campaigns', `<div class="cap">${pro ? 'Pro' : 'Free'} · ${left()} credits remaining</div><p>${quota ? `Your credits reset on ${resetAt()}. You can still ask questions, copy past versions and review every single Story for free.` : 'See how many link clicks the latest posted version in each campaign received in its first 24 hours. Individual Story reports are always free.'}</p>${pro ? '' : `<section class="box stack tight"><h2>Pro · $19/month</h2><b>100 versions per month + campaign comparison</b><small>${100 - state.quota.used - state.quota.reserved} credits available after upgrade. This month’s usage carries over.</small></section>${btn('upgrade:' + reason, 'Simulate upgrade · $19/month', 'btn primary', 'arrow')}<small>Demo only. No payment will be collected.</small><div class="notice box" id="billing-error" role="alert" hidden></div>${btn('decline', 'Simulate a failed payment', 'quiet')}`}${btn('close', quota ? 'Back to my Story' : 'Back to my selection', 'quiet')}`);
}
function plan() {
  modal(`${esc(state.shop)} · ${state.plan}`, `<div class="stat">${left()} <span>of ${total()} credits left</span></div><div class="track"><div style="width:${left() / total() * 100}%"></div></div><p>One credit per delivered version, including rewrites. Questions and single Story reports are free.</p><small>Resets ${resetAt()}. Demo plan · No billing.</small>${state.plan === 'Free' ? '<div class="box"><h3>Pro · $19/month</h3><p>100 versions a month and comparisons across campaigns. Upgrade when you run out or choose two campaigns to compare.</p></div>' : ''}${btn('close', 'Done', 'btn primary')}`);
}
function source(k) {
  const v = current(),
    p = item(),
    row = {
      product: ['Product details', `${p.name} · $${p.price}`, p.notes],
      reviews: ['Customer reviews', p.name, p.reviews.join(' · ')],
      listing: ['Store listing', p.name, p.notes],
      sticker: ['Original sticker', v ? `Version ${v.version}` : '', v?.cta],
      report: ['Link report', v ? `Version ${v.version}` : '', v && v.posted ? `${observed(v).all} valid clicks since confirmation. Not unique visitors or orders.` : '']
    }[k];
  modal(row[0], `<div class="row">${picture(state.product)}<b>${esc(row[1])}</b></div><p>${esc(row[2])}</p><small>Source: local workspace · Sample catalog</small>`);
}

// Non-persistent controls and clipboard feedback.
const closeModal = () => $('#modal').close();
function toast(s) {
  clearTimeout(toastTimer);
  $('#toast').textContent = s;
  toastTimer = setTimeout(() => $('#toast').textContent = '', 3200);
}
// Copy feedback updates only the active control, never a version’s publishing status.
function copied(k, b, history) {
  if (!history && state.page === 'delivery' && k === 'link') {
    state.savedCopy = 'link';
    
    $('#post-note').textContent = 'Link copied. Not marked as posted yet.';
    $('[data-act="posted"]').classList.add('primary');
  }
  if (!b.classList.contains('copied')) {
    const old = b.innerHTML;
    b.innerHTML = icon('check') + (b.classList.contains('quiet') ? '' : ' Copied');
    b.classList.add('copied');
    setTimeout(() => {
      if (b.isConnected) {
        b.innerHTML = old;
        b.classList.remove('copied');
      }
    }, 1600);
  }
  const note = k === 'link' ? 'Local link copied. This does not confirm posting.' : 'Copied to clipboard.';
  if (history) $('#modal .overlay-note').textContent = note;else toast(note);
}
async function copy(k, id, raw) {
  const b = document.querySelector(`[data-act="${raw}"]`),
    v = id ? getPost(id) : current();
  const value = k === 'text' ? v.title + '\n' + v.body : k === 'cta' ? v.cta : v.short;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    if (!b?.isConnected) return;
    modal('Copy manually', `<p>Your browser blocked clipboard access. Select the text below and copy it.</p><textarea class="fallback" readonly>${esc(value)}</textarea>`);
    $('.fallback').select();
    return;
  }
  if (b?.isConnected && (!id || $('#modal').open)) copied(k, b, !!id);
}

function previewData() {
  if(!job) return current();
  const {headline,body,cta}=job.fields;
  if(job.input.scope==='cta') return {...current(),cta:cta||''};
  return headline ? {product:state.product,title:headline,body:body||'',cta:cta||''} : null;
}
function toolList(events=[]) {
  const labels={get_customer_reviews:'Customer reviews',get_post_version:'Story copy',get_campaign_performance:'Link clicks',get_product_details:'Product details'};
  const calls=[];
  for(const event of events) {
    if(event.phase==='tool.started') calls.push(event);
    else if(calls.length) calls[calls.length-1]=event;
  }
  if(!calls.length) return '';
  return `<div class="steps">${calls.map(({phase,name,summary})=>{
    const done=phase==='tool.completed',failed=phase==='tool.failed';
    const result=failed?'Query failed':!done?'Working…':[
      summary?.source,summary?.count!=null?`${summary.count} records`:null,
      summary?.valid_clicks!=null?`${summary.valid_clicks} valid clicks`:null
    ].filter(Boolean).join(' · ');
    return `<div class="step"><span class="status ${done?'good':failed?'':'spin'}">${done?icon('check'):failed?'!':''}</span><details><summary><div class="between"><b>${esc(labels[name]||'Source')}</b>${icon('down')}</div></summary><small>${esc(result)} · <code>${esc(name)}</code></small></details></div>`;
  }).join('')}</div>`;
}
function chatSources() {
  const calls=state.messages.flatMap(m=>m.tools||[]).filter(t=>t.phase==='tool.completed');
  const names={get_customer_reviews:'reviews',get_campaign_performance:'report',get_post_version:'sticker',get_product_details:'product'};
  const labels={reviews:'Customer reviews',report:'Link report',sticker:'Original sticker',product:'Product details'};
  return `<div class="wrap tight">${[...new Set(calls.map(t=>names[t.name]))].filter(Boolean).map(k=>btn('source:'+k,icon('link')+labels[k],'source')).join('')}</div>`;
}
function progress() {
  const cta=job.input.scope==='cta';
  return context()+`<div class="guide">${ai('Lumi &nbsp;/&nbsp; Creating your Story')}<h1>${cta?'Updating the sticker':current()?'Writing your next version':'Writing the first version'}</h1><small>${esc(item().name)} · Draft preview</small></div>
    ${toolList(job.tools)}<div class="row" role="status"><span class="status spin"></span>${job.started?'Working on your Story…':'Checking credits…'}</div>
    ${Object.values(job.fields).map(t=>`<p>${esc(t)}</p>`).join('')}
    <div class="box push"><b>${left()} available · ${state.quota.reserved} reserved</b><p>You’ll get a new tracking link once the Story is ready. If it fails, you keep the credit.</p></div>`;
}
function failed() {
  const unknown=state.error==='unknown',chat=state.lastTask.mode==='chat';
  if(unknown && state.missingRun)return context()+`<div class="stack"><span class="cap">Connection interrupted</span>
    <h1>Request not found</h1><p>Reload your workspace to check your latest Story and credits. Nothing will be sent again.</p>
    ${btn('reloadWorkspace','Reload workspace','btn primary','reset')}${btn('recover','Check original request','quiet')}</div>`;
  const errors={INVALID_CARD:'The model could not format this Story. Your brief is saved. You can try again.',NO_KEY:'Set LLM_API_KEY in app/.env and restart the server.',MODEL_NETWORK_ERROR:'The model service could not be reached.',MODEL_TIMEOUT:'The model request timed out.',DEMO_DELIVERY_FAILURE:'Demo: this delivery was deliberately stopped before contacting the model.',UNCHANGED_CTA:'The new sticker was identical. Try a different direction.',BAD_ORIGIN:'Reopen this report before trying again.'};
  return context()+`<div class="stack"><span class="cap">${unknown?'Connection interrupted':chat?'Consultation unavailable':'Delivery failed'}</span>
    <h1>${unknown?'Check the original request':'No credit spent'}</h1><p>${unknown?'The result is not confirmed. Check this request instead of starting another one.':esc(errors[state.code]||'Lumi could not finish this request. Your instructions are saved.')}</p>
    <small>${esc(state.lastTask.message)}</small>${toolList(state.failedTools)}
    ${unknown?btn('recover','Check original request','btn primary','reset'):btn('retry',chat?'Retry question · Free':'Try again · 1 credit','btn primary','reset')+btn('dismissError','Back to editing','quiet')}</div>`;
}
function demo() {
  const scenes=[['review','Review & improve','A posted Story with 18 sample clicks'],['first_visit','First visit','Registration → an empty Studio'],['empty','New workspace','Choose a product and start a conversation'],['unpublished','Ready to post','Recover a pending version'],['zero','Zero clicks','Check the link before rewriting'],['last','One credit left','Use the last credit, then try again'],['exhausted','Free limit reached','Try a rewrite to see the upgrade prompt'],['returning','Compare campaigns','Two posted campaigns on Free'],['pro','Pro workspace','Compare the latest posted versions'],['pro_limit','Pro limit reached','Next reset, no upgrade prompt'],['failure','Generation failure','The next delivery fails once'],['interrupted','Interrupted delivery','Real request, interrupted stream · Check the same request'],['read_error','Report unavailable','Reload instead of showing zero']];
  modal('Demo store',`<p class="muted">Isolated sample store. AI requests use the configured model and may incur API costs. No real payments or Instagram connection.</p>${btn('metrics',icon('chart')+' Internal metrics · Sample data')}${state.demo?btn('exit','Return to original workspace')+btn('reset','Reset current demo','btn','reset'):''}<div class="stack tight">${scenes.map(([id,t,d])=>btn('scene:'+id,`<span>${t}<small>${d}</small></span>`,'pick','right')).join('')}</div>`);
}

