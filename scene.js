import * as THREE from 'three'
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js'
import { NODES, TYPES, ICONS, outerLine, midLine, neighbourLine } from './board.js'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o })
const glow = (color, power = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) })
const rnd = (a, b) => a + Math.random() * (b - a)
let seed = 7
const srnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a) }

export const speed = Number(new URLSearchParams(location.search).get('fart')) || 1
const quality = new URLSearchParams(location.search).get('enkel') !== null

let renderer, scene, camera, clock = 0, lastReal = performance.now()
const tweens = new Set(), spinners = [], bobbers = [], bursts = []
const cam = { pos: V(0, 20, 34), look: V(0, 0, 0), wantPos: V(0, 20, 34), wantLook: V(0, 0, 0), mode: 'start', target: null }

export const now = () => clock
let paused = false
export const pause = v => { paused = v }
export function tween(ms, fn, ease = t => t) {
  return new Promise(resolve => {
    const t = { start: clock, ms, fn, ease, resolve }
    tweens.add(t)
    fn(ease(0))
  })
}
export const wait = ms => tween(ms, () => {})
export function frames(fn) { tick.extra.add(fn); return () => tick.extra.delete(fn) }

function mesh(geo, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, material)
  m.position.set(x, y, z)
  m.castShadow = shadow
  m.receiveShadow = true
  return m
}
const box = (w, h, d, m, x, y, z, s) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y + h / 2, z, s)
const rbox = (w, h, d, r, m, x, y, z, s) => mesh(new RoundedBoxGeometry(w, h, d, 3, r), m, x, y + h / 2, z, s)
const cyl = (r1, r2, h, m, x, y, z, seg = 24, s) => mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m, x, y + h / 2, z, s)
const ball = (r, m, x, y, z, s) => mesh(new THREE.SphereGeometry(r, 24, 18), m, x, y, z, s)

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

function ribbon(points, width, y, material, closed) {
  const n = points.length, v = [], idx = [], uv = []
  let len = 0
  for (let i = 0; i < n; i++) {
    const a = points[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l
    if (i) len += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z)
    v.push(points[i].x + nx * width / 2, y, points[i].z + nz * width / 2, points[i].x - nx * width / 2, y, points[i].z - nz * width / 2)
    uv.push(0, len, 1, len)
    if (i < n - 1 || closed) { const p = i * 2, q = ((i + 1) % n) * 2; idx.push(p, q, p + 1, q, q + 1, p + 1) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  const m = new THREE.Mesh(g, material)
  material.side = THREE.DoubleSide
  m.receiveShadow = true
  return m
}

const pathDistance = (x, z) => Math.min(...NODES.map(n => Math.hypot(n.x - x, n.z - z)))

function sky() {
  const t = canvasTexture(16, 1024, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#0a0b26'); g.addColorStop(0.35, '#1b1748'); g.addColorStop(0.5, '#4a2468')
    g.addColorStop(0.56, '#8d3a78'); g.addColorStop(0.6, '#2a1a4a'); g.addColorStop(1, '#120d2c')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
  })
  const dome = new THREE.Mesh(new THREE.SphereGeometry(260, 32, 32), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false }))
  scene.add(dome)
  const p = []
  for (let i = 0; i < 500; i++) {
    const a = srnd(0, Math.PI * 2), e = srnd(0.12, 1.3)
    p.push(Math.cos(a) * Math.cos(e) * 240, Math.sin(e) * 240, Math.sin(a) * Math.cos(e) * 240)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffe9ff', size: 1.1, fog: false })))
}

function windowsTexture(cols, rows, wall, lit) {
  return canvasTexture(cols * 32, rows * 40, (c, w, h) => {
    c.fillStyle = wall; c.fillRect(0, 0, w, h)
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const on = srnd() < lit
      c.fillStyle = on ? ['#ffd98a', '#ffc46b', '#ffe9b8', '#ff9ecb'][Math.floor(srnd(0, 4))] : '#1a1836'
      c.fillRect(i * 32 + 9, j * 40 + 9, 14, 22)
      c.fillStyle = wall; c.fillRect(i * 32 + 15, j * 40 + 9, 2, 22)
    }
  })
}

