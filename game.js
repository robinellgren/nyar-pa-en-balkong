import * as W from './scene.js'
import { NODES, TYPES, ICONS, JUNCTIONS, BOTTLE_SPOTS, NEIGHBOUR, distance } from './board.js'
import { QUESTIONS, STORIES, RED_REASONS, BLUE_REASONS, PITCH, CASES, QUIPS, MIME, decadent } from './content.js'
import { sfx, toggleMute, isMuted } from './sound.js'
import * as phones from './mobiler.js'
import { validRoom } from './lank.js'

if (matchMedia('(pointer:coarse) and (max-width:900px)').matches && !new URLSearchParams(location.search).has('tv')) {
  const last = localStorage.getItem('kuppen-mobil-rum') ?? ''
  if (validRoom(last)) location.replace('mobil.html#' + last)
}

const K = 1000, PRICE = 400 * K, SAVE = 'kuppen-v1'
const COLORS = ['#ff4d6d', '#2b9dff', '#ffc531', '#2fd07f', '#b56bff', '#ff8a3d']
const KEYS = ['Q', 'P', 'V', 'M', 'A', 'L']
const NAMES = ['Lag Skumpa', 'Lag Glitter', 'Lag Bakis', 'Lag Räka', 'Lag Raket', 'Lag Toffel']
const ITEMS = {
  dubbel: { name: 'Dubbeltärning', text: 'Slå två tärningar.', price: 80 * K },
  riggad: { name: 'Riggad tärning', text: 'Välj själv vad du slår.', price: 120 * K },
  tjuv: { name: 'Långa fingrar', text: 'Ta 100 000 kr från valfritt lag.', price: 80 * K },
}
let S = null, lobby = null, sly = null, quiet = {}

addEventListener('keydown', e => { if (document.querySelector('dialog[open]')) e.stopImmediatePropagation() }, true)
const $ = s => document.querySelector(s)
const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const kr = n => n.toLocaleString('sv-SE') + ' kr'
const pick = a => a[Math.floor(Math.random() * a.length)]
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
const icon = (k, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${ICONS[k]}"/></svg>`
const tag = t => `<span class="team" style="--t:${t.color}"><img src="${t.img}" alt="">${esc(t.name)}</span>`
const plain = h => new DOMParser().parseFromString(String(h ?? ''), 'text/html').body.textContent
const others = t => S.teams.filter(x => x !== t)
const doubled = () => S.last > 0
function deal(key, source) {
  S.decks[key] ??= []
  if (!S.decks[key].length) S.decks[key] = shuffle(source.map((_, i) => i))
  return source[S.decks[key].pop()]
}
function save() { localStorage.setItem(SAVE, JSON.stringify({ ...S, teams: S.teams.map(({ img, ...t }) => t) })) }

function panel(html, { tone = '#a04bff', wide } = {}) {
  const el = document.createElement('section')
  el.className = 'panel' + (wide ? ' wide' : '')
  el.style.setProperty('--tone', tone)
  el.innerHTML = html.replace(/(\d) (?=\d{3} kr)/g, '$1\u00a0').replace(/(\d) kr/g, '$1\u00a0kr')
  $('#stage').append(el)
  document.activeElement?.blur()
  sfx.card()
  return el
}
const head = (title, body = '', ic) => `<header>${ic ? `<div class="badge">${icon(ic)}</div>` : ''}<h2>${title}</h2>${body ? `<p>${body}</p>` : ''}</header>`

function ask({ title, body, icon: ic, tone, options = [{ label: 'Fortsätt' }], extra = '', wide, low }) {
  const peek = S.phase === 'turn' && options.length > 1 && !low
  return new Promise(resolve => {
    const btns = options.map((o, i) => `<button data-i="${i}" class="${o.primary || options.length === 1 ? 'go' : ''}" ${o.disabled ? 'disabled' : ''} ${o.color ? `style="--b:${o.color}"` : ''}>${o.html || esc(o.label)}${o.sub ? `<small>${o.sub}</small>` : ''}</button>`).join('')
    const el = panel(head(title, body, ic) + extra + `<div class="buttons ${options.length > 3 ? 'many' : ''}">${btns}</div>${peek ? '<button class="look" data-look>Se hela brädet</button>' : ''}`, { tone, wide })
    if (low) el.classList.add('low')
    let back = null
    const look = () => {
      sfx.click(); document.activeElement?.blur()
      if (back) { back(); back = null } else { const eye = W.lookAtMap(), flag = bottleFlag(); back = () => { eye(); flag() } }
      el.classList.toggle('away', !!back); el.querySelector('[data-look]').textContent = back ? 'Tillbaka till valet' : 'Se hela brädet'
    }
    const done = i => { removeEventListener('keydown', key); sfx.click(); el.remove(); resolve('value' in options[i] ? options[i].value : i) }
    const key = e => {
      if (e.repeat || back) return
      const n = Number(e.key) - 1
      if (options[n] && !options[n].disabled && options.length > 1) done(n)
      if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest?.('input')) { const g = options.findIndex(o => o.primary); if (options.length === 1) done(0); else if (g >= 0 && !options[g].disabled) done(g); e.preventDefault() }
    }
    el.addEventListener('click', e => { if (e.target.closest('[data-look]')) { look(); return } const b = e.target.closest('button[data-i]'); if (b) done(Number(b.dataset.i)) })
    setTimeout(() => addEventListener('keydown', key), 250)
  })
}

function grid({ title, body, icon: ic, tone, teams, options, confirm, extra = '', start }) {
  return new Promise(resolve => {
    const v = teams.map((t, i) => start ? start(t, i) : null)
    const el = panel('', { tone, wide: true })
    const draw = () => {
      el.innerHTML = head(title, body, ic) + extra + '<div class="rows">' + teams.map((t, i) => `<div class="line">${tag(t)}<div class="choices">${options(t, i).map((o, j) => `<button data-r="${i}" data-j="${j}" class="${v[i] === o.value ? 'on' : ''}" ${o.disabled ? 'disabled' : ''}>${o.label}</button>`).join('')}</div></div>`).join('') + `</div><div class="buttons"><button class="go" data-ok ${v.some(x => x === null) ? 'disabled' : ''}>${confirm}</button></div>`
    }
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return
      sfx.click()
      if ('ok' in b.dataset) { el.remove(); resolve(v); return }
      const i = Number(b.dataset.r); v[i] = options(teams[i], i)[Number(b.dataset.j)].value; draw()
    })
    draw()
  })
}

async function countIn(words = ['3', '2', '1', 'Nu!'], ms = 750) {
  const el = document.createElement('div'); el.className = 'count'; $('#stage').append(el)
  for (const w of words) { el.innerHTML = `<b>${w}</b>`; w === words.at(-1) ? sfx.hit() : sfx.tick(); await W.wait(ms) }
  el.remove()
}
async function toast(text, ms = 1500) {
  document.querySelectorAll('.toast').forEach(x => x.remove())
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = text; $('#stage').append(el)
  await W.wait(ms); el.remove()
}
function floater(t, text, cls = '') {
  const el = document.createElement('div'); el.className = 'floater ' + cls; el.textContent = text; document.body.append(el)
  W.tween(1500, k => { const [x, y] = W.project(t.id, 2.6 + k * 1.5); el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; el.style.opacity = k > 0.7 ? (1 - k) / 0.3 : 1 }).then(() => el.remove())
}

function pay(t, amount, quiet) {
  const d = Math.max(-t.cash, Math.round(amount))
  t.cash += d
  if (d) { floater(t, (d > 0 ? '+' : '−') + kr(Math.abs(d)), d > 0 ? 'plus' : 'minus'); if (!quiet) d > 0 ? sfx.coin() : sfx.lose() }
  hud()
  return d
}
const move = (from, to, amount) => { const got = -pay(from, -amount, true); pay(to, got); return got }

const ranked = () => [...S.teams].sort((a, b) => b.bottles - a.bottles || b.cash - a.cash)
function hud() {
  phones.pulse()
  const active = S.phase === 'turn' ? S.teams[S.turn] : null, r = ranked()
  $('#teams').innerHTML = S.teams.map(t => `<div class="card ${t === active ? 'active' : ''}" data-team="${t.id}" style="--t:${t.color}"><img src="${t.img}" alt=""><div><strong>${esc(t.name)}</strong><div class="money">${kr(t.cash)}</div><div class="stuff"><span class="bottles">${icon('bottle')}${t.bottles}</span>${t.items.map(i => `<span class="item" title="${ITEMS[i].name}">${icon(i)}</span>`).join('')}</div></div><b class="key">${KEYS[t.id]}</b><b class="place">${r.findIndex(x => x.bottles === t.bottles && x.cash === t.cash) + 1}</b></div>`).join('')
  if (S.phase === 'finale') { $('#clock').innerHTML = '<strong>00:00</strong><span>Gott nytt 2027!</span>'; return }
  const p = Math.min(0.985, S.played / (S.minutes * 60 * K)), m = Math.floor((p * 240) / 5) * 5, h = 20 + Math.floor(m / 60)
  $('#clock').innerHTML = `<strong>${h}:${String(m % 60).padStart(2, '0')}</strong><span>${S.last ? (S.last === 1 ? 'Sista varvet' : `${S.last} varv kvar`) + ', dubbla pengar' : 'Varv ' + (S.round + 1)}</span><span class="pot">${icon('bank')}Banken ${kr(S.pot)}</span>`
}

