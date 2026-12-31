import qrcode from './vendor/qrcode.js'
import { openLink, newRoom, validRoom, possible } from './lank.js'

const PUBLIC = 'https://robinellgren.github.io/nyar-pa-en-balkong/', ROOM = 'kuppen-rum', LIVE = 11000
const params = new URLSearchParams(location.search), testing = params.has('test')
const boot = Date.now(), phones = new Map(), views = new Map(), done = new Set(), watchers = new Set()
let link = null, hooks = {}, room = '', count = 0, seq = 0, queued = false, silent = false, known = ''

export const enabled = possible() && (!testing || params.has('mobil'))
export const has = id => [...phones.values()].some(p => p.team === id && Date.now() - p.at < LIVE)
export const any = () => [...phones.values()].some(p => p.team !== null && Date.now() - p.at < LIVE)
export const url = () => (location.protocol === 'https:' || testing ? new URL('mobil.html', location.href).href.split(/[?#]/)[0] : PUBLIC + 'mobil.html') + '#' + room
export function qr() {
  const q = qrcode(0, 'M'); q.addData(url()); q.make()
  const n = q.getModuleCount(); let d = ''
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`
  return `<svg class="qr" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="QR-kod till mobilkontrollen"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#150c2e"/></svg>`
}
export const near = () => new Set([...phones.values()].filter(p => p.team !== null && Date.now() - p.at < LIVE).map(p => p.team)).size
export function watch(fn) { watchers.add(fn); return () => watchers.delete(fn) }

export function show(ids, make, press) {
  const mine = ids.map(id => { const v = { ...make(id), id: boot + '-' + ++count }; views.set(id, { v, press }); return [id, v] })
  pulse()
  return {
    close() { for (const [id, v] of mine) if (views.get(id)?.v === v) views.delete(id); pulse() },
  }
}
export function pulse() {
  if (!link || queued) return
  queued = true
  setTimeout(() => { queued = false; cast() }, 12)
}
function cast() {
  if (!link || silent) return
  const s = hooks.state()
  link.send('a', { k: 's', b: boot, n: ++seq, ...s, v: s.teams.map((_, i) => views.get(i)?.v ?? null), live: s.teams.map((_, i) => has(i)) })
}
function roster() {
  const now = JSON.stringify([...phones].filter(([, p]) => Date.now() - p.at < LIVE).map(([id, p]) => [id, p.team]))
  if (now === known) return
  known = now; watchers.forEach(f => f()); pulse()
}
function receive(m) {
  if (silent) return
  if (m.k === 'hej') { phones.set(m.id, { team: Number.isInteger(m.team) ? m.team : null, at: Date.now() }); roster(); if (m.ny) pulse(); return }
  if (m.k === 'namn') { hooks.name?.(m.team, String(m.name).slice(0, 20)); return }
  if (m.k === 'bild') { const src = hooks.portrait(m.piece, m.color); if (src) link.send('a', { k: 'bild', piece: m.piece, color: m.color, src }); return }
  if (document.querySelector('#judge[open]')) return
  if (m.k === 'smyg') { if (m.p && done.has(m.p)) return; done.add(m.p); hooks.sly?.(m.team, m.spot); return }
  if (m.k !== 'tryck') return
  if (!m.n) link.send('a', { k: 'ack', p: m.p })
  if (done.has(m.p)) return
  done.add(m.p)
  const w = views.get(m.team)
  if (w && w.v.id === m.v) w.press?.(m.team, m.x, m.n)
}
export async function start(h) {
  hooks = h
  if (!enabled) return
  try { room = localStorage.getItem(ROOM) ?? '' } catch {}
  if (!validRoom(room)) { room = newRoom(); localStorage.setItem(ROOM, room) }
  link = await openLink(room, 'h', receive, () => { watchers.forEach(f => f()); pulse() })
  const tabs = new BroadcastChannel('kuppen')
  tabs.onmessage = e => { if (e.data > boot && !silent) { silent = true; hooks.silenced?.() } }
  tabs.postMessage(boot)
  setInterval(() => { roster(); cast() }, 2000)
}
export const online = () => !!link?.ready
