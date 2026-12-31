import { openLink, validRoom, possible, random } from './lank.js'
import { ICONS } from './board.js'

const $ = s => document.querySelector(s), view = $('#view'), top = $('#top')
const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const kr = n => n.toLocaleString('sv-SE') + ' kr'
const LAST = 'kuppen-mobil-rum'
const recall = () => { try { return localStorage.getItem(LAST) ?? '' } catch { return '' } }
const room = validRoom(location.hash.slice(1)) ? location.hash.slice(1) : recall(), STORE = 'kuppen-mobil-' + room.slice(0, 10)
const mem = (() => { try { return JSON.parse(localStorage.getItem(STORE)) ?? {} } catch { return {} } })()
const me = { id: mem.id ?? random(12), team: mem.team ?? null }
addEventListener('hashchange', () => location.reload())
const pics = {}, asked = {}
let st = null, heard = 0, drawn = '', drawnTop = '', pending = null, viewId = null, link = null, pumps = 0, sent = 0, typing = 0

const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(me)) } catch {} }
const pic = t => {
  const k = t.piece + t.color
  if (pics[k]) return pics[k]
  if (link && Date.now() - (asked[k] ?? 0) > 2500) { asked[k] = Date.now(); link.send('h', { k: 'bild', piece: t.piece, color: t.color }) }
  return ''
}
const face = t => { const src = pic(t); return src ? `<img src="${src}" alt="">` : '<i></i>' }
const hello = ny => link?.send('h', { k: 'hej', id: me.id, team: me.team, ny })
const buzz = p => navigator.vibrate?.(p)
function press(x, more) {
  pending = { k: 'tryck', team: me.team, v: viewId, x, p: random(10), at: Date.now(), ...more }
  link.send('h', pending); buzz(25)
}
function message(title, text = '') { top.innerHTML = ''; drawnTop = ''; view.className = ''; view.innerHTML = `<div class="centre"><h2>${title}</h2><p>${text}</p></div>` }

const taps = {}
let holding
function sneak(spot) {
  const m = { k: 'smyg', team: me.team, spot, p: random(10) }
  for (const ms of [0, 400, 1100]) setTimeout(() => link.send('h', m), ms)
  buzz([15, 40, 15])
}
const release = () => clearTimeout(holding)
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, release)
for (const area of [top, view]) area.addEventListener('pointerdown', e => {
  const s = e.target.closest('[data-s]'); if (!s || !link || !st || st.lobby) return
  release(); if (s.dataset.hold) holding = setTimeout(() => sneak(s.dataset.hold), 3000)
  const k = s.dataset.s, now = Date.now()
  taps[k] = (taps[k] ?? []).filter(t => now - t < 2500).concat(now)
  if (taps[k].length >= Number(s.dataset.n ?? 5)) { taps[k] = []; sneak(k) }
})

function drawTop(t) {
  if (st.lobby) { top.style.setProperty('--t', t.color); return }
  document.body.style.setProperty('--t', t.color)
  const html = `<div data-s="sexa">${face(t)}</div><div class="me"><strong data-s="flaska">${esc(t.name)}</strong><div class="cash" data-s="etta">${kr(t.cash)}</div></div><div class="bottles" data-s="skumpa"><svg viewBox="0 0 24 24"><path fill="currentColor" fill-rule="evenodd" d="${ICONS.bottle}"/></svg>${t.bottles}</div>`
  if (html !== drawnTop) top.innerHTML = drawnTop = html
}

function draw() {
  if (!st) return
  if (me.team !== null && me.team >= st.teams.length) { me.team = null; keep() }
  const t = st.teams[me.team], v = t ? st.v[me.team] : null
  if (!t) { top.innerHTML = drawnTop = ''; paint('val-lag' + JSON.stringify([st.teams.map((x, i) => [x.name, x.piece, st.live[i], !!pic(x)])]), pickTeam); return }
  document.body.style.setProperty('--t', t.color)
  if (st.lobby) { top.innerHTML = drawnTop = ''; paint('namn' + JSON.stringify([me.team, t.piece, !!pic(t)]), () => nameTeam(t)); const f = $('input'); if (f && document.activeElement !== f && Date.now() - typing > 1500 && f.value !== t.name) f.value = t.name; return }
  drawTop(t)
  if (v?.id !== viewId) { viewId = v?.id ?? null; pumps = sent = 0; if (v?.shake) buzz(v.kind === 'knapp' ? [90, 50, 90] : 60) }
  if (pending && pending.v !== viewId) pending = null
  if (!v) paint('vila' + JSON.stringify([st.turn, st.end, t, !!pic(t)]), () => idle(t))
  else paint(JSON.stringify(v), () => ({ ord: mime, knapp: button, pumpa: pump, smyg: secret })[v.kind](v))
}
function paint(key, fn) { if (key === drawn) return; drawn = key; view.className = ''; fn() }