function quip(t) {
  document.querySelectorAll('.quip').forEach(q => q.remove())
  const el = document.createElement('div'); el.className = 'quip'; el.textContent = pick(QUIPS[t.piece]); document.body.append(el)
  W.tween(2600, () => { const [x, y] = W.project(t.id, 3); el.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)` }).then(() => el.remove())
  sfx.click()
}

const BLIXT = {
  sedel: { title: 'Ta sedeln!', sub: () => 'Först får 60 000 kr', color: '#2fd07f', ms: 2600, first: true, prop: '<div class="note">500</div>', end: (t, p) => p[0] ? [`${p[0].name} var snabbast`, () => pay(p[0], 60 * K)] : ['Sedeln blåste ut över vattnet'] },
  nota: { title: 'Ta notan!', sub: () => 'Först får betala 60 000 kr', color: '#ff4d6d', ms: 2600, first: true, prop: '<div class="note bill">NOTA</div>', end: (t, p) => p[0] ? [`${p[0].name} tog notan. Så generöst!`, () => { S.pot -= pay(p[0], -60 * K); p[0].klant++ }] : ['Ingen rörde notan. Smart.'] },
  skal: { title: 'Skål!', sub: () => 'Alla trycker. Sist betalar 40 000 kr', color: '#ffc531', ms: 3600, end: (t, p) => { const late = S.teams.filter(x => !p.includes(x)), l = late.length ? late : [p.at(-1)]; return [l.length === S.teams.length ? 'Ingen skålade! Alla betalar' : `${l.map(x => x.name).join(' och ')} skålade sist`, () => l.forEach(x => { S.pot -= pay(x, -40 * K) })] } },
  stilla: { title: 'Rör ingenting!', sub: () => 'Den som trycker betalar 40 000 kr', color: '#b56bff', ms: 2600, end: (t, p) => p.length ? [`${p.map(x => x.name).join(' och ')} kunde inte låta bli`, () => p.forEach(x => { S.pot -= pay(x, -40 * K); x.klant++ })] : ['Imponerande självkontroll'] },
  ficktjuv: { title: 'Ficktjuv!', sub: t => `Först till 80 000 kr från ${esc(t.name)}`, color: '#1c1830', ms: 3000, first: true, end: (t, p) => !p[0] ? ['Tjuven somnade'] : p[0] === t ? [`${t.name} höll i plånboken`] : [`${p[0].name} tog ${t.name}s plånbok`, () => move(t, p[0], 80 * K)] },
}
async function blixt(t, kind) {
  const b = BLIXT[kind ?? deal('blixt', ['sedel', 'nota', 'skal', 'stilla', 'ficktjuv', 'sedel', 'skal', 'nota'])]
  const el = document.createElement('div'); el.className = 'blixt'; el.style.setProperty('--c', b.color)
  el.innerHTML = `<div class="band"><h2>${b.title}</h2><p>${b.sub(t).replace(/(\d) (?=\d{3} kr)/g, '$1\u00a0')}</p></div>${b.prop ?? ''}`
  $('#stage').append(el); document.body.classList.add('strike'); sfx.alarm()
  const pressed = [], press = x => { if (x && !pressed.includes(x)) { pressed.push(x); sfx.hit(); document.querySelector(`[data-team="${x.id}"]`)?.classList.add('hit') } }
  const key = e => { if (!e.repeat) press(S.teams[KEYS.indexOf(e.key.toUpperCase())]) }
  const tap = e => { const c = e.target.closest('[data-team]'); if (c) press(S.teams[c.dataset.team]) }
  addEventListener('keydown', key); $('#teams').addEventListener('pointerdown', tap)
  const far = phones.show(all(), () => ({ kind: 'knapp', title: 'Titta på TV:n!', shake: true }), id => press(S.teams[id]))
  const t0 = W.now(), ms = b.ms * (phones.any() ? 1.5 : 1)
  el.style.setProperty('--ms', ms + 'ms')
  await new Promise(res => { const stop = W.frames(() => { if (W.now() - t0 > ms || (b.first && pressed.length) || pressed.length === S.teams.length) { stop(); res() } }) })
  far.close(); removeEventListener('keydown', key); $('#teams').removeEventListener('pointerdown', tap)
  document.body.classList.remove('strike'); el.remove()
  const [text, act] = b.end(t, pressed)
  hud(); act?.()
  await toast(text, 1700)
}

async function chooseTeam(t, title, body, tone, ic) {
  const list = others(t)
  if (list.length === 1) return list[0]
  return ask({ title, body, tone, icon: ic, options: list.map(o => ({ html: tag(o), sub: kr(o.cash), value: o })) })
}
async function fingers({ title, body, icon: ic, tone, teams, max, labels, extra, confirm = 'Visa resultatet' }) {
  await ask({ title, body, icon: ic, tone, extra, options: [{ label: 'Räkna ner från tre' }] })
  await countIn()
  return grid({ title: 'Vad visade ni?', body: 'Tryck in vad varje lag höll upp.', tone, icon: ic, teams, confirm, options: () => Array.from({ length: max }, (_, i) => ({ label: labels ? labels[i] : i + 1, value: i })) })
}
const results = rows => `<div class="rows">${rows.map(([t, text, d]) => `<div class="line">${tag(t)}<span class="what">${text}</span><b class="${d > 0 ? 'plus' : d < 0 ? 'minus' : ''}">${d ? (d > 0 ? '+' : '−') + kr(Math.abs(d)) : '0 kr'}</b></div>`).join('')}</div>`

async function turn(t) {
  W.follow(t.id); W.settle(t.id); hud()
  $('#stage').dataset.mode = 'dock'
  const act = await dock(t)
  delete $('#stage').dataset.mode
  let steps
  if (act === 'riggad') {
    steps = await ask({ title: 'Riggad tärning', body: 'Vad ska den landa på?', icon: 'riggad', tone: t.color, options: [1, 2, 3, 4, 5, 6].map(n => ({ label: n, value: n })) })
    W.showDice(t.id, 1, t.color); await W.wait(500); sfx.hit(); await W.hitDie(0, steps, t.id)
  } else steps = await roll(t, act === 'dubbel' ? 2 : 1)
  await W.wait(450); W.hideDice()
  await walk(t, steps)
  await land(t)
  t.woozy = act === 'woozy' ? false : t.woozy
  W.settle(t.id)
  await W.wait(500)
}

function dock(t) {
  return new Promise(resolve => {
    const el = document.createElement('div'); el.className = 'dock'; el.style.setProperty('--t', t.color)
    const steps = distance(t.node, S.bottle)
    el.innerHTML = `<div class="who"><img src="${t.img}" alt=""><div><strong>${esc(t.name)}</strong><span>${steps} steg till guldskumpan${t.woozy ? '. Yr, slår högst 3.' : ''}</span></div></div><div class="buttons"><button class="go" data-a="roll">Slå tärningen</button>${[...new Set(t.items)].map(i => `<button data-a="${i}">${icon(i)}<span>${ITEMS[i].name}<small>${ITEMS[i].text}</small></span></button>`).join('')}<button data-a="map">Se hela brädet</button></div>`
    $('#stage').append(el)
    let map = false, shut = false, flag = null
    const act = async a => {
      sfx.click()
      if (a === 'map') { map = !map; if (map) { W.mapView(); flag = bottleFlag() } else { W.follow(t.id); flag?.(); flag = null } el.querySelector('[data-a=map]').textContent = map ? 'Tillbaka' : 'Se hela brädet'; return }
      if (shut) return
      stopKeys(); el.remove()
      if (a !== 'roll') { t.items.splice(t.items.indexOf(a), 1); hud() }
      W.follow(t.id)
      if (a === 'tjuv') {
        const v = await chooseTeam(t, 'Långa fingrar', 'Vems plånbok är närmast?', '#1c1830', 'tjuv')
        const got = move(v, t, 100 * K); sfx.sneak(); await toast(`${t.name} tog ${kr(got)} från ${v.name}`)
        resolve(await dock(t)); return
      }
      resolve(a)
    }
    const rig = e => use(W.spotAt(e.clientX, e.clientY))
    const use = k => {
      if (shut) return
      S.used ??= []
      if (!k) return
      if (k.startsWith('pawn')) { quip(S.teams[k.slice(4)]); return }
      if (S.used.includes(k)) { if (!k.startsWith('ballong')) { W.nudge(k); sfx.click(); toast('Någon har redan varit här', 1500) } return }
      if (!k.startsWith('ballong')) W.nudge(k)
      if (k.startsWith('toffla')) { sfx.click(); toast(pick(['Fel tofflor. Prova en annan färg.', 'De här luktar bara fot', 'Fel storlek. Prova ett annat par.']), 1700); return }
      if (k === 'dj') { W.disco(); sfx.disco(); return }
      S.used.push(k)
      if (k === 'soffa') { pay(t, 30 * K); toast(`${t.name} hittade 30 000 kr och en gammal räka i soffan`, 2200); return }
      if (k.startsWith('ballong')) {
        const n = Number(k.slice(7)); S.lucky ??= shuffle([...Array(W.CLUSTERS).keys()]).slice(0, 2)
        W.popBunch(k); sfx.pop()
        if (n === S.lucky[0]) { pay(t, 100 * K); toast(`Det låg 100 000 kr i en ballong! ${t.name} jublar.`, 2400) }
        else if (n === S.lucky[1]) toast(`Helium! ${t.name} måste prata med pipig röst till sin nästa tur.`, 3200)
        else toast(pick(['Bara luft', 'Bara luft. Värden såg det där.', 'Pang. Grannen ringer störningsjouren.']), 1800)
        return
      }
      if (k === 'kyl') { pay(t, 50 * K); toast(`${t.name} hittade 50 000 kr i kylen`); return }
      if (k === 'torn') { W.topple(); sfx.crash(); S.pot -= pay(t, -50 * K, true); hud(); toast(`${t.name} rörde champagnetornet. Det kostar 50 000 kr.`, 2000); return }
      if (k === 'jackor') { if (t.items.length < 3) { const i = pick(Object.keys(ITEMS)); t.items.push(i); hud(); sfx.coin(); el.remove(); stopKeys(); resolve(dock(t)); toast(`${ITEMS[i].name} låg i en jackficka`) } else toast('Dina egna fickor är redan fulla'); return }
      const victim = k === 'etta' ? S.teams[(S.turn + 1) % S.teams.length] : t
      victim.fix = k; sfx.disco(); feel()
    }
    const feel = () => { const s = el.querySelector('.who span'); s.textContent = 'Något hände med tärningen…'; s.classList.add('felt') }
    const hover = e => { $('#world').style.cursor = W.spotAt(e.clientX, e.clientY) ? 'pointer' : '' }
    $('#world').addEventListener('pointermove', hover)
    const stopKeys = () => { shut = true; sly = null; flag?.(); $('#world').removeEventListener('pointermove', hover); $('#world').style.cursor = ''; removeEventListener('keydown', key); $('#world').removeEventListener('pointerdown', rig) }
    $('#world').addEventListener('pointerdown', rig)
    sly = (id, k) => { if (id === t.id && ['sexa', 'etta', 'flaska'].includes(k)) use(k) }
    const key = e => { if (!e.repeat && (e.key === ' ' || e.key === 'Enter') && !document.querySelector('dialog[open]')) { e.preventDefault(); act('roll') } }
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (b) act(b.dataset.a) })
    setTimeout(() => el.isConnected && addEventListener('keydown', key), 200)
  })
}

function rigged(t, count) {
  const k = t.fix; delete t.fix
  if (!k) return null
  if (k === 'etta') return [1, 1]
  const d = distance(t.node, S.bottle)
  if (k === 'sexa' || d < count || d > 6 * count) return [6, 6]
  const first = count === 1 ? d : Math.min(6, d - 1)
  return [first, d - first]
}
async function roll(t, count) {
  W.showDice(t.id, count, t.color)
  let sum = 0
  const fixed = rigged(t, count)
  for (let i = 0; i < count; i++) {
    await W.wait(650)
    const v = fixed?.[i] ?? 1 + Math.floor(Math.random() * (t.woozy ? 3 : 6))
    sum += v; sfx.hit(); await W.hitDie(i, v, t.id)
  }
  t.woozy = false
  return sum
}

async function walk(t, steps) {
  const counter = document.createElement('div'); counter.className = 'steps'; counter.style.setProperty('--t', t.color); document.body.append(counter)
  const stop = W.frames(() => { const [x, y] = W.project(t.id, 3.1); counter.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; counter.textContent = steps || '' })
  let i = 0
  const strike = Math.random() < 0.55 ? 1 + Math.floor(Math.random() * steps) : 0
  while (steps > 0) {
    let to = NODES[t.node].next[0]
    const j = JUNCTIONS[t.node]
    if (j) to = await fork(t, j, steps)
    if (strike === steps) await blixt(t)
    sfx.hop(i++)
    await W.hop(t.id, to)
    t.node = to; steps--
    const type = NODES[to].type
    if (type === 'start') { pay(t, 100 * K); await toast('Nyårspeng i hallen!', 1000) }
    if (type === 'bank' && steps) { const d = -pay(t, -50 * K); S.pot += d; hud(); if (d) await toast('Banken tar 50 000 kr i avgift', 1000) }
    if (type === 'bar') await bar(t)
    if (to === S.bottle) await buyBottle(t)
  }
  stop(); counter.remove()
}

function bottleFlag() {
  const flag = document.createElement('div'); flag.className = 'flag'; flag.textContent = 'Guldskumpan'; document.body.append(flag)
  const vault = document.createElement('div'); vault.className = 'flag vault'; vault.textContent = `Banken: ${kr(S.pot)}`; document.body.append(vault)
  const node = NODES.findIndex(n => n.type === 'bank'), put = (el, [x, y], dx) => { el.style.transform = `translate(${x}px,${y}px) translate(${dx},-50%)` }
  const stop = W.frames(() => { const b = W.projectNode(S.bottle, 4.6), v = W.projectNode(node, 0.4); put(flag, b, '-50%'); put(vault, [v[0], v[1] - 58], b[0] > v[0] ? '-88%' : '-12%') })
  return () => { stop(); flag.remove(); vault.remove() }
}
const ROUTES = ['#ff7fbd', '#5fe0ff']
async function fork(t, j, steps) {
  const next = NODES[t.node].next
  const lines = next.map(n => { const l = []; for (let k = 0; k < 20; k++) { l.push(n); n = NODES[n].next[0] } return l })
  const paths = lines.map((l, i) => { const end = l.findIndex(n => lines[1 - i].includes(n)); return end < 0 ? l : l.slice(0, end) })
  const goal = lines.map(l => l[steps - 1])
  const marks = paths.flatMap((l, i) => (l.includes(goal[i]) ? l : [...l, goal[i]]).map(n => {
    const el = document.createElement('div'); el.className = n === goal[i] ? 'route goal' : 'route'; el.style.setProperty('--b', ROUTES[i]); document.body.append(el)
    return [el, n]
  }))
  const flag = bottleFlag()
  const at = (el, [x, y]) => { el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)` }
  const stop = W.frames(() => { marks.forEach(([el, n]) => at(el, W.projectNode(n))) })
  W.mapView(true)
  const to = await ask({ title: j.title, body: `${esc(t.name)} har ${steps} steg kvar.`, tone: t.color, low: true, options: next.map((n, i) => ({ label: j.names[n], sub: `Ni hamnar på ${TYPES[NODES[goal[i]].type].name}. ${distance(n, S.bottle) + 1} steg till guldskumpan.`, value: n, color: ROUTES[i] })) })
  stop(); marks.forEach(([el]) => el.remove()); flag()
  W.follow(t.id); await W.wait(450)
  return to
}