function city() {
  const water = mesh(new THREE.PlaneGeometry(500, 300), new THREE.MeshStandardMaterial({ color: '#10183f', roughness: 0.22, metalness: 0.55 }), 0, -19, -150, false)
  water.rotation.x = -Math.PI / 2
  scene.add(water)

  const streaks = canvasTexture(1024, 256, (c, w, h) => {
    for (let i = 0; i < 170; i++) {
      const x = srnd(0, w), l = srnd(40, 230), g = c.createLinearGradient(0, 0, 0, l), hue = ['255,206,120', '255,150,190', '150,190,255', '255,235,200'][Math.floor(srnd(0, 4))]
      g.addColorStop(0, `rgba(${hue},.75)`); g.addColorStop(1, `rgba(${hue},0)`)
      c.fillStyle = g; c.fillRect(x, 0, srnd(1, 5), l)
    }
  })
  const refl = new THREE.Mesh(new THREE.PlaneGeometry(300, 72), new THREE.MeshBasicMaterial({ map: streaks, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
  refl.rotation.x = -Math.PI / 2; refl.position.set(0, -18.8, -94)
  scene.add(refl)
  bobbers.push(t => { refl.material.opacity = 0.75 + Math.sin(t * 1.3) * 0.12 })

  const shore = mat('#241c4a', { roughness: 1 })
  scene.add(box(340, 5, 30, shore, 0, -20, -146, false))
  const colors = ['#7a3b52', '#94543f', '#6d4a78', '#a3683f', '#4f4a80', '#8a4560']
  for (let x = -150; x < 150;) {
    const w = srnd(6, 12), h = srnd(6, 11) + Math.sin(x * 0.05) * 3, cl = colors[Math.floor(srnd(0, colors.length))]
    const tx = windowsTexture(Math.round(w), Math.round(h * 0.8), cl, 0.62)
    const b = box(w, h, 9, new THREE.MeshStandardMaterial({ map: tx, emissiveMap: tx, emissive: '#ffffff', emissiveIntensity: 0.75, roughness: 1 }), x + w / 2, -15, -133 - srnd(0, 7), false)
    scene.add(b)
    const roof = mesh(new THREE.CylinderGeometry(0.01, w * 0.72, 3, 4, 1), mat('#2b2350'), x + w / 2, -15 + h + 1.5, b.position.z, false)
    roof.rotation.y = Math.PI / 4; roof.scale.z = 9 / w
    scene.add(roof)
    x += w + (srnd() < 0.2 ? srnd(1, 4) : 0.2)
  }

  const brick = mat('#8c3b34', { emissive: '#5a1f22', emissiveIntensity: 0.6 }), gold = mat('#ffd45a', { emissive: '#ffb733', emissiveIntensity: 0.9 })
  const hall = new THREE.Group()
  hall.add(box(6, 26, 6, brick, 0, 0, 0, false), box(6.6, 1, 6.6, brick, 0, 25, 0, false))
  hall.add(cyl(1.9, 2.4, 5, mat('#4f9c86', { emissive: '#1e5a4b', emissiveIntensity: 0.8 }), 0, 26, 0, 8, false))
  hall.add(mesh(new THREE.ConeGeometry(2.3, 3, 8), mat('#4f9c86'), 0, 32.5, 0, false), cyl(0.15, 0.15, 3.500, gold, 0, 33.500, 0, 6, false))
  for (let i = 0; i < 3; i++) hall.add(mesh(new THREE.TorusGeometry(0.5, 0.17, 8, 16), gold, (i - 1) * 1.1, i === 1 ? 37.6 : 36.4, 0, false))
  hall.add(box(26, 9, 9, brick, 15, 0, 0, false))
  const ht = windowsTexture(18, 4, '#8c3b34', 0.8)
  hall.add(box(26.1, 8, 0.2, new THREE.MeshBasicMaterial({ map: ht }), 15, 0.500, 4.600, false))
  hall.position.set(58, -19, -74)
  scene.add(hall)

  const church = new THREE.Group()
  church.add(box(4, 14, 4, mat('#a5614f', { emissive: '#5c2c30', emissiveIntensity: 0.5 }), 0, 0, 0, false), mesh(new THREE.ConeGeometry(2, 13, 8), mat('#2a2440'), 0, 20.5, 0, false))
  church.position.set(-22, -15, -126)
  scene.add(church)

  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group()
    g.add(rbox(5, 1.1, 1.8, 0.4, mat('#f3ecff'), 0, 0, 0, false), rbox(2.6, 1, 1.3, 0.2, glow('#ffd58a'), -0.3, 1, 0, false), cyl(0.05, 0.05, 2.4, mat('#fff'), 1.6, 1, 0, 6, false), ball(0.18, glow('#ff5a7a', 1.4), 1.6, 3.4, 0, false))
    const z = -36 - i * 9, sp = srnd(0.6, 1.5) * (i % 2 ? 1 : -1), off = srnd(0, 120)
    g.position.set(0, -18.9, z); g.rotation.y = sp > 0 ? 0 : Math.PI
    g.scale.setScalar(1.3)
    scene.add(g)
    bobbers.push(t => { g.position.x = ((((off + t * sp) % 150) + 150) % 150) - 75; g.position.y = -18.9 + Math.sin(t + i) * 0.12 })
  }
}

function building() {
  const brickT = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#7d3a35'; c.fillRect(0, 0, w, h)
    for (let j = 0; j < 16; j++) for (let i = -1; i < 9; i++) {
      c.fillStyle = `hsl(${srnd(2, 14)} ${srnd(38, 52)}% ${srnd(29, 40)}%)`
      c.fillRect(i * 32 + (j % 2) * 16 + 1, j * 16 + 1, 30, 14)
    }
  })
  brickT.wrapS = brickT.wrapT = THREE.RepeatWrapping
  brickT.repeat.set(9, 5)
  const brick = new THREE.MeshStandardMaterial({ map: brickT, roughness: 0.95 })
  scene.add(box(42.5, 19, 15.5, brick, 0, -19.6, 7.6, false))
  scene.add(box(42.5, 0.9, 14.6, mat('#3b3158'), 0, -1.02, -6.7))
  scene.add(box(13.5, 0.9, 20, mat('#5a3a60'), -26.6, -1.02, 7))
  scene.add(box(13.5, 19, 16, brick, -26.6, -20.1, 9, false))

  const parquet = canvasTexture(512, 512, (c, w, h) => {
    c.fillStyle = '#c98f55'; c.fillRect(0, 0, w, h)
    const s = 64
    for (let y = -1; y < 9; y++) for (let x = -1; x < 9; x++) {
      c.fillStyle = `hsl(${srnd(26, 33)} ${srnd(48, 58)}% ${srnd(50, 60)}%)`
      if ((x + y) % 2) for (let k = 0; k < 4; k++) { c.fillStyle = `hsl(${srnd(26, 33)} 52% ${srnd(50, 61)}%)`; c.fillRect(x * s + 1, y * s + k * 16 + 1, s - 2, 14) }
      else for (let k = 0; k < 4; k++) { c.fillStyle = `hsl(${srnd(26, 33)} 52% ${srnd(47, 58)}%)`; c.fillRect(x * s + k * 16 + 1, y * s + 1, 14, s - 2) }
    }
  })
  parquet.wrapS = parquet.wrapT = THREE.RepeatWrapping; parquet.repeat.set(6, 2.1)
  const floor = mesh(new THREE.PlaneGeometry(42, 14.4), new THREE.MeshStandardMaterial({ map: parquet, roughness: 0.5 }), 0, -0.09, 7.9)
  floor.rotation.x = -Math.PI / 2
  scene.add(floor)

  const deck = canvasTexture(512, 512, (c, w, h) => {
    for (let i = 0; i < 16; i++) { c.fillStyle = `hsl(${srnd(255, 275)} ${srnd(16, 24)}% ${srnd(34, 41)}%)`; c.fillRect(0, i * 32, w, 32); c.fillStyle = '#231c3c'; c.fillRect(0, i * 32, w, 3) }
    for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(235,240,255,${srnd(0.1, 0.5)})`; c.beginPath(); c.ellipse(srnd(0, w), srnd(0, h), srnd(4, 34), srnd(2, 12), 0, 0, 7); c.fill() }
  })
  deck.wrapS = deck.wrapT = THREE.RepeatWrapping; deck.repeat.set(4, 1.4)
  const balcony = mesh(new THREE.PlaneGeometry(42, 14.2), new THREE.MeshStandardMaterial({ map: deck, roughness: 0.8 }), 0, -0.1, -6.6)
  balcony.rotation.x = -Math.PI / 2
  scene.add(balcony)

  const tiles = canvasTexture(256, 256, (c, w, h) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#ffe3ef' : '#e67fae'; c.fillRect(i * 64, j * 64, 64, 64) } })
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping; tiles.repeat.set(3, 4.4)
  const nb = mesh(new THREE.PlaneGeometry(13, 19.6), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.6 }), -26.5, -0.08, 7)
  nb.rotation.x = -Math.PI / 2
  scene.add(nb)

  const wall = mat('#fff3e6'), trim = mat('#ffffff'), glass = new THREE.MeshStandardMaterial({ color: '#ffc7e4', transparent: true, opacity: 0.22, roughness: 0.1 })
  const facade = (x0, x1) => {
    const w = x1 - x0, x = (x0 + x1) / 2
    scene.add(box(w, 0.55, 0.35, wall, x, -0.1, 0.7), box(w, 1.35, 0.06, glass, x, 0.45, 0.7, false), box(w, 0.12, 0.4, trim, x, 1.8, 0.7))
    for (let i = 0; i <= Math.round(w / 2.2); i++) scene.add(box(0.13, 1.9, 0.3, trim, x0 + (w * i) / Math.round(w / 2.2), -0.05, 0.7))
  }
  facade(-15.6, -3.4); facade(3, 15.6)
  const low = mat('#6b4a86')
  scene.add(box(0.4, 1.5, 14.4, low, 21, -0.1, 7.9), box(42, 0.35, 0.4, low, 0, -0.1, 15), box(0.4, 1.1, 5, low, -21, -0.1, 5.6), box(0.4, 0.35, 3, low, -21, -0.1, 13.5))
  scene.add(box(0.35, 0.9, 19.6, low, -33, -0.1, 7), box(13, 0.35, 0.35, low, -26.5, -0.1, 16.7))
}

function railing() {
  const iron = mat('#1d1936', { metalness: 0.5, roughness: 0.4 }), pts = [], lights = []
  const line = (x0, z0, x1, z1) => {
    const l = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0)
    const rail = box(l, 0.14, 0.18, iron, (x0 + x1) / 2, 1.35, (z0 + z1) / 2); rail.rotation.y = -a; scene.add(rail)
    for (let d = 0; d < l; d += 0.55) pts.push([x0 + ((x1 - x0) * d) / l, z0 + ((z1 - z0) * d) / l])
    for (let d = 0; d < l; d += 0.42) lights.push([x0 + ((x1 - x0) * d) / l, 1.3 - Math.abs(Math.sin(d * 1.1)) * 0.38, z0 + ((z1 - z0) * d) / l + 0.12])
  }
  line(-21, -13.7, 21, -13.7); line(21, -13.7, 21, 0.7); line(-21, -13.7, -21, -4.4); line(-33, -2.7, -21, -2.7)
  const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 1.4, 0.07), iron, pts.length), m = new THREE.Matrix4()
  pts.forEach((p, i) => bars.setMatrixAt(i, m.makeTranslation(p[0], 0.65, p[1])))
  scene.add(bars)
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial(), lights.length), hues = ['#ffe2a8', '#c9b6ff', '#ffe2a8', '#ff9ed2']
  lights.forEach((p, i) => { bulbs.setMatrixAt(i, m.makeTranslation(...p)); bulbs.setColorAt(i, new THREE.Color(hues[i % 4]).multiplyScalar(1.6)) })
  scene.add(bulbs)

  const banner = canvasTexture(1024, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#5d8d95'); g.addColorStop(0.5, '#6b6ba8'); g.addColorStop(1, '#7a4fb0')
    c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#b8ffc4'; c.font = '230px Lilita One'; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText('202', 420, 138)
    c.save(); c.translate(690, 126); c.rotate(0.1); c.fillStyle = '#7a4fb0'; c.fillRect(-74, -108, 148, 216); c.fillStyle = '#b8ffc4'; c.fillText('7', 0, 14)
    c.fillStyle = '#ffe9a8'; c.fillRect(-92, -118, 60, 24); c.fillRect(34, -118, 60, 24); c.restore()
  })
  const b = mesh(new THREE.PlaneGeometry(8.6, 2.15, 20, 1), new THREE.MeshStandardMaterial({ map: banner, side: THREE.DoubleSide, emissiveMap: banner, emissive: '#fff', emissiveIntensity: 0.35 }), 0, 0.72, -13.45, false)
  const base = b.geometry.attributes.position.array.slice()
  bobbers.push(t => { const p = b.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, base[i * 3 + 2] + Math.sin(base[i * 3] * 1.4 + t * 2) * 0.06); p.needsUpdate = true })
  scene.add(b)

  const cols = ['#b9f0c0', '#ffffff', '#ffb3d4', '#f2384a', '#5a7dff', '#ffd34d']
  for (const [x, z, n] of [[-20.5, -13.2, 6], [20.5, -13.2, 6], [-6, -13.6, 3], [6, -13.6, 3], [20.6, 0.4, 4], [-20.6, 14.4, 4], [20.4, 14.4, 5]]) {
    const bunch = new THREE.Group(); bunch.position.set(x, 2.3, z); scene.add(bunch)
    spots['ballong' + CLUSTERS++] = { g: bunch, r: 1.5, up: 0 }
    for (let i = 0; i < n; i++) {
    const s = srnd(0.38, 0.62), bl = ball(s, mat(cols[(i + Math.round(x + 40)) % 6], { roughness: 0.25 }), srnd(-0.8, 0.8), srnd(-0.6, 0.6), srnd(-0.4, 0.4))
    bl.scale.y = 1.15
    const y = bl.position.y, ph = srnd(0, 6)
    bobbers.push(t => { bl.position.y = y + Math.sin(t * 1.2 + ph) * 0.09 })
    bunch.add(bl)
    }
  }
}

const spots = {}, lampor = []
export let CLUSTERS = 0
export async function popBunch(k, now) {
  const g = spots[k].g
  if (!now) await tween(170, t => g.scale.setScalar(1 + t * 0.7))
  g.visible = false
}
let discoLeft = 0
export const disco = () => { discoLeft = 9 }
export async function topple() { const g = spots.torn.glass; g.forEach(m => { m.userData.v = [rnd(-3, 3), rnd(1, 4), rnd(-3, 3)] }); await tween(900, () => g.forEach(m => { const v = m.userData.v; m.position.x += v[0] * 0.02; m.position.z += v[2] * 0.02; m.position.y = Math.max(0.05, m.position.y + v[1] * 0.02); v[1] -= 0.3; m.rotation.x += v[0] * 0.05; m.rotation.z += v[2] * 0.05 })) }
function furniture() {
  const at = (x, z, ry, ...m) => { const g = new THREE.Group(); g.add(...m); g.position.set(x, -0.08, z); g.rotation.y = ry; scene.add(g); return g }
  const sofa = c => [rbox(4, 0.7, 1.5, 0.2, mat(c), 0, 0, 0), rbox(4, 1.3, 0.5, 0.2, mat(c), 0, 0, -0.65), rbox(0.5, 1, 1.5, 0.2, mat(c), -1.9, 0, 0), rbox(0.5, 1, 1.5, 0.2, mat(c), 1.9, 0, 0), rbox(0.8, 0.6, 0.25, 0.1, mat('#ffd34d'), -1, 0.65, -0.2), rbox(0.8, 0.6, 0.25, 0.1, mat('#b9f0c0'), 0.9, 0.65, -0.2)]
  const rug = (x, z, r, c) => { const m = mesh(new THREE.CircleGeometry(r, 48), mat(c, { roughness: 1 }), x, -0.06, z); m.rotation.x = -Math.PI / 2; scene.add(m); const m2 = mesh(new THREE.RingGeometry(r * 0.72, r * 0.82, 48), mat('#ffffff', { roughness: 1 }), x, -0.05, z); m2.rotation.x = -Math.PI / 2; scene.add(m2) }
  const glassM = new THREE.MeshStandardMaterial({ color: '#fff', transparent: true, opacity: 0.5, roughness: 0.05 }), bubbly = mat('#ffd76a', { emissive: '#ffb52e', emissiveIntensity: 0.5 })

  rug(-6.5, 7.6, 2.5, '#7c3fb0')
  spots.soffa = { r: 1.9, up: 0.7, g: at(-7.6, 7.9, 0.35, ...sofa('#e8508f')) }
  rug(4.6, 7.4, 2.4, '#2c6fb5')
  const tower = []
  for (let l = 0; l < 4; l++) for (let i = 0; i < 4 - l; i++) for (let j = 0; j < 4 - l; j++) {
    const x = (i - (3 - l) / 2) * 0.44, z = (j - (3 - l) / 2) * 0.44, y = 0.95 + l * 0.42
    tower.push(cyl(0.2, 0.1, 0.22, glassM, x, y + 0.18, z, 10, false), cyl(0.17, 0.09, 0.15, bubbly, x, y + 0.2, z, 10, false), cyl(0.02, 0.02, 0.18, glassM, x, y, z, 5, false))
  }
  spots.torn = { r: 1.5, up: 1.4, g: at(4.6, 7.4, 0.2, cyl(1.7, 1.7, 0.14, mat('#fff7ef'), 0, 0.8, 0, 40), cyl(0.3, 0.6, 0.8, mat('#fff7ef'), 0, 0, 0), ...tower) }
  spots.torn.glass = tower
  at(9.8, 7.9, -0.1, rbox(3.2, 1.1, 1.3, 0.1, mat('#ff7fb6'), 0, 0, 0), box(3.4, 0.12, 1.5, mat('#fff'), 0, 1.1, 0), ...[-1.1, -0.5, 0.2, 0.8, 1.2].map((x, i) => cyl(0.12, 0.16, 0.6, mat(['#2f9e5b', '#f2384a', '#5a7dff', '#ffd34d', '#8a4bff'][i]), x, 1.2, 0, 12)))

  const vinyl = r => mesh(new THREE.CylinderGeometry(r, r, 0.06, 28), mat('#14102a', { roughness: 0.3 }), 0, 0, 0)
  const v1 = vinyl(0.55), v2 = vinyl(0.55); v1.position.set(-0.9, 1.25, 0); v2.position.set(0.9, 1.25, 0)
  ;[v1, v2].forEach(v => { v.add(box(0.5, 0.02, 0.12, mat('#ffd34d'), 0.1, 0.03, 0)); spinners.push([v, 3]) })
  spots.dj = { r: 1.4, up: 0.8, g: at(1.2, -5.4, 0, rbox(3.6, 1.2, 1.4, 0.12, mat('#2a1745', { roughness: 0.4 }), 0, 0, 0), box(3.3, 0.7, 0.05, glow('#ff4fa3', 1.1), 0, 0.25, 0.72), v1, v2) }
  at(-3, -5.7, 0.3, rbox(1.2, 2.2, 1, 0.08, mat('#1c1830'), 0, 0, 0), ...[0.55, 1.5].map(y => { const c = mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 24), mat('#8f86c9'), 0, y, 0.5); c.rotation.x = Math.PI / 2; return c }))
  at(5.4, -5.7, -0.3, rbox(1.2, 2.2, 1, 0.08, mat('#1c1830'), 0, 0, 0), ...[0.55, 1.5].map(y => { const c = mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 24), mat('#8f86c9'), 0, y, 0.5); c.rotation.x = Math.PI / 2; return c }))

  const mirror = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.9, roughness: 0.18, flatShading: true, emissive: '#b48cff', emissiveIntensity: 0.35 })
  const disco = mesh(new THREE.IcosahedronGeometry(0.95, 4), mirror, -3, 4.6, -6.2, false)
  spots.sexa = { g: disco, r: 1.4, up: 0 }
  scene.add(disco, cyl(0.06, 0.06, 4.4, mat('#8f86c9', { metalness: 0.6, roughness: 0.3 }), -3, 0, -6.9, 8, false), cyl(0.05, 0.05, 0.9, mat('#8f86c9'), -3, 4.4, -6.55, 8, false)); spinners.push([disco, 0.8])

  const barrel = (x, z) => at(x, z, 0, cyl(0.85, 0.85, 1, mat('#4a4468', { metalness: 0.4 }), 0, 0, 0, 20), ...Array.from({ length: 5 }, (_, i) => { const c = cyl(0.16, 0.16, 1, mat(['#f2384a', '#ffd34d', '#2b8cff', '#ff7fb6', '#b9f0c0'][i]), Math.cos(i * 1.26) * 0.42, 0.7, Math.sin(i * 1.26) * 0.42, 10); c.rotation.z = Math.cos(i * 1.26) * -0.2; return c }))
  barrel(-11.5, -7); barrel(12.3, -7.2)
  at(8.9, -5.4, 0, cyl(1.3, 1.3, 0.12, mat('#fff'), 0, 1, 0, 30), cyl(0.1, 0.1, 1, mat('#1d1936'), 0, 0, 0), cyl(0.3, 0.22, 0.6, mat('#b8c4e8', { metalness: 0.7, roughness: 0.25 }), 0, 1.12, 0), cyl(0.09, 0.13, 0.8, mat('#2f7a4b'), 0.05, 1.4, 0, 12))
  const slippers = (x, z, c) => at(x, z, srnd(-0.5, 0.5), rbox(0.35, 0.16, 0.8, 0.07, mat(c), -0.25, 0, 0), rbox(0.35, 0.16, 0.8, 0.07, mat(c), 0.25, 0, 0.1), rbox(0.36, 0.28, 0.36, 0.1, mat(c), -0.25, 0, -0.22), rbox(0.36, 0.28, 0.36, 0.1, mat(c), 0.25, 0, -0.12))
  spots.toffla1 = { g: slippers(-2.4, 2, '#5a7dff'), r: 1, up: 0.2 }; spots.etta = { g: slippers(-14.2, 1.9, '#f2384a'), r: 1.2, up: 0.2 }
  ;[[14.3, 1.8, '#2fbf71'], [2.6, -0.8, '#ffd34d'], [14.2, -0.7, '#ff7fb6']].forEach(([x, z, c], i) => { spots['toffla' + (i + 2)] = { g: slippers(x, z, c), r: 1, up: 0.2 } })

  spots.jackor = { r: 1.5, up: 0.6, g: at(-12.6, 5.4, 0.1, rbox(2.6, 0.6, 3.4, 0.15, mat('#fff'), 0, 0, 0), rbox(2.7, 0.3, 2.3, 0.12, mat('#5a7dff'), 0, 0.5, 0.5), ...[['#2a1745', -0.4, 0.2], ['#c0453b', 0.5, 0.6], ['#d9a441', 0, 1], ['#2fbf71', 0.4, -0.1]].map(([c, x, z]) => rbox(1.2, 0.35, 1, 0.15, mat(c), x, 0.75, z))) }
  at(-22.8, 7.2, 0, cyl(1.25, 1.25, 0.12, mat('#0f7a5a'), 0, 0.9, 0, 40), cyl(0.2, 0.7, 0.9, mat('#5c341f'), 0, 0, 0), ...Array.from({ length: 9 }, (_, i) => cyl(0.14, 0.14, 0.1 + (i % 3) * 0.1, mat(['#f2384a', '#fff', '#ffd34d'][i % 3]), Math.cos(i * 0.7), 1.02, Math.sin(i * 0.7), 14)))
  spots.flaska = { g: at(-31.2, 1.6, 0.6, cyl(0.55, 0.4, 0.8, mat('#d96b3b'), 0, 0, 0), ball(0.9, mat('#2f8f57', { flatShading: true }), 0, 1.5, 0), ball(0.6, mat('#37a866', { flatShading: true }), 0.5, 2, 0.1)), r: 1.25, up: 1.2 }
  spots.kyl = { r: 1.3, up: 1.1, g: at(19.7, 13.5, -0.3, rbox(1.4, 2.2, 1.2, 0.12, mat('#dff4ff'), 0, 0, 0), box(0.08, 0.7, 0.08, mat('#8d93b5'), -0.45, 1.1, 0.64), box(1.3, 0.03, 0.02, mat('#8d93b5'), 0, 1, 0.61)) }

  const lamps = [[-6.5, 5.4, 7.6, '#ffb8dc'], [5.5, 5.6, 7.4, '#ffd9a0'], [1.2, 4, -5.6, '#c49bff'], [-26.6, 5, 7, '#ffc0d8']]
  for (const [x, y, z, c] of lamps) { const l = new THREE.PointLight(c, 42, 18, 1.7); l.position.set(x, y, z); l.userData.c = new THREE.Color(c); lampor.push(l); scene.add(l) }
}

function tiles() {
  const path = canvasTexture(64, 64, (c, w, h) => { c.fillStyle = '#fff1dc'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd98f'; c.fillRect(0, 0, 7, h); c.fillRect(w - 7, 0, 7, h) })
  path.wrapT = THREE.RepeatWrapping
  const pm = () => new THREE.MeshStandardMaterial({ map: path, roughness: 0.8, emissive: '#4a3040', emissiveIntensity: 0.6 })
  scene.add(ribbon(midLine, 1.25, 0.015, pm(), false), ribbon(neighbourLine, 1.25, 0.02, pm(), false), ribbon(outerLine, 1.25, 0.025, pm(), true))
  const tops = {}
  for (const [k, t] of Object.entries(TYPES)) tops[k] = canvasTexture(256, 256, (c, w) => {
    c.fillStyle = '#fff'; c.beginPath(); c.arc(128, 128, 128, 0, 7); c.fill()
    c.fillStyle = t.color; c.beginPath(); c.arc(128, 128, 110, 0, 7); c.fill()
    if (k === 'start') { c.lineWidth = 12; c.strokeStyle = '#a04bff'; c.beginPath(); c.arc(128, 128, 104, 0, 7); c.stroke() }
    c.fillStyle = t.ink; c.translate(128 - 66, 128 - 66); c.scale(5.5, 5.5); c.fill(new Path2D(ICONS[k]), 'evenodd')
  })
  const g = new THREE.CylinderGeometry(1.22, 1.32, 0.26, 40)
  for (const n of NODES) {
    const side = mat('#ffffff'), top = new THREE.MeshStandardMaterial({ map: tops[n.type], emissiveMap: tops[n.type], emissive: '#fff', emissiveIntensity: 0.22, roughness: 0.7 })
    const m = mesh(g, [side, top, side], n.x, 0.1, n.z)
    m.rotation.y = Math.PI / 2
    scene.add(m)
  }
}

export const PIECES = ['gunbritt', 'rolf', 'majlis', 'borje', 'ulla', 'kjell']
export const PIECE_NAMES = { gunbritt: 'Gun-Britt', rolf: 'Rolf', majlis: 'Maj-Lis', borje: 'Börje', ulla: 'Ulla', kjell: 'Kjell' }

export function makePawn(type, color) {
  const g = new THREE.Group(), body = new THREE.Group()
  const look = {
    gunbritt: { skin: '#f3c7a6', top: '#c2286e', legs: '#4a3a6b', hair: '#e9e6f2', curly: true, glasses: '#2a1745', pearls: true },
    rolf: { skin: '#eab891', top: '#23203a', legs: '#1a1830', hair: '#b9b3c6', bald: true, tie: true, brow: true, stache: true },
    majlis: { skin: '#f6cfae', top: '#b9a2e6', legs: '#6b4a86', hair: '#e8b75c', bun: true, glasses: '#f2384a' },
    borje: { skin: '#e3a981', top: '#2f7a5b', legs: '#6e5136', hair: '#f4f2fa', cap: true, beard: true },
    ulla: { skin: '#8a5636', top: '#ffb52e', legs: '#c0453b', hair: '#d7d2e2', curly: true, pearls: true, shawl: true },
    kjell: { skin: '#f0bd97', top: '#4a86d8', legs: '#d8c39a', hair: '#cfc9da', side: true, glasses: '#1a1830', cane: true },
  }[type]
  const skin = mat(look.skin), top = mat(look.top), hair = mat(look.hair, { roughness: 1 }), dark = mat('#1a1428', { roughness: 0.3 })
  body.add(cyl(0.17, 0.17, 0.42, mat(look.legs), -0.2, 0.08, 0, 12), cyl(0.17, 0.17, 0.42, mat(look.legs), 0.2, 0.08, 0, 12))
  body.add(rbox(0.3, 0.16, 0.46, 0.07, mat('#ff9ed2'), -0.2, 0, 0.08), rbox(0.3, 0.16, 0.46, 0.07, mat('#ff9ed2'), 0.2, 0, 0.08))
  const torso = mesh(new THREE.CapsuleGeometry(0.42, 0.42, 6, 20), top, 0, 0.92, 0); torso.scale.z = 0.86; body.add(torso)
  if (look.shawl) { const s = mesh(new THREE.TorusGeometry(0.36, 0.13, 10, 24), mat('#f2384a'), 0, 1.2, 0); s.rotation.x = Math.PI / 2; body.add(s) }
  if (look.tie) body.add(box(0.13, 0.42, 0.05, mat('#f2384a'), 0, 0.82, 0.37), box(0.4, 0.3, 0.04, mat('#fff'), 0, 1, 0.34))
  if (look.pearls) for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; body.add(ball(0.05, mat('#fff', { roughness: 0.2 }), Math.cos(a) * 0.3, 1.26 - Math.sin(a) * 0.1, 0.2 + Math.sin(a) * 0.16, false)) }
  const arm = (s, up) => { const a = mesh(new THREE.CapsuleGeometry(0.11, 0.4, 4, 10), top, s * 0.5, up ? 1.16 : 0.92, 0.12); a.rotation.z = s * (up ? 2.5 : 0.35); a.rotation.x = up ? -0.4 : -0.25; body.add(a); body.add(ball(0.12, skin, s * (up ? 0.68 : 0.6), up ? 1.42 : 0.66, up ? 0.24 : 0.2)) }
  arm(1, true); arm(-1, false)
  body.add(cyl(0.11, 0.05, 0.24, new THREE.MeshStandardMaterial({ color: '#ffe08a', emissive: '#ffb52e', emissiveIntensity: 0.6, roughness: 0.1 }), 0.68, 1.55, 0.26, 12))
  if (look.cane) body.add(cyl(0.035, 0.035, 0.75, mat('#5c341f'), -0.62, 0, 0.26, 8))
  const head = new THREE.Group(); head.position.y = 1.68; body.add(head)
  const h = ball(0.46, skin, 0, 0, 0); h.scale.set(1, 1.02, 0.95); head.add(h)
  head.add(ball(0.1, skin, 0, -0.04, 0.46), ball(0.09, skin, -0.46, -0.02, 0), ball(0.09, skin, 0.46, -0.02, 0))
  for (const s of [-1, 1]) {
    head.add(ball(0.065, dark, s * 0.17, 0.07, 0.41, false), ball(0.022, glow('#fff'), s * 0.17 + 0.02, 0.095, 0.468, false), ball(0.09, mat('#ff8f9e', { transparent: true, opacity: 0.55 }), s * 0.27, -0.11, 0.33, false))
    if (look.glasses) head.add(mesh(new THREE.TorusGeometry(0.13, 0.026, 8, 24), mat(look.glasses), s * 0.17, 0.07, 0.45, false))
    if (look.brow) head.add(box(0.2, 0.06, 0.07, hair, s * 0.17, 0.2, 0.42, false))
  }
  if (look.glasses) head.add(box(0.1, 0.03, 0.03, mat(look.glasses), 0, 0.06, 0.47, false))
  const smile = mesh(new THREE.TorusGeometry(0.13, 0.028, 8, 16, Math.PI), mat('#8f2f3f'), 0, -0.17, 0.41, false); smile.rotation.z = Math.PI; head.add(smile)
  if (look.curly) for (let i = 0; i < 26; i++) { const a = i * 2.4, y = 0.44 - i * 0.021, r = Math.min(0.46, 0.18 + i * 0.03); if (Math.sin(a) < 0.55 || y > 0.24) head.add(ball(0.17, hair, Math.cos(a) * r, y, Math.sin(a) * r * 0.95 - 0.04)) }
  if (look.bun || look.side || look.bald || look.cap) {
    const c = mesh(new THREE.SphereGeometry(0.5, 24, 16, 0, Math.PI * 2, 0, Math.PI * (look.bald ? 0.62 : 0.5)), hair, 0, look.bald ? -0.05 : 0.02, -0.07)
    c.rotation.x = look.bald ? -1.25 : -0.45; head.add(c)
    if (look.bun) head.add(ball(0.24, hair, 0, 0.42, -0.32), ball(0.14, hair, -0.4, 0.02, 0.12), ball(0.14, hair, 0.4, 0.02, 0.12))
  }
  if (look.stache) head.add(ball(0.1, hair, -0.09, -0.13, 0.44), ball(0.1, hair, 0.09, -0.13, 0.44))
  if (look.beard) for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; head.add(ball(0.14, hair, Math.cos(a) * 0.36, -0.14 - Math.sin(a) * 0.24, 0.26, true)) }
  const hatM = mat(color, { roughness: 0.4 }), hat = new THREE.Group()
  if (look.cap) { hat.add(mesh(new THREE.SphereGeometry(0.5, 24, 12, 0, 7, 0, 1.4), hatM, 0, 0, 0), rbox(0.6, 0.07, 0.4, 0.03, hatM, 0, 0.02, 0.46)); hat.position.set(0, 0.16, 0) }
  else { hat.add(mesh(new THREE.ConeGeometry(0.27, 0.62, 24), hatM, 0, 0.31, 0), ball(0.1, mat('#fff'), 0, 0.64, 0), mesh(new THREE.TorusGeometry(0.2, 0.045, 8, 20).rotateX(Math.PI / 2), mat('#fff'), 0, 0.15, 0)); hat.position.set(0.08, 0.42, 0); hat.rotation.z = -0.16 }
  head.add(hat)
  g.add(body)
  const ring = mesh(new THREE.TorusGeometry(0.62, 0.085, 10, 36), mat(color, { emissive: color, emissiveIntensity: 0.55 }), 0, 0.06, 0); ring.rotation.x = Math.PI / 2; g.add(ring)
  g.userData = { body, head, phase: Math.random() * 6 }
  return g
}

export function portrait(type, color) {
  if (!portrait.r) {
    portrait.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); portrait.r.setSize(192, 192)
    portrait.r.toneMapping = THREE.NeutralToneMapping; portrait.r.toneMappingExposure = 0.75
  }
  const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(26, 1, 0.1, 20)
  s.add(new THREE.HemisphereLight('#fff', '#c9a0ff', 2.4)); const l = new THREE.DirectionalLight('#fff', 2.6); l.position.set(2, 3, 4); s.add(l)
  s.add(makePawn(type, color)); c.position.set(0.7, 2.05, 4.2); c.lookAt(0.02, 1.72, 0)
  portrait.r.render(s, c)
  return portrait.r.domElement.toDataURL()
}

const FACE = { 1: V(0, 0, 1), 6: V(0, 0, -1), 2: V(0, 1, 0), 5: V(0, -1, 0), 3: V(1, 0, 0), 4: V(-1, 0, 0) }
function makeDie(color) {
  const pips = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]], 5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]] }
  const face = n => new THREE.MeshStandardMaterial({ roughness: 0.3, emissive: '#fff', emissiveIntensity: 0.18, map: canvasTexture(256, 256, c => { c.fillStyle = '#fffaf2'; c.fillRect(0, 0, 256, 256); c.fillStyle = color; for (const [x, y] of pips[n]) { c.beginPath(); c.arc(64 + x * 64, 64 + y * 64, n === 1 ? 40 : 25, 0, 7); c.fill() } }) })
  const m = new THREE.Mesh(new RoundedBoxGeometry(1.25, 1.25, 1.25, 5, 0.2), [3, 4, 2, 5, 1, 6].map(face))
  m.castShadow = true
  return m
}

let dice = []
export function showDice(id, count, color) {
  hideDice()
  const p = pawns[id].position
  dice = Array.from({ length: count }, (_, i) => {
    const d = makeDie(color)
    d.position.set(p.x + (i - (count - 1) / 2) * 1.6, 3.9, p.z)
    d.userData = { spin: true, y: 3.9 }
    scene.add(d)
    return d
  })
}
export function hideDice() { dice.forEach(d => scene.remove(d)); dice = [] }
export async function hitDie(i, value, id) {
  const d = dice[i], b = pawns[id].position
  await tween(150, t => { b.y = Math.sin((t * Math.PI) / 2) * 0.95 })
  d.userData.spin = false
  const dir = camera.position.clone().sub(d.position).normalize(), from = d.quaternion.clone()
  const m = new THREE.Matrix4(), f = FACE[value], up = Math.abs(f.y) ? V(0, 0, -f.y) : V(0, 1, 0)
  const local = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, f), up, f)
  const x = new THREE.Vector3().crossVectors(V(0, 1, 0), dir).normalize(), y = new THREE.Vector3().crossVectors(dir, x)
  m.makeBasis(x, y, dir).multiply(local.invert())
  const to = new THREE.Quaternion().setFromRotationMatrix(m)
  tween(170, t => { b.y = Math.cos((t * Math.PI) / 2) * 0.95 })
  await tween(300, t => { d.quaternion.slerpQuaternions(from, to, Math.min(1, t * 1.6)); d.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.35) })
  b.y = 0
}

export const pawns = {}
const offsets = [[0, 0.45], [-0.95, -0.35], [0.95, -0.35], [0, -0.95], [-1.25, 0.65], [1.25, 0.65]]
export function addPawn(id, type, color, node) {
  const p = makePawn(type, color)
  pawns[id] = p; p.userData.node = node
  scene.add(p); arrange(node)
}
export function clearPawns() { for (const k in pawns) { scene.remove(pawns[k]); delete pawns[k] } }
function arrange(node, front) {
  const here = Object.keys(pawns).filter(k => pawns[k].userData.node === node)
  here.sort((a, b) => (b === String(front)) - (a === String(front)))
  here.forEach((k, i) => {
    const o = here.length === 1 ? [0, 0] : offsets[i], p = pawns[k], a = p.position.clone(), b = V(NODES[node].x + o[0], 0.22, NODES[node].z + o[1])
    if (a.lengthSq() === 0) p.position.copy(b)
    else if (a.distanceTo(b) > 0.05) tween(220, t => p.position.lerpVectors(a, b, t))
    p.userData.ry = 0
  })
}
export async function hop(id, node, ms = 330) {
  const p = pawns[id], old = p.userData.node, a = p.position.clone(), b = V(NODES[node].x, 0.22, NODES[node].z)
  p.userData.node = node
  p.userData.ry = Math.atan2(b.x - a.x, b.z - a.z)
  arrange(old)
  await tween(ms, t => { p.position.lerpVectors(a, b, t); p.position.y = 0.22 + Math.sin(t * Math.PI) * 1.15; p.userData.squash = Math.sin(t * Math.PI) * 0.12 })
  p.userData.squash = 0
}
export function settle(id) { arrange(pawns[id].userData.node, id); pawns[id].userData.ry = 0 }
export async function teleport(id, node) {
  const p = pawns[id]
  await tween(300, t => { p.scale.setScalar(1 - t * 0.98); p.rotation.y += 0.4 })
  const old = p.userData.node; p.userData.node = node
  p.position.set(NODES[node].x, 0.22, NODES[node].z); arrange(old)
  await tween(300, t => { p.scale.setScalar(0.02 + t * 0.98) })
  settle(id)
}
export async function cheer(id) { const p = pawns[id]; for (let i = 0; i < 2; i++) await tween(260, t => { p.position.y = 0.22 + Math.sin(t * Math.PI) * 0.9; p.userData.spinY = t * Math.PI * 2 }); p.position.y = 0.22; p.userData.spinY = 0 }
export async function sulk(id) { const p = pawns[id].userData; await tween(700, t => { p.shake = Math.sin(t * 40) * 0.12 * (1 - t) }); p.shake = 0 }

let bottle
function makeBottle() {
  const g = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: '#ffcf3f', metalness: 0.65, roughness: 0.22, emissive: '#ff9d00', emissiveIntensity: 0.55 }), b = new THREE.Group()
  b.add(mesh(new THREE.LatheGeometry([[0, 0], [0.46, 0], [0.5, 0.08], [0.5, 1.1], [0.42, 1.42], [0.2, 1.75], [0.17, 2.2], [0.22, 2.22], [0.22, 2.42], [0, 2.46]].map(p => new THREE.Vector2(...p)), 32), gold), cyl(0.515, 0.515, 0.6, mat('#fff7ef'), 0, 0.36, 0, 32), cyl(0.525, 0.525, 0.1, mat('#f2384a'), 0, 0.6, 0, 32))
  const ray = canvasTexture(8, 256, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,214,90,0)'); gr.addColorStop(1, 'rgba(255,214,90,.6)'); c.fillStyle = gr; c.fillRect(0, 0, w, h) })
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 14, 32, 1, true), new THREE.MeshBasicMaterial({ map: ray, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }))
  beam.position.y = 7
  g.add(b, beam, cyl(0.75, 0.85, 0.3, mat('#a04bff'), 0, 0, 0, 32))
  g.userData = { b }
  spinners.push([b, 1.4]); bobbers.push(t => { b.position.y = 0.75 + Math.sin(t * 2) * 0.16 })
  return g
}
function bottlePlace(node) {
  const n = NODES[node], m = NODES[n.next[0]], dx = m.x - n.x, dz = m.z - n.z, l = Math.hypot(dx, dz)
  const c = [1, -1].map(s => V(n.x + (-dz / l) * 1.95 * s, 0, n.z + (dx / l) * 1.95 * s))
  return c.sort((a, b) => pathDistance(b.x, b.z) - pathDistance(a.x, a.z) || Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]
}
export async function placeBottle(node, animate) {
  if (!bottle) { bottle = makeBottle(); scene.add(bottle) }
  bottle.visible = true
  const to = bottlePlace(node)
  if (!animate) { bottle.position.copy(to); return }
  await tween(350, t => bottle.scale.setScalar(1 - t * 0.98))
  bottle.position.copy(to)
  focusPoint(to)
  await wait(700)
  await tween(500, t => { bottle.scale.setScalar(0.02 + t * 0.98); bottle.position.y = (1 - t) * 6 })
  burst(to.x, 4, to.z, '#ffd34d', 60, 5)
}

export function burst(x, y, z, color, count = 130, power = 13) {
  if (bursts.length > 14) return
  const pos = new Float32Array(count * 3), vel = []
  for (let i = 0; i < count; i++) { const a = rnd(0, Math.PI * 2), u = rnd(-1, 1), s = Math.sqrt(1 - u * u), p = power * rnd(0.75, 1); vel.push(Math.cos(a) * s * p, u * p, Math.sin(a) * s * p); pos.set([x, y, z], i * 3) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  const pt = new THREE.Points(g, new THREE.PointsMaterial({ color, size: power > 8 ? 0.85 : 0.24, map: burst.dot ??= canvasTexture(32, 32, c => { const r = c.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(0.3, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, 32, 32) }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
  pt.frustumCulled = false
  scene.add(pt); bursts.push({ pt, vel, life: 0 })
}
const FIRE = ['#ff5aa5', '#ffd34d', '#7cf5b0', '#79b8ff', '#c48bff', '#ffffff']
let party = 0, nextFire = 1
export const fireworks = level => { party = level }

export function init(canvas) {
  scene = new THREE.Scene()
  scene.fog = new THREE.Fog('#2a1a4a', 70, 230)
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(quality ? 1 : Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = !quality
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 0.95
  camera = new THREE.PerspectiveCamera(46, 1, 0.1, 600)
  scene.add(new THREE.HemisphereLight('#cdbcff', '#6a4378', 1.35))
  const moon = new THREE.DirectionalLight('#ffe3d0', 1.9)
  moon.position.set(-14, 26, 16); moon.castShadow = true
  moon.shadow.mapSize.set(2048, 2048); moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.04
  Object.assign(moon.shadow.camera, { left: -36, right: 26, top: 24, bottom: -24, near: 1, far: 80 })
  scene.add(moon)
  sky(); city(); building(); railing(); furniture(); tiles()
  const size = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix() }
  addEventListener('resize', size); size()
  const loop = () => { tick(); requestAnimationFrame(loop) }
  loop()
  setInterval(() => { if (performance.now() - lastReal > 300) tick(true) }, 100)
}

function tick(noRender) {
  const real = performance.now(), dt = Math.min(noRender === true ? 0.12 : 0.05, (real - lastReal) / 1000) * (paused ? 0 : speed)
  lastReal = real; clock += dt * 1000
  const t = clock / 1000
  for (const w of [...tweens]) { const k = Math.min(1, (clock - w.start) / w.ms); w.fn(w.ease(k)); if (k >= 1) { tweens.delete(w); w.resolve() } }
  for (const f of [...tick.extra]) f(dt)
  if (noRender === true) return
  if (discoLeft > 0) {
    discoLeft -= dt
    lampor.forEach((l, i) => discoLeft > 0 ? l.color.setHSL((t * 0.9 + i * 0.27) % 1, 1, 0.55) : l.color.copy(l.userData.c))
    for (const k in pawns) pawns[k].userData.spinY = discoLeft > 0 ? Math.sin(t * 7 + k * 1.3) * 1.1 : 0
  }
  for (const [m, s] of spinners) m.rotation.y += dt * s
  for (const f of bobbers) f(t)
  for (const d of dice) if (d.userData.spin) { d.rotation.x += dt * 9; d.rotation.y += dt * 11; d.position.y = d.userData.y + Math.sin(t * 5) * 0.1 }
  for (const k in pawns) {
    const p = pawns[k], u = p.userData
    let d = (u.ry ?? 0) - p.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d))
    p.rotation.y += d * Math.min(1, dt * 12)
    u.body.rotation.y = u.spinY || 0
    u.body.rotation.z = Math.sin(t * 2.2 + u.phase) * 0.045 + (u.shake || 0)
    u.body.scale.set(1 - (u.squash || 0) * 0.5, 1 + (u.squash || 0) + Math.sin(t * 4.4 + u.phase) * 0.018, 1 - (u.squash || 0) * 0.5)
    u.head.rotation.z = Math.sin(t * 1.7 + u.phase * 2) * 0.08
  }
  nextFire -= dt
  if (nextFire < 0) {
    const close = cam.mode === 'follow'
    burst(rnd(-45, 45), close ? rnd(-6, 6) : rnd(6, 24), rnd(-75, -45), FIRE[Math.floor(rnd(0, 6))], party ? 150 : 100, party ? rnd(12, 19) : rnd(8, 13))
    nextFire = party ? rnd(0.12, 0.45) : rnd(1.6, 4)
  }
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i], a = b.pt.geometry.attributes.position; b.life += dt
    const drag = Math.exp(-dt * 1.7)
    for (let j = 0; j < a.count; j++) { for (let k = 0; k < 3; k++) { b.vel[j * 3 + k] *= drag; a.array[j * 3 + k] += b.vel[j * 3 + k] * dt } b.vel[j * 3 + 1] -= dt * 2.6 }
    a.needsUpdate = true; b.pt.material.opacity = Math.max(0, 1 - b.life / 2)
    if (b.life > 2) { scene.remove(b.pt); b.pt.geometry.dispose(); b.pt.material.dispose(); bursts.splice(i, 1) }
  }
  moveCamera(dt, t)
  renderer.render(scene, camera)
}
tick.extra = new Set()

function moveCamera(dt, t) {
  const wide = Math.max(1, 1.5 / camera.aspect)
  if (cam.mode === 'follow' && pawns[cam.target]) { const p = pawns[cam.target].position; cam.wantLook.set(p.x - 0.9, 1.4, p.z - 2.4); cam.wantPos.set(p.x - 0.9, 9.6 * wide, p.z + 13 * wide) }
  if (cam.mode === 'map') { const d = cam.low ? 1.06 : 1; cam.wantLook.set(-7, 0, cam.low ? 5.6 : 1.4); cam.wantPos.set(-7, 40 * wide * d, (cam.low ? 32 : 27) * wide * d) }
  if (cam.mode === 'view') { const a = Math.sin(t * 0.11) * 0.28; cam.wantLook.set(-3 + a * 6, 4.2, -14); cam.wantPos.set(-3 - Math.sin(a) * 34, 12.5, 24) }
  const k = 1 - Math.exp(-dt * (cam.mode === 'follow' ? 3.6 : 2.4))
  cam.pos.lerp(cam.wantPos, k); cam.look.lerp(cam.wantLook, k)
  camera.position.copy(cam.pos); camera.lookAt(cam.look)
}
export const follow = id => { cam.mode = 'follow'; cam.target = id }
export function lookAtMap() {
  const old = { mode: cam.mode, target: cam.target, low: cam.low, look: cam.wantLook.clone(), pos: cam.wantPos.clone() }
  cam.mode = 'map'; cam.low = false
  return () => { cam.mode = old.mode; cam.target = old.target; cam.low = old.low; cam.wantLook.copy(old.look); cam.wantPos.copy(old.pos) }
}
export const mapView = low => { cam.mode = 'map'; cam.low = low === true }
export function projectNode(n, up = 0.4) {
  const v = new THREE.Vector3(NODES[n].x, up, NODES[n].z).project(camera)
  return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]
}
export const partyView = () => { cam.mode = 'view' }
export const cameraMode = () => cam.mode
export function focusPoint(p) { cam.mode = 'point'; cam.wantLook.set(p.x - 0.9, 1.6, p.z); cam.wantPos.set(p.x - 0.9, 7.5, p.z + 11.5) }
export const focusNode = n => focusPoint(NODES[n])
const spotPoint = s => { const v = s.g.position.clone(); v.y += s.up; return v }
export function spotAt(x, y) {
  const ray = new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), camera)
  const hits = [...Object.keys(spots).map(k => [k, ray.ray.distanceToPoint(spotPoint(spots[k])) / spots[k].r]), ...Object.keys(pawns).map(k => ['pawn' + k, ray.ray.distanceToPoint(pawns[k].position.clone().setY(1.2)) / 0.9])]
  return hits.filter(h => h[1] < 1).sort((a, b) => a[1] - b[1])[0]?.[0] ?? null
}
export const spotScreen = k => { const v = spotPoint(spots[k]).project(camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight] }
export const nudge = k => {
  const g = spots[k].g, y = g.userData.y ??= g.position.y
  return tween(620, t => { const s = Math.sin(t * Math.PI); g.scale.setScalar(1 + s * 0.45); g.position.y = y + s * 0.9; g.rotation.z = Math.sin(t * Math.PI * 5) * 0.3 * (1 - t) })
}
export function project(id, up = 3) {
  const v = pawns[id].position.clone(); v.y += up; v.project(camera)
  return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]
}