function pickTeam() {
  view.innerHTML = `<h1>Vilket lag är ni?</h1><div class="teams">${st.teams.map((t, i) => `<button data-i="${i}" style="--c:${t.color}">${face(t)}<span>${esc(t.name || 'Lag ' + (i + 1))}${st.live[i] ? '<small>har redan en mobil</small>' : ''}</span></button>`).join('')}</div>`
  view.onclick = e => { const b = e.target.closest('[data-i]'); if (b) { me.team = Number(b.dataset.i); keep(); hello(true); awake(); draw() } }
}
function nameTeam(t) {
  view.innerHTML = `<div class="centre">${face(t)}</div><label>Vad heter ni?<input maxlength="20" autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="done" placeholder="Välj lagnamn" value="${esc(t.name)}"></label><p>Ni är med. Spelet startar på TV:n.</p><div class="options"><button data-back>Byt lag</button></div>`
  const f = view.querySelector('input'), i = me.team
  let timer
  const push = () => link.send('h', { k: 'namn', team: i, name: f.value })
  f.oninput = () => { typing = Date.now(); clearTimeout(timer); timer = setTimeout(push, 180) }
  f.onkeydown = e => { if (e.key === 'Enter') f.blur() }
  view.onclick = e => { if (e.target.closest('[data-back]')) { me.team = null; keep(); hello(true); draw() } }
}
function idle(t) {
  view.onclick = null
  const now = st.turn === null || st.turn === undefined ? null : st.teams[st.turn]
  const title = st.end ? `Ni kom ${t.place === 1 ? 'etta' : t.place === 2 ? 'tvåa' : t.place === 3 ? 'trea' : 'på plats ' + t.place}!` : now === t ? 'Er tur!' : 'Titta på TV:n'
  const text = st.end ? 'Gott nytt 2027!' : now === t ? 'Säg till domaren vad ni vill göra.' : now ? `${esc(now.name)} spelar.` : ''
  view.innerHTML = `<div class="centre"><div data-s="prat" data-n="3" data-hold="tjuv">${face(t)}</div><h2 data-s="disco">${title}</h2><p>${text}</p>${t.items.length ? `<div class="bag" data-s="dubblett">${t.items.map(i => `<span>${esc(i)}</span>`).join('')}</div>` : ''}</div>${st.end ? '' : '<button class="swap">Fel lag?</button>'}`
  const b = view.querySelector('.swap')
  if (b) b.onclick = () => { me.team = null; keep(); hello(true); draw() }
}
function button(v) {
  view.onclick = null; view.className = 'full'
  view.innerHTML = `<button class="hit"><b>TRYCK</b><span>${esc(v.title)}</span></button>`
  const b = view.querySelector('.hit')
  b.addEventListener('pointerdown', e => { e.preventDefault(); if (b.classList.contains('down')) return; press(0); b.classList.add('down'); b.innerHTML = '<b>Tryckt</b><span>Titta på TV:n!</span>' })
}
function mime(v) {
  view.onclick = null; view.className = 'full mime'
  view.innerHTML = `<h3>${esc(v.title)}</h3><b>${esc(v.word)}</b><p>Nicka när de gissar rätt, så trycker domaren.</p>`
}
function pump() {
  view.onclick = null; view.className = 'full'
  view.innerHTML = '<button class="hit"><b>PUMPA</b><span>Så fort ni kan</span></button>'
  view.querySelector('.hit').addEventListener('pointerdown', e => { e.preventDefault(); pumps++; if (pumps === 1) flush() })
}
function flush() { if (pumps > sent && viewId && link) { sent = pumps; link.send('h', { k: 'tryck', team: me.team, v: viewId, x: 0, n: pumps, p: random(10) }) } }
function secret(v) {
  view.onclick = null
  view.innerHTML = `<h2>${esc(v.title)}</h2><p>${esc(v.text)}</p><button class="peek"><span class="cover">Håll in för att se</span><span class="truth">${esc(v.truth)}</span></button>`
  const p = view.querySelector('.peek'), hide = () => p.classList.remove('open')
  let told = false
  p.addEventListener('pointerdown', e => { e.preventDefault(); p.classList.add('open'); if (!told) { told = true; press(0) } })
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) p.addEventListener(ev, hide)
  p.addEventListener('contextmenu', e => e.preventDefault())
}

let lock = null
async function awake() { if (lock && !lock.released) return; try { lock = await navigator.wakeLock?.request('screen') } catch {} }
addEventListener('pointerup', awake)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { awake(); hello(true) } })
document.addEventListener('contextmenu', e => e.preventDefault())

function receive(m) {
  if (m.k === 'ack') { if (pending?.p === m.p) pending = null; return }
  if (m.k === 'bild') { if (/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(m.src)) { pics[m.piece + m.color] = m.src; draw() } return }
  if (m.k !== 's' || (st && (m.b < st.b || (m.b === st.b && m.n <= st.n)))) return
  st = m; heard = Date.now(); $('#lost').hidden = true; draw()
}

if (!validRoom(room)) message('Skanna QR-koden på TV:n', 'Den finns på startskärmen och under Mobiler i spelet.')
else if (!possible()) message('Webbläsaren är för gammal', 'Öppna länken i Safari eller Chrome i stället.')
else {
  if (location.hash.slice(1) !== room) history.replaceState(null, '', '#' + room)
  try { localStorage.setItem(LAST, room) } catch {}
  keep(); message('Letar efter TV:n', 'Spelet måste vara öppet på den stora skärmen.')
  link = await openLink(room, 'a', receive, n => { if (n) hello(true) })
  setInterval(() => hello(), 3000)
  setInterval(flush, 120)
  setInterval(() => {
    if (pending && Date.now() - pending.at > 450) { pending.at = Date.now(); link.send('h', pending) }
    if (st) $('#lost').hidden = Date.now() - heard < 7000
  }, 150)
}