async function bar(t) {
  if (t.items.length >= 3 || t.cash < 80 * K) return
  const v = await ask({ title: 'Baren', body: `Du har ${kr(t.cash)}. Vad får det lov att vara?`, icon: 'bar', tone: '#ff7fb6', options: [...Object.entries(ITEMS).map(([k, i]) => ({ html: `${icon(k)}<span>${i.name}</span>`, sub: `${i.text} ${kr(i.price)}`, value: k, disabled: t.cash < i.price })), { label: 'Inget, tack', value: null, primary: true }] })
  if (v) { pay(t, -ITEMS[v].price, true); t.items.push(v); sfx.coin(); hud() }
}

function banner(text) {
  document.querySelectorAll('.ruling').forEach(x => x.remove())
  const el = document.createElement('div'); el.className = 'ruling'; el.textContent = text
  document.body.append(el); setTimeout(() => el.remove(), 3500)
}
function rested(key, ms) { const ok = Date.now() - (quiet[key] ?? 0) > ms; if (ok) quiet[key] = Date.now(); return ok }
function pocket(id, k) {
  const t = S?.teams[id]
  if (!t || S.phase !== 'turn') return
  const used = S.used ??= []
  const once = key => !used.includes(key) && !!used.push(key)
  if (k === 'prat') { if (rested('prat' + id, 7000)) quip(t); return }
  if (k === 'disco') { if (rested('disco', 25000)) { W.disco(); sfx.disco() } return }
  if (k === 'skumpa') {
    if (once('skumpa')) { used.push('pant' + id); t.bottles++; hud(); sfx.big(); W.cheer(id); W.fireworks(1); banner(`${t.name} hittade en guldskumpa i mobilen!`); setTimeout(() => W.fireworks(0), 3000) }
    else if (once('pant' + id)) { pay(t, K); banner(`${t.name} hittade en tom flaska. Pant: 1 000 kr.`) }
    return
  }
  if (k === 'tjuv') {
    if (!once('tjuv' + id)) return
    const v = [...others(t)].sort((a, b) => b.cash - a.cash)[0], got = Math.min(50 * K, v.cash)
    v.cash -= got; t.cash += got; hud(); sfx.sneak(); banner(`Någon snodde ${kr(got)} från ${v.name}. Vem?`); return
  }
  if (k === 'dubblett') {
    if (!t.items.length || t.items.length >= 3 || !once('dubblett')) return
    t.items.push(t.items.at(-1)); hud(); sfx.coin(); banner(`${t.name} kopierade en fuskgrej`); return
  }
  sly?.(id, k)
}

async function buyBottle(t) {
  W.focusNode(t.node)
  if (t.cash < PRICE) { await toast(`Guldskumpan kostar ${kr(PRICE)}. Du har ${kr(t.cash)}.`, 1900); W.follow(t.id); return }
  const yes = await ask({ title: 'Köp guldskumpan?', body: `Den kostar ${kr(PRICE)} och du har ${kr(t.cash)}. Flest guldskumpor vinner kvällen.`, icon: 'bottle', tone: '#ffc531', options: [{ label: 'Köp', value: true, primary: true }, { label: 'Nej', value: false }] })
  if (yes) {
    pay(t, -PRICE, true); t.bottles++; hud(); sfx.big(); W.fireworks(1)
    floater(t, 'Guldskumpa!', 'plus'); await W.cheer(t.id); await W.cheer(t.id)
    await moveBottle(); W.fireworks(0)
  }
  W.follow(t.id)
}
async function moveBottle() {
  S.bottle = pick(BOTTLE_SPOTS.filter(n => n !== S.bottle && !S.teams.some(t => distance(t.node, n) < 3)).concat(BOTTLE_SPOTS.filter(n => n !== S.bottle)).slice(0, 5))
  await W.placeBottle(S.bottle, true)
  await toast('Guldskumpan har flyttat', 1500)
}

async function land(t) {
  const type = NODES[t.node].type
  if (type === 'blue') { const why = deal('blue', BLUE_REASONS); pay(t, 50 * K * (doubled() ? 2 : 1)); await toast(why, 1500) }
  if (type === 'red') { const why = deal('red', RED_REASONS); const d = pay(t, -50 * K * (doubled() ? 2 : 1)); S.pot -= d; t.klant++; hud(); W.sulk(t.id); await toast(why, 1700) }
  if (type === 'bank') await bank(t)
  if (type === 'chans') await chance(t)
  if (type === 'kasino') await casino(t)
  if (type === 'charad') await charades(t)
  if (type === 'kupp') await heist(t)
  if (type === 'ljug') { S.ljug++; S.ljug % 2 ? await suitcase(t) : await story(t) }
}

async function bank(t) {
  const p = S.pot
  if (p) { S.pot = 0; pay(t, p); sfx.big(); W.cheer(t.id) }
  await ask({ title: p ? 'Banken är din!' : 'Valvet är tomt', body: p ? `${esc(t.name)} tömmer valvet på ${kr(p)}.` : 'Någon hann före. Bättre lycka nästa gång.', icon: 'bank', tone: '#ffc531' })
}

async function suitcase(t) {
  let roll = Math.random() * CASES.reduce((s, c) => s + c.w, 0)
  const c = CASES.find(x => (roll -= x.w) < 0) ?? CASES[0], good = c.bottle || c.cash > 0
  await secret(t, 'Du hittade en väska', c.label, `${esc(t.name)} kikar i smyg. Sedan försöker ni lura ett annat lag att köpa den, eller att låta bli.`)
  const v = await chooseTeam(t, 'Vem vill ni lura?', `${esc(t.name)} väljer ett lag som får köpa väskan för 150 000 kr utan att veta vad som ligger i.`, '#a04bff', 'ljug')
  const price = Math.min(150 * K, v.cash)
  const buy = await ask({ title: 'Sälj in väskan', body: `${esc(t.name)} berättar vad som finns i väskan. ${esc(v.name)} får ställa frågor och bestämmer sedan. ${pick(PITCH)}`, icon: 'ljug', tone: '#a04bff', extra: '<div class="facts two"><div><b>Vill man ha</b>sedlar, finsprit eller en guldskumpa</div><div><b>Vill man slippa</b>tofflor, smutstvätt, dynamit eller polisen</div></div>', options: [{ html: `${esc(v.name)} köper`, sub: kr(price), value: true }, { html: `${esc(v.name)} nobbar`, sub: `${esc(t.name)} behåller väskan`, value: false }] })
  await countIn(['Öppna…', c.shout], 1100)
  good ? sfx.win() : c.cash ? sfx.bang() : sfx.lose()
  const owner = buy ? v : t
  if (buy) { move(v, t, price); await W.wait(700) }
  if (c.bottle) { owner.bottles++; floater(owner, 'Guldskumpa!', 'plus') }
  else if (c.cash) { const d = pay(owner, c.cash * K, true); if (d < 0) S.pot -= d }
  if (buy && !good) t.bluff++
  hud()
  await ask({ title: buy ? (good ? 'Vilket klipp!' : 'Lurad!') : good ? 'Den skulle ni ha köpt!' : 'Genomskådad!', body: buy ? `${esc(v.name)} betalade ${kr(price)} och fick ${c.name}.` : `${esc(t.name)} sitter kvar med ${c.name}.`, icon: 'ljug', tone: good === buy ? '#2fbf71' : '#f2384a', extra: results([[owner, c.shout.replace('!', ''), (c.cash || 0) * K]]) })
}

function secret(t, title, text, intro) {
  return new Promise(resolve => {
    let over = false
    const end = () => { if (over) return; over = true; far.close(); sfx.click(); el.remove(); resolve() }
    const el = panel('')
    const far = phones.show([t.id], () => ({ kind: 'smyg', title, text: plain(intro), truth: text, shake: true }), () => { const b = el.querySelector('[data-seen]'); if (b) b.disabled = false })
    const here = () => {
      far.close()
      el.innerHTML = head(title, `${intro} Alla andra tittar bort!`, 'ljug') + `<button class="peek"><span class="cover">Håll in för att se</span><span class="truth">${text}</span></button><div class="buttons"><button class="go" disabled>Jag har sett</button></div>`
      const p = el.querySelector('.peek'), ok = el.querySelector('.go')
      const hide = () => p.classList.remove('open')
      p.addEventListener('pointerdown', e => { e.preventDefault(); p.classList.add('open'); ok.disabled = false })
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) p.addEventListener(ev, hide)
      p.addEventListener('contextmenu', e => e.preventDefault())
      ok.addEventListener('click', end)
    }
    if (!phones.has(t.id)) { here(); return }
    el.innerHTML = head(title, `${intro} Kolla mobilen, ${esc(t.name)}.`, 'ljug') + '<div class="buttons"><button class="go" data-seen disabled>De har sett</button><button data-here>Visa här i stället</button></div>'
    el.querySelector('[data-seen]').addEventListener('click', end)
    el.querySelector('[data-here]').addEventListener('click', here)
  })
}

async function story(t) {
  const topic = deal('story', STORIES), lie = Math.random() < 0.5
  await secret(t, 'Sanning eller lögn', lie ? 'Du ska LJUGA. Hitta på allt.' : 'Du ska säga SANNINGEN.', `${esc(t.name)} ska strax berätta om ${topic}. Här står det i smyg om ni ska ljuga eller tala sanning.`)
  const list = others(t)
  const votes = await grid({ title: `Berätta om ${topic}`, body: `${esc(t.name)} har ungefär 30 sekunder. Sedan röstar de andra samtidigt: tumme upp för sant, tumme ner för lögn.`, icon: 'ljug', tone: '#a04bff', teams: list, confirm: 'Avslöja', options: () => [{ label: 'Sant', value: false }, { label: 'Lögn', value: true }] })
  await countIn(['Det var…', lie ? 'Lögn!' : 'Sant!'], 1100)
  const rows = []
  let earned = 0
  list.forEach((o, i) => { if (votes[i] === lie) rows.push([o, 'Genomskådade', pay(o, 60 * K, true)]); else { const d = move(o, t, 60 * K); earned += d; t.bluff++; rows.push([o, 'Gick på det', -d]) } })
  rows.push([t, earned ? 'Lurade ' + rows.filter(r => r[2] <= 0).length : 'Lurade ingen', earned])
  hud(); earned ? sfx.win() : sfx.lose()
  await ask({ title: lie ? 'Rent ljug!' : 'Det var faktiskt sant!', body: earned ? 'Den som gick på det betalar.' : 'Alla såg rakt igenom.', icon: 'ljug', tone: '#a04bff', extra: results(rows) })
}

async function charades(t) {
  const each = 40 * K * (doubled() ? 2 : 1), limit = 45, max = 10, far = phones.has(t.id)
  await ask({ title: 'Charader!', body: `En i ${esc(t.name)} mimar, resten av laget gissar. ${far ? 'Mimaren håller lagets mobil, där står ordet.' : 'Mimaren tittar på TV:n. Gissarna står med ryggen mot den.'} Ni har ${limit} sekunder och varje rätt ger ${kr(each)}. Är ni ensamma i laget får alla andra gissa åt er.`, icon: 'charad', tone: '#ff8a3d', options: [{ label: 'Starta klockan' }] })
  await countIn(['3', '2', '1', 'Mima!'])
  const right = []
  let word, card, here = !far, live = true, left = limit
  const el = panel(`<div class="pot-big">${limit}</div><button class="word"></button><p class="got"></p><div class="buttons"><button class="go" data-w="ok">Rätt</button><button data-w="skip">Hoppa över</button></div>`, { tone: '#ff8a3d' })
  const face = () => { el.querySelector('.word').textContent = here ? word : 'Ordet står på mobilen. Visa det här i stället'; el.querySelector('.word').classList.toggle('shown', here) }
  const next = () => { card?.close(); word = deal('mime', MIME); card = phones.show([t.id], () => ({ kind: 'ord', title: 'Mima det här', word, shake: true })); face() }
  const act = ok => {
    if (!live) return
    if (ok) { right.push(word); sfx.coin(); el.querySelector('.got').textContent = `${right.length} rätt. Senast: ${word}` } else sfx.click()
    if (right.length === max) { left = 0; return }
    next()
  }
  const key = e => { if (e.repeat) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(true) } if (e.key === 'ArrowRight') act(false) }
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; b.blur(); if (b.dataset.w) act(b.dataset.w === 'ok'); else if (!here) { here = true; face() } })
  addEventListener('keydown', key); next()
  const t0 = W.now()
  await new Promise(res => { const stop = W.frames(() => {
    const now = left && Math.max(0, Math.ceil(limit - (W.now() - t0) / 1000))
    if (now !== left && now <= 5 && now) sfx.tick()
    left = now; el.querySelector('.pot-big').textContent = now
    if (!now) { stop(); res() }
  }) })
  live = false; removeEventListener('keydown', key); card.close(); sfx.pop(); el.remove()
  const won = right.length * each
  if (won) { pay(t, won, true); sfx.win(); W.cheer(t.id) } else { t.klant++; sfx.lose(); W.sulk(t.id) }
  await ask({ title: right.length ? `${right.length} rätt!` : 'Ingen fattade något', body: right.length ? right.map(esc).join(', ') + '.' : `Ordet var ${esc(word)}.`, icon: 'charad', tone: right.length ? '#2fbf71' : '#f2384a', extra: results([[t, 'Charader', won]]) })
}

async function heist(t) {
  sfx.sneak()
  const v = await chooseTeam(t, 'Vem ska rånas?', 'Ni planerar en kupp mot ett annat lag.', '#1c1830', 'kupp')
  const plan = await ask({ title: 'Välj plan', body: `${esc(v.name)} har ${kr(v.cash)} och gömmer pengarna i ett av skåpen. Du ska välja ett annat skåp än det vakten står vid.`, icon: 'kupp', tone: '#1c1830', options: [{ label: 'Smyg in', sub: 'Tre skåp, 100 000 kr', value: [3, 100 * K] }, { label: 'Spräng dörren', sub: 'Två skåp, 250 000 kr', value: [2, 250 * K] }] })
  const [n, loot] = plan
  const f = await fingers({ title: 'Upp med fingrarna', body: `Båda lagen håller upp ${n === 3 ? 'ett, två eller tre' : 'ett eller två'} fingrar på tre. Samma antal betyder att vakten tar dig. Olika antal betyder att pengarna är dina.`, icon: 'kupp', tone: '#1c1830', teams: [t, v], max: n, confirm: 'Öppna skåpet' })
  if (f[0] === f[1]) { const d = move(t, v, 75 * K); t.klant++; sfx.lose(); W.sulk(t.id); await ask({ title: 'Larmet går!', body: `${esc(t.name)} åker fast och betalar ${kr(d)} till ${esc(v.name)}.`, icon: 'kupp', tone: '#f2384a' }) }
  else { const d = move(v, t, loot); sfx.win(); W.cheer(t.id); await ask({ title: 'Kuppen lyckades!', body: `${esc(t.name)} kommer undan med ${kr(d)} från ${esc(v.name)}.`, icon: 'kupp', tone: '#2fbf71' }) }
}

async function casino(t) {
  if (!t.cash) { await toast('Kasinot släpper inte in dig utan pengar'); return }
  const dealer = pick(others(t)), bets = [50 * K, 100 * K, 200 * K].filter(b => b < t.cash)
  const bet = await ask({ title: 'Falsk dealer', body: `${esc(dealer.name)} delar ut korten och vet vilket som är rött. Hittar ni det vinner ni dubbelt. Annars får ${esc(dealer.name)} er insats. Vad satsar ni?`, icon: 'kasino', tone: '#0f7a5a', options: [...bets.map(b => ({ label: kr(b), value: b })), ...(t.cash <= 400 * K ? [{ label: 'Allt', sub: kr(t.cash), value: t.cash }] : []), { label: 'Stå över', value: 0 }] })
  if (!bet) return
  const red = Math.floor(Math.random() * 2), side = ['vänster', 'höger']
  await secret(dealer, 'Dealern tittar', `Det röda kortet ligger till ${side[red].toUpperCase()}`, `Bara ${esc(dealer.name)} får se var det röda kortet ligger.`)
  const backs = '<div class="deal"><div class="cardface back"></div><div class="cardface back"></div></div>'
  const g = await ask({ title: 'Vilket kort är rött?', body: `${esc(dealer.name)} måste säga vilket kort ni ska ta. Det kan vara sant. Fråga ut dem och titta dem i ögonen.`, icon: 'kasino', tone: '#0f7a5a', extra: backs, options: [{ label: 'Vänster', value: 0 }, { label: 'Höger', value: 1 }] })
  await countIn(['Kortet är…', g === red ? 'Rött!' : 'Svart!'], 1100)
  if (g === red) { pay(t, bet); sfx.win(); W.cheer(t.id); await ask({ title: 'Ni läste dealern!', body: `${esc(t.name)} vinner ${kr(bet)}.`, icon: 'kasino', tone: '#2fbf71' }) }
  else { const d = move(t, dealer, bet); t.klant++; dealer.bluff++; hud(); sfx.lose(); W.sulk(t.id); await ask({ title: 'Lurad av dealern!', body: `${esc(dealer.name)} tar hela insatsen på ${kr(d)}.`, icon: 'kasino', tone: '#f2384a' }) }
}

const CARDS = [
  { t: 'Lite liten balkong, va?', b: 'Du klagar på balkongen. Värden bötfäller dig 100 000 kr.', f: t => { S.pot -= pay(t, -100 * K); t.klant++ } },
  { t: 'Du tog fel tofflor', b: 'Alla andra kräver 40 000 kr var för att få tillbaka sina.', f: t => { others(t).forEach(o => move(t, o, 40 * K)); t.klant++ } },
  { t: 'Du fyller år vid midnatt', b: 'Säger du. Alla ger dig 50 000 kr.', f: t => others(t).forEach(o => move(o, t, 50 * K)) },
  { t: 'Polisen knackar på', b: 'På tre pekar alla på det lag som ser mest skyldigt ut. Flest fingrar ger 100 000 kr i böter till banken.', f: async () => { await countIn(); const v = await ask({ title: 'Vilka fick flest fingrar?', icon: 'chans', tone: '#2fbf71', options: S.teams.map(o => ({ html: tag(o), value: o })) }); S.pot -= pay(v, -100 * K); v.klant++ } },
  { t: 'Robin Hood på balkongen', b: 'Det rikaste laget ger 100 000 kr till det fattigaste.', f: () => { const l = [...S.teams].sort((a, b) => b.cash - a.cash); move(l[0], l.at(-1), 100 * K) } },
  { t: 'För mycket bubbel', b: 'Du är yr. Nästa slag blir högst 3.', f: t => { t.woozy = true } },
  { t: 'Guldskumpan rullar iväg', b: 'Den stod visst inte så stadigt.', f: async t => { await moveBottle(); W.follow(t.id) } },
  { t: 'Bartendern gillar dig', b: 'Du får en fuskgrej gratis.', f: t => { if (t.items.length < 3) t.items.push(pick(Object.keys(ITEMS))) } },
  { t: 'Alla skålar!', b: 'Alla upp med glasen. Laget som sist får upp sitt betalar 60 000 kr till dig.', f: async t => { const v = await chooseTeam(t, 'Vilka var sist?', '', '#2fbf71', 'chans'); move(v, t, 60 * K) } },
  { t: 'Genväg på dansgolvet', b: 'Du dansar fram tills det bara är tre steg kvar till guldskumpan.', f: async t => { const o = NODES.filter(n => distance(n.id, S.bottle) === 3); t.node = pick(o).id; await W.teleport(t.id, t.node) } },
  { t: 'Förväxlingen', b: 'Du byter plats med ett annat lag.', f: async t => { const v = pick(others(t)), a = t.node; t.node = v.node; v.node = a; await Promise.all([W.teleport(t.id, t.node), W.teleport(v.id, v.node)]) } },
  { t: 'Efterfest hos grannen', b: 'Du smiter över till grannens kasino.', f: async t => { t.node = NEIGHBOUR + 1; await W.teleport(t.id, t.node); await casino(t) } },
  { t: 'Någon har rökt inne', b: 'Peka ut ett lag. De får tio sekunder på sig att neka.', f: async t => { const v = await chooseTeam(t, 'Vilka har rökt inne?', '', '#2fbf71', 'chans'); const ok = await ask({ title: 'Tror ni på dem?', body: `${esc(v.name)} nekar i tio sekunder. Rummet avgör.`, icon: 'ljug', tone: '#a04bff', options: [{ label: 'Oskyldiga', sub: `${esc(t.name)} betalar 80 000 kr`, value: true }, { label: 'Skyldiga', sub: `${esc(v.name)} betalar 80 000 kr`, value: false }] }); ok ? move(t, v, 80 * K) : move(v, t, 80 * K) } },
]
async function chance(t) {
  const c = deal('cards', CARDS)
  await ask({ title: c.t, body: c.b, icon: 'chans', tone: '#2fbf71' })
  await c.f(t); hud()
  await W.wait(500)
}

function prizes(order, list = [200, 100]) {
  const cash = S.teams.length > 2 ? list : [list[0]]
  return S.teams.map(t => { const p = order.get(t); return p === undefined ? 0 : (cash[p] || 0) * K })
}
async function payout(title, wins, texts, tone) {
  wins.some(w => w > 0) ? sfx.win() : sfx.lose()
  const real = S.teams.map((t, i) => { const d = Math.max(-t.cash, wins[i]); t.cash += d; return d })
  hud()
  await ask({ title, tone, extra: results(S.teams.map((t, i) => [t, texts[i], real[i]]).sort((a, b) => b[2] - a[2])), options: [{ label: 'Vidare' }] })
}

function pads(ids, press, kind = 'knapp') {
  const html = `<div class="pads">${ids.map(i => `<button class="pad" data-p="${i}" style="--t:${S.teams[i].color}"><img src="${S.teams[i].img}" alt=""><b>${KEYS[i]}</b><span>${esc(S.teams[i].name)}</span></button>`).join('')}</div>`
  return {
    html,
    bind(el) {
      const go = i => { const b = el.querySelector(`[data-p="${i}"]`); if (b && !b.disabled) press(i, b) }
      const key = e => { if (e.repeat) return; const i = KEYS.indexOf(e.key.toUpperCase()); if (ids.includes(i)) { e.preventDefault(); go(i) } }
      el.addEventListener('pointerdown', e => { const b = e.target.closest('.pad'); if (b) go(Number(b.dataset.p)) })
      addEventListener('keydown', key)
      const last = {}
      const far = phones.show(ids, () => ({ kind, title: 'Titta på TV:n!' }), (i, x, n) => {
        if (kind === 'knapp') { go(i); return }
        const add = Math.min(12, Math.max(0, n - (last[i] ?? 0))); last[i] = Math.max(last[i] ?? 0, n)
        for (let k = 0; k < add; k++) go(i)
      })
      return () => { far.close(); removeEventListener('keydown', key) }
    },
  }
}
function all() { return S.teams.map((_, i) => i) }

const GAMES = {
  korken: {
    name: 'Korken', tone: '#ffc531', text: 'Potten växer så länge korken sitter kvar. Tryck på er knapp för att ta pengarna. De som är kvar när korken smäller får ingenting.', keys: true,
    async play() {
      const out = S.teams.map(() => null), pop = 2500 + 11500 * Math.random() ** 1.25
      let value = 0, live = true
      const p = pads(all(), (i, b) => { if (!live) return; out[i] = value; b.disabled = true; b.querySelector('span').textContent = kr(value); sfx.coin() })
      const el = panel(`<div class="pot-big">0 kr</div><div class="cork"><svg viewBox="0 0 120 230"><g class="stop"><rect x="46" y="4" width="28" height="30" rx="7" fill="#d9a066"/><rect x="42" y="26" width="36" height="14" rx="6" fill="#ffc531"/></g><path d="M48 40h24v44c0 20 26 26 26 58v70a14 14 0 0 1-14 14H36a14 14 0 0 1-14-14v-70c0-32 26-38 26-58z" fill="#2f7a4b"/><rect x="22" y="138" width="76" height="52" fill="#fff7ef"/><path d="M60 146l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z" fill="#ffc531"/></svg></div>` + p.html, { tone: this.tone, wide: true })
      const off = p.bind(el), big = el.querySelector('.pot-big'), svg = el.querySelector('.cork'), t0 = W.now()
      await new Promise(res => { const stop = W.frames(() => {
        const t = W.now() - t0; value = Math.floor((t / 1000) * 4) * 10 * K; big.textContent = kr(value)
        const s = Math.min(1, t / 11000); svg.style.transform = `rotate(${Math.sin(t / 34) * s * 9}deg) scale(${1 + s * 0.16})`
        if (t > pop || out.every(o => o !== null)) { stop(); live = false; res() }
      }) })
      off(); const popped = out.some(o => o === null)
      if (popped) { sfx.pop(); el.classList.add('popped'); big.textContent = 'POFF!' }
      await W.wait(1300); el.remove()
      await payout(popped ? 'Där for korken!' : 'Alla hann undan', out.map(o => o || 0), out.map(o => o === null ? 'Satt kvar för länge' : 'Hoppade av i tid'), this.tone)
    },
  },
  allin: {
    name: 'All in', tone: '#2b8cff', text: 'Ni får veta ämnet och satsar egna pengar. Sedan kommer frågan. Rätt svar ger tillbaka dubbelt. Fel svar går till banken.',
    async play() {
      const [q, opts, right, why, cat] = deal('questions', QUESTIONS)
      const bets = await grid({ title: `Ämne: ${cat}`, body: 'Hur mycket vågar ni satsa?', icon: 'bank', tone: this.tone, teams: S.teams, confirm: 'Lås satsningarna', start: () => 0, options: t => [...[0, 50, 100, 200].map(b => ({ label: b ? b + ' 000' : 'Inget', value: b * K, disabled: b * K > t.cash })), { label: 'Allt', value: t.cash || -1, disabled: !t.cash }] })
      const list = `<ol class="answers">${opts.map(o => `<li>${o}</li>`).join('')}</ol>`
      const a = await fingers({ title: q, body: 'Prata ihop er tyst. Håll upp ett till fyra fingrar på tre.', tone: this.tone, teams: S.teams, max: 4, extra: list, confirm: 'Visa rätt svar' })
      await countIn(['Rätt svar är…', String(right + 1)], 1200)
      const w = a.map((x, i) => (x === right ? bets[i] : -bets[i])); w.forEach(x => { if (x < 0) S.pot -= x })
      await payout(opts[right], w, a.map(x => (x === right ? 'Rätt' : 'Svarade ' + esc(opts[x]))), this.tone)
      await toast(why, 2200)
    },
  },
  dela: {
    name: 'Dela eller stjäl', tone: '#a04bff', text: '', intro: () => `Potten är ${kr(100 * K * S.teams.length)}. Om alla delar får alla lika mycket. En ensam tjuv tar allt. Är tjuvarna fler går potten till dem som delade.`,
    async play() {
      const pot = 100 * K * S.teams.length
      await ask({ title: 'Först får ni förhandla', body: 'Lova vad ni vill i 30 sekunder. Ljug gärna. Sedan visar alla samtidigt: öppen hand delar, knuten näve stjäl.', icon: 'ljug', tone: this.tone, options: [{ label: 'Räkna ner från tre' }] })
      await countIn()
      const v = await grid({ title: 'Vad visade ni?', tone: this.tone, icon: 'ljug', teams: S.teams, confirm: 'Visa resultatet', options: () => [{ label: 'Dela', value: 0 }, { label: 'Stjäl', value: 1 }] })
      const thieves = v.filter(Boolean).length, nice = v.length - thieves, share = x => Math.round(x / 10 / K) * 10 * K
      const w = v.map(x => (!thieves ? pot / v.length : thieves === 1 ? (x ? pot : 0) : x ? 0 : share(pot / nice)))
      if (thieves === 1) S.teams[v.indexOf(1)].bluff += 1
      await payout(!thieves ? 'Så fint av er' : thieves === 1 ? 'En tjuv ibland oss!' : nice ? 'Tjuvarna tog varandra' : 'Alla stal, ingen vann', w, v.map(x => (x ? 'Stal' : 'Delade')), this.tone)
    },
  },
  smallaren: {
    name: 'Guldregn', tone: '#ff4fa3', text: 'Vänta på det guldiga fyrverkeriet. Då gäller det att trycka först. Trycker ni på fel färg förlorar ni 50 000 kr och är ute.', keys: true,
    async play() {
      const order = new Map(), early = new Set(); let gold = false, t0 = 0; const times = []
      const p = pads(all(), (i, b) => { b.disabled = true; const t = S.teams[i]; if (!gold) { early.add(t); b.querySelector('span').textContent = 'För tidigt!'; sfx.lose() } else { order.set(t, order.size); times[i] = W.now() - t0; b.querySelector('span').textContent = (times[i] / 1000).toFixed(2).replace('.', ',') + ' s'; sfx.coin() } })
      const el = panel(`<div class="photo">${seven()}<div class="flash"></div></div>` + p.html, { tone: this.tone, wide: true }), off = p.bind(el), flash = el.querySelector('.flash')
      const fire = async (c, label) => { flash.innerHTML = `<div class="firework" style="--c:${c}">${Array.from({ length: 18 }, (_, i) => `<i style="--a:${i * 20}deg"></i>`).join('')}</div><b style="color:${c}">${label}</b>`; sfx.bang(); }
      for (let i = 0, n = 1 + Math.floor(Math.random() * 4); i < n && early.size < S.teams.length; i++) { await W.wait(900 + Math.random() * 2200); await fire(...pick([['#ff4d6d', 'Rött'], ['#58a9ff', 'Blått'], ['#6ff0a4', 'Grönt'], ['#ffffff', 'Vitt'], ['#ff9a3d', 'Orange']])); await W.wait(750); flash.innerHTML = '' }
      await W.wait(700 + Math.random() * 2000)
      gold = true; t0 = W.now(); fire('#ffd34d', 'GULD!')
      await new Promise(res => { const stop = W.frames(() => { if (order.size + early.size === S.teams.length || W.now() - t0 > 4000) { stop(); res() } }) })
      off(); await W.wait(900); el.remove()
      const w = prizes(order).map((x, i) => (early.has(S.teams[i]) ? -50 * K : x))
      await payout(order.size ? `${esc([...order.keys()][0].name)} var snabbast` : 'Ingen vann', w, S.teams.map((t, i) => (early.has(t) ? 'Tryckte för tidigt' : times[i] ? (times[i] / 1000).toFixed(2).replace('.', ',') + ' sekunder' : 'Hann inte')), this.tone)
    },
  },
  skap: {
    name: 'Tre kassaskåp', tone: '#0f7a5a', text: 'Skåp 1 har 100 000 kr, skåp 2 har 200 000 kr och skåp 3 har 400 000 kr. Är ni ensamma om ert skåp får ni pengarna. Väljer flera samma skåp går larmet.',
    async play() {
      const f = await fingers({ title: 'Vilket skåp?', body: 'Ni får gärna berätta vilket ni tänker ta. Det behöver inte vara sant.', icon: 'kupp', tone: this.tone, teams: S.teams, max: 3, extra: '<div class="facts"><div><b>Skåp 1</b>100 000 kr</div><div><b>Skåp 2</b>200 000 kr</div><div><b>Skåp 3</b>400 000 kr</div></div>', confirm: 'Öppna skåpen' })
      await countIn(['Öppna…', 'Nu!'], 900)
      await payout('Skåpen är öppna', f.map(x => (f.filter(y => y === x).length === 1 ? [100, 200, 400][x] * K : 0)), f.map(x => `Skåp ${x + 1}` + (f.filter(y => y === x).length > 1 ? ', larmet gick' : '')), this.tone)
    },
  },
  tio: {
    name: 'Tolvslaget', tone: '#ff8a3d', text: 'Klockan startar och försvinner efter tre sekunder. Tryck när ni tror att det har gått precis tolv sekunder.', keys: true,
    async play() {
      const at = S.teams.map(() => null); let t0
      const p = pads(all(), (i, b) => { b.disabled = true; at[i] = (W.now() - t0) / 1000; b.querySelector('span').textContent = 'Låst'; sfx.click() })
      const el = panel('<div class="pot-big">0,0</div>' + p.html, { tone: this.tone, wide: true }), big = el.querySelector('.pot-big'); t0 = W.now(); const off = p.bind(el)
      await new Promise(res => { const stop = W.frames(() => { const t = (W.now() - t0) / 1000; big.textContent = t < 3 ? t.toFixed(1).replace('.', ',') : '?'; if (at.every(x => x !== null) || t > 22) { stop(); res() } }) })
      off(); await W.wait(600); el.remove()
      const err = at.map(x => (x === null ? 99 : Math.abs(x - 12))), order = new Map(S.teams.map((t, i) => [t, err.filter(e => e < err[i]).length]).filter((_, i) => at[i] !== null))
      await payout('Närmast tolv vinner', prizes(order), at.map(x => (x === null ? 'Somnade' : x.toFixed(2).replace('.', ',') + ' sekunder')), this.tone)
    },
  },
  pumpa: {
    name: 'Ballongen', tone: '#f2384a', text: 'Hamra på er knapp i åtta sekunder. Störst ballong vinner.', keys: true,
    async play() {
      const n = S.teams.map(() => 0); let live = false
      const p = pads(all(), (i, b) => { if (!live) return; n[i]++; b.style.setProperty('--n', n[i]); b.querySelector('span').textContent = n[i]; if (n[i] % 4 === 0) sfx.hop(n[i] / 4) }, 'pumpa')
      const el = panel('<div class="pot-big">8</div>' + p.html, { tone: this.tone, wide: true }); el.classList.add('balloons'); const off = p.bind(el)
      await countIn(['3', '2', '1', 'Pumpa!'], 650)
      live = true; const t0 = W.now()
      await new Promise(res => { const stop = W.frames(() => { const l = 8 - (W.now() - t0) / 1000; el.querySelector('.pot-big').textContent = Math.max(0, Math.ceil(l)); if (l <= 0) { stop(); res() } }) })
      live = false; off(); sfx.pop(); await W.wait(900); el.remove()
      const order = new Map(S.teams.map((t, i) => [t, n.filter(x => x > n[i]).length]).filter((_, i) => n[i]))
      await payout('Tiden är ute', prizes(order), n.map(x => x + ' pump'), this.tone)
    },
  },
}

async function minigame() {
  W.partyView(); hud()
  const key = deal('games', ['tio', 'skap', 'allin', 'pumpa', 'dela', 'allin', 'smallaren', 'korken'])
  const g = GAMES[key]
  await ask({ title: g.name, body: g.intro ? g.intro() : g.text, tone: g.tone, wide: g.keys, extra: g.keys ? `<div class="keyrow">${S.teams.map((t, i) => `<div style="--t:${t.color}"><b>${KEYS[i]}</b>${esc(t.name)}</div>`).join('')}</div>` : '', options: [{ label: 'Vi är redo' }] })
  if (g.keys && key !== 'pumpa') await countIn()
  await g.play()
}

async function finale() {
  W.partyView(); W.fireworks(1)
  await countIn(['10', '9', '8', '7', '6', '5', '4', '3', '2', '1', 'Gott nytt år!'], 850)
  sfx.big()
  S.phase = 'finale'; hud()
  for (const [key, title, text] of [['bluff', 'Kvällens storljugare', n => `Lurade andra ${n} ${n === 1 ? 'gång' : 'gånger'}`], ['klant', 'Kvällens klant', n => `Klantade sig ${n} ${n === 1 ? 'gång' : 'gånger'}`]]) {
    const top = Math.max(...S.teams.map(t => t[key])); if (!top) continue
    const w = S.teams.filter(t => t[key] === top); w.forEach(t => t.bottles++); hud(); sfx.win()
    await ask({ title, body: `${text(top)} och får en extra guldskumpa.`, icon: 'bottle', tone: '#ffc531', extra: `<div class="winners">${w.map(tag).join('')}</div>`, options: [{ label: 'Vidare' }] })
  }
  const r = ranked(), best = r.filter(t => t.bottles === r[0].bottles && t.cash === r[0].cash)
  sfx.big(); localStorage.removeItem(SAVE); phones.pulse()
  const el = panel(`<div class="photo big">${seven()}</div>` + head(best.length > 1 ? 'Delad seger!' : `${esc(best[0].name)} vinner 2027!`, 'Alla andra får diska.') + `<div class="rows">${r.map((t, i) => `<div class="line"><b class="rank">${i + 1}</b>${tag(t)}<span class="what">${icon('bottle')} ${t.bottles}</span><b>${kr(t.cash)}</b></div>`).join('')}</div><div class="buttons"><button class="go">Spela igen</button></div>`, { tone: '#ffc531', wide: true })
  el.dataset.end = '1'
  el.querySelector('.go').onclick = () => location.reload()
}
const seven = () => '<span class="seven"><i></i><i></i>7</span>'

async function loop() {
  while (true) {
    const mark = performance.now()
    if (S.phase === 'turn') {
      while (S.turn < S.teams.length) {
        const t0 = performance.now(); save()
        await turn(S.teams[S.turn])
        S.played += Math.min(4 * 60 * K, performance.now() - t0) * W.speed; S.turn++
      }
      S.phase = 'mini'; save()
    }
    const t1 = performance.now()
    await minigame()
    S.played += Math.min(6 * 60 * K, performance.now() - t1) * W.speed
    S.round++; S.turn = 0; S.phase = 'turn'
    if (S.last) { S.last--; if (!S.last) { await finale(); return } }
    else {
      const avg = S.played / S.round, left = S.minutes * 60 * K - S.played
      if ((S.round >= 3 && left < avg * 2.5) || S.hurry) S.last = 2
      if (S.last) { save(); hud(); await ask({ title: 'Snart är det tolvslag', body: `Två varv kvar. Klirr och klant är värda dubbelt. ${esc(ranked()[0].name)} leder just nu.`, icon: 'chans', tone: '#ff4fa3' }) }
    }
    save(); hud()
  }
}

function begin(state) {
  S = state
  S.teams.forEach((t, i) => { t.id = i; t.img = W.portrait(t.piece, t.color); W.addPawn(i, t.piece, t.color, t.node) })
  rename = null; $('#setup').remove(); document.body.classList.add('playing')
  S.used?.filter(k => k.startsWith('ballong')).forEach(k => W.popBunch(k, true))
  W.placeBottle(S.bottle, false); hud()
}

async function copy(b) {
  try { await navigator.clipboard.writeText(phones.url()); b.textContent = 'Kopierad' } catch { prompt('Kopiera länken', phones.url()) }
}
function mobiles() {
  const d = $('#rules')
  d.innerHTML = `<h2>Mobiler</h2><div class="join">${phones.qr()}<div><p>Skanna och välj lag. Det går att hoppa in, eller tillbaka, när som helst.</p><button data-copy>Kopiera länk</button></div></div><div class="rows">${S.teams.map(t => `<div class="line">${tag(t)}<span class="what">${phones.has(t.id) ? 'Mobil ansluten' : 'Ingen mobil'}</span></div>`).join('')}</div><div class="buttons"><button class="go">Stäng</button></div>`
  d.querySelector('.go').onclick = () => d.close()
  d.querySelector('[data-copy]').onclick = e => copy(e.currentTarget)
  d.showModal()
}
function rules() {
  const d = $('#rules')
  d.innerHTML = `<h2>Så spelar ni</h2><p>Flest guldskumpor vid tolvslaget vinner. Vid lika avgör pengarna. En guldskumpa kostar ${kr(PRICE)} och köps när ni går förbi den.</p><p>Efter varje varv spelar alla ett minispel om pengar. Spelet håller koll på tiden och säger till när det är två varv kvar.</p><p>Säg högt vad ni vill göra, så trycker domaren. Mobilen är bara till för hemligheter och snabba tryck.</p><p>Håll ett finger nära er knapp. När en blixt slår ner gäller det alla lag, även när det inte är er tur. Knappen är mobilen, eller bokstaven på ert lagkort. Läs innan ni trycker!</p><p>Ryktet säger att det går att klicka på fler saker på brädet än man tror, innan man slår tärningen. Tre av dem riggar slaget. Mobilen har också hemliga ställen.</p><div class="legend">${Object.entries(TYPES).map(([, t], i) => `<div><span style="background:${t.color};color:${t.ink}">${icon(Object.keys(TYPES)[i])}</span><p><b>${t.name}</b>${t.text}</p></div>`).join('')}</div><button class="go">Stäng</button>`
  d.querySelector('.go').onclick = () => d.close()
  d.showModal()
}

async function gradeNames(names) {
  const vice = S.teams.map((_, i) => decadent(names[i])), n = vice.filter(Boolean).length
  await W.wait(500)
  const words = i => vice[i] ? pick(['Härligt omdömeslöst', 'Mamma vore besviken', 'Dekadent, godkänt', 'Precis rätt sorts problem']) : names[i].trim() ? pick(['Alldeles för präktigt', 'Låter som en bokcirkel', 'Dricker ni kamomillte?', 'Mamma vore stolt. Tyvärr.']) : 'Orkade inte ens välja namn'
  const extra = results(S.teams.map((t, i) => [t, words(i), vice[i] ? 100 * K : 0]))
  S.teams.forEach((t, i) => { if (vice[i]) t.cash += 100 * K })
  hud(); n ? sfx.win() : sfx.lose()
  await ask({ title: 'Lagnamnen är rättade', body: n ? 'Vi letade efter dekadens. Sprit, cigg och dåliga beslut ger 100 000 kr.' : 'Vi letade efter dekadens och hittade ingen. Skärpning.', icon: 'chans', tone: '#ff4fa3', wide: true, extra })
}

let rename = null
function setup() {
  let count = 3, minutes = 50
  const names = NAMES.map(() => ''), pieces = [...W.PIECES], saved = localStorage.getItem(SAVE)
  const portraits = {}
  const img = i => (portraits[pieces[i] + i] ??= W.portrait(pieces[i], COLORS[i]))
  const el = $('#setup')
  lobby = () => ({ lobby: true, teams: Array.from({ length: count }, (_, i) => ({ name: names[i], color: COLORS[i], piece: pieces[i] })) })
  const role = i => phones.has(i) ? 'mobil ansluten' : `spelar som ${W.PIECE_NAMES[pieces[i]]}`
  const marks = () => { if (el.isConnected) el.querySelectorAll('[data-role]').forEach(x => { x.textContent = role(Number(x.dataset.role)); x.classList.toggle('far', phones.has(Number(x.dataset.role))) }) }
  phones.watch(marks)
  rename = (i, name) => { if (i < count) { names[i] = name; const f = el.querySelector(`[data-name="${i}"]`); if (f) f.value = name; phones.pulse() } }
  const draw = () => {
    el.innerHTML = `<div class="hero"><img src="balkong.jpg" alt="Nyårsfest på en balkong med fyrverkeri över vattnet">${seven()}</div><div class="sheet"><h1>Nyår på en balkong</h1><p class="lead">Gänget från 2024 är tre år äldre och minst lika giriga. Slå tärningen, ljug, råna varandra och köp guldskumpor före tolvslaget.</p>
      <div class="field"><h3>Antal lag</h3><div class="seg">${[2, 3, 4, 5, 6].map(n => `<button data-count="${n}" class="${n === count ? 'on' : ''}">${n}</button>`).join('')}</div></div>
      <div class="field"><h3>Speltid</h3><div class="seg">${[40, 50, 60].map(n => `<button data-min="${n}" class="${n === minutes ? 'on' : ''}">${n} min</button>`).join('')}</div></div>
      <div class="lineup">${Array.from({ length: count }, (_, i) => `<div class="entry" style="--t:${COLORS[i]}"><button data-piece="${i}" aria-label="Byt gubbe"><img src="${img(i)}" alt="${W.PIECE_NAMES[pieces[i]]}"></button><div><input maxlength="20" data-name="${i}" value="${esc(names[i])}" placeholder="Välj lagnamn" autocomplete="off" spellcheck="false" aria-label="Namn på lag ${i + 1}, spelar som ${W.PIECE_NAMES[pieces[i]]}"><span data-role="${i}" class="${phones.has(i) ? 'far' : ''}">${role(i)}</span></div></div>`).join('')}</div>
      <div class="join">${phones.enabled ? phones.qr() : ''}<div>${phones.enabled ? '<p><b>Mobilen är er knapp.</b> Skanna och välj lag. Den visar hemligheter och används när det gäller att vara snabb. Domaren sköter resten här.</p>' : ''}<div class="buttons"><button class="go" data-start>Starta spelet</button>${saved ? '<button data-resume>Fortsätt förra spelet</button>' : ''}<button data-rules>Regler</button>${phones.enabled ? '<button data-copy>Kopiera länk</button>' : ''}</div></div></div></div>`
    phones.pulse()
  }
  el.addEventListener('input', e => { const i = e.target.dataset.name; if (i) { names[i] = e.target.value; phones.pulse() } })
  el.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return
    sfx.click(); const d = b.dataset
    if (d.count) { count = Number(d.count); draw() }
    if (d.min) { minutes = Number(d.min); draw() }
    if (d.piece) { const i = Number(d.piece), j = (W.PIECES.indexOf(pieces[i]) + 1) % 6, k = pieces.indexOf(W.PIECES[j]); [pieces[i], pieces[k]] = [pieces[k], pieces[i]]; draw() }
    if ('copy' in d) copy(b)
    if ('rules' in d) rules()
    if ('resume' in d) { begin(JSON.parse(saved)); loop() }
    if ('start' in d) {
      begin({ teams: Array.from({ length: count }, (_, i) => ({ name: names[i].trim() || NAMES[i], piece: pieces[i], color: COLORS[i], cash: 300 * K, bottles: 0, items: [], node: 0, bluff: 0, klant: 0, woozy: false })), minutes, played: 0, round: 0, turn: 0, last: 0, phase: 'turn', pot: 100 * K, ljug: 0, bottle: 12, decks: {} })
      await gradeNames(names)
      W.focusNode(S.bottle)
      await ask({ title: 'Där är guldskumpan', body: `Den kostar ${kr(PRICE)}. Alla börjar i hallen med ${kr(300 * K)}. Flest guldskumpor vid tolvslaget vinner. Ha mobilen framme. Knappen behövs när ni minst anar det.`, icon: 'bottle', tone: '#ffc531', options: [{ label: 'Nu kör vi' }] })
      loop()
    }
  })
  draw()
}

$('#menu').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return
  const a = b.dataset.m
  if (a === 'ljud') { toggleMute(); b.textContent = isMuted() ? 'Ljud av' : 'Ljud på' }
  if (a === 'regler') rules()
  if (a === 'mobiler') mobiles()
  if (a === 'domare') judge()
  if (a === 'slut' && S && !S.last) { S.hurry = true; b.textContent = 'Slutar snart'; b.disabled = true; toast('Två varv till efter det här') }
})
$('[data-m=ljud]').textContent = isMuted() ? 'Ljud av' : 'Ljud på'
const REASONS = {
  muta: { label: 'Muta', give: n => `Domaren tog emot en muta. ${n} får`, take: n => `Mutan var för liten. ${n} förlorar` },
  tjafs: { label: 'Tjafs', give: n => `${n} tjafsade sig till`, take: n => `${n} tjafsade med domaren och förlorar` },
  fusk: { label: 'Fusk', give: n => `${n} fuskade snyggt och får`, take: n => `${n} åkte fast för fusk och förlorar` },
  stil: { label: 'Stil', give: n => `${n} har stil och får`, take: n => `${n} var pinsamma och förlorar` },
}
const GIFTS = [25, 50, 100, 200].map(k => ({ label: k + ' 000 kr', cash: k * K })).concat({ label: 'Guldskumpa', bottle: 1 })
const verdict = { team: null, reason: 'muta', gift: 1, open: true }
function judge() {
  const d = $('#judge')
  if (!S || S.phase === 'finale' || document.querySelector('dialog[open]')) return
  verdict.team = null
  const seg = (name, list, on) => `<div class="seg wrap">${list.map(([v, l]) => `<button data-${name}="${v}" class="${String(v) === String(on) ? 'on' : ''}">${l}</button>`).join('')}</div>`
  const draw = () => {
    d.innerHTML = `<h2>Domaren</h2><h3>Vilket lag?</h3>${seg('team', S.teams.map(t => [t.id, tag(t)]), verdict.team)}<h3>Varför?</h3>${seg('reason', Object.entries(REASONS).map(([k, r]) => [k, r.label]), verdict.reason)}<h3>Hur mycket?</h3>${seg('gift', GIFTS.map((g, i) => [i, g.label]), verdict.gift)}<h3>Ska alla få veta?</h3>${seg('open', [[true, 'Ja, visa det'], [false, 'Nej, i smyg']], verdict.open)}<div class="buttons"><button class="go" data-do="1" ${verdict.team === null ? 'disabled' : ''}>Ge</button><button class="take" data-do="-1" ${verdict.team === null ? 'disabled' : ''}>Ta</button><button data-close>Stäng</button></div>`
  }
  d.onclick = e => {
    const b = e.target.closest('button'); if (!b) return
    const s = b.dataset
    if (s.team) verdict.team = Number(s.team)
    if (s.reason) verdict.reason = s.reason
    if (s.gift) verdict.gift = Number(s.gift)
    if (s.open) verdict.open = s.open === 'true'
    if ('close' in s) { d.close(); return }
    if (s.do) { d.close(); rule(S.teams[verdict.team], Number(s.do)); return }
    draw()
  }
  d.onclose = () => W.pause(false)
  W.pause(true); draw(); d.showModal()
}
function rule(t, sign) {
  const g = GIFTS[verdict.gift], before = [t.cash, t.bottles]
  if (g.bottle) t.bottles = Math.max(0, t.bottles + sign)
  else t.cash = Math.max(0, t.cash + sign * g.cash)
  const cash = t.cash - before[0], bottles = t.bottles - before[1], saved = JSON.parse(localStorage.getItem(SAVE) ?? 'null')
  if (saved) { const o = saved.teams[t.id]; o.cash = Math.max(0, o.cash + cash); o.bottles = Math.max(0, o.bottles + bottles); localStorage.setItem(SAVE, JSON.stringify(saved)) }
  hud()
  if (!verdict.open) return
  const what = g.bottle ? 'en guldskumpa' : kr(Math.abs(cash))
  sign > 0 ? sfx.coin() : sfx.lose()
  banner(`${REASONS[verdict.reason][sign > 0 ? 'give' : 'take'](t.name)} ${what}`)
}
$('#clock').addEventListener('click', judge)
addEventListener('keydown', e => { if (e.key.toLowerCase() === 'd' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.target.closest?.('input')) judge() })

let typed = ''
addEventListener('keydown', e => {
  typed = (typed + e.key).slice(-4)
  if (typed !== '2027' || !S || S.phase !== 'turn' || S.used?.includes('2027')) return
  (S.used ??= []).push('2027'); const t = S.teams[S.turn]
  pay(t, 27 * K); W.fireworks(1); sfx.big(); toast(`${t.name} knäckte koden: 27 000 kr`, 2200).then(() => W.fireworks(0))
})
await document.fonts.load('40px "Lilita One"')
W.init($('#world')); W.partyView()
const shots = {}
await phones.start({
  state() {
    if (!S) return lobby ? lobby() : { lobby: true, teams: [] }
    const r = ranked()
    return {
      turn: S.phase === 'turn' ? S.turn : null, end: S.phase === 'finale',
      teams: S.teams.map(t => ({ name: t.name, color: t.color, piece: t.piece, cash: t.cash, bottles: t.bottles, items: t.items.map(i => ITEMS[i].name), place: r.findIndex(x => x.bottles === t.bottles && x.cash === t.cash) + 1 })),
    }
  },
  portrait: (piece, color) => W.PIECES.includes(piece) && COLORS.includes(color) ? (shots[piece + color] ??= W.portrait(piece, color)) : null,
  name: (i, name) => rename?.(i, name),
  sly: pocket,
  silenced: () => toast('Spelet är öppet i en annan flik. Mobilerna följer den.', 6000),
})
if (!phones.enabled) $('[data-m=mobiler]').remove()
else phones.watch(() => { if (S) $('[data-m=mobiler]').textContent = `Mobiler ${phones.near()} av ${S.teams.length}` })
setup()
if (new URLSearchParams(location.search).has('test')) window.kuppen = { get S() { return S }, W, phones, GAMES, land, hud, blixt, pocket }
