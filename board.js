const A = 18, B = 11, P = 2.7, COUNT = 28

function outlinePoint(t) {
  const s = Math.sin(t), c = Math.cos(t)
  return {
    x: A * Math.sign(s) * Math.abs(s) ** (2 / P),
    z: B * Math.sign(c) * Math.abs(c) ** (2 / P),
  }
}

function resample(points, count, closed) {
  const pts = closed ? [...points, points[0]] : points
  const len = [0]
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z))
  const total = len.at(-1), out = [], div = closed ? count : count - 1
  for (let k = 0, i = 1; k < count; k++) {
    const d = Math.min(total, (total * k) / div)
    while (i < len.length - 1 && len[i] < d) i++
    const f = (d - len[i - 1]) / (len[i] - len[i - 1] || 1)
    out.push({ x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * f })
  }
  return out
}

const bez = (a, b, c, d) => Array.from({ length: 200 }, (_, i) => {
  const t = i / 199, u = 1 - t
  const f = k => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k]
  return { x: f('x'), z: f('z') }
})

const dense = Array.from({ length: 1440 }, (_, i) => outlinePoint((i / 1440) * Math.PI * 2))
const outer = resample(dense, COUNT, true)

export const outerLine = dense
export const midLine = bez(outer[5], { x: 6, z: 1 }, { x: -6, z: 5 }, outer[20])
export const neighbourLine = bez(outer[21], { x: -30, z: -1 }, { x: -28, z: 18 }, outer[25])

const outerTypes = [
  'start', 'blue', 'chans', 'ljug', 'charad', 'blue', 'ljug',
  'red', 'bar', 'blue', 'charad', 'kupp', 'blue', 'chans',
  'bank', 'blue', 'red', 'ljug', 'charad', 'kasino', 'blue',
  'blue', 'ljug', 'kupp', 'bar', 'chans', 'charad', 'red',
]
const midTypes = ['red', 'ljug', 'blue', 'kasino', 'red', 'kupp', 'chans', 'charad']
const neighbourTypes = ['blue', 'kasino', 'ljug', 'blue', 'chans', 'blue']

export const NODES = outer.map((p, i) => ({ ...p, id: i, type: outerTypes[i], next: [(i + 1) % COUNT] }))

function addBranch(line, types, from, to) {
  const pts = resample(line, types.length + 2, false).slice(1, -1), first = NODES.length
  pts.forEach((p, i) => NODES.push({ ...p, id: first + i, type: types[i], next: [i === types.length - 1 ? to : first + i + 1] }))
  NODES[from].next.push(first)
  return first
}
export const MID = addBranch(midLine, midTypes, 5, 20)
export const NEIGHBOUR = addBranch(neighbourLine, neighbourTypes, 21, 25)

export const JUNCTIONS = {
  5: { title: 'Åt vilket håll?', names: { 6: 'Runt via stora balkongen', [MID]: 'Genväg genom vardagsrummet' } },
  21: { title: 'Åt vilket håll?', names: { 22: 'In genom balkongdörren', [NEIGHBOUR]: 'Smyg över till grannen' } },
}

export const BOTTLE_SPOTS = [1, 9, 12, 16, 27, MID + 2, NEIGHBOUR + 3]

export function distance(from, to) {
  const seen = new Map([[from, 0]]), queue = [from]
  while (queue.length) {
    const n = queue.shift()
    if (n === to) return seen.get(n)
    for (const m of NODES[n].next) if (!seen.has(m)) { seen.set(m, seen.get(n) + 1); queue.push(m) }
  }
  return Infinity
}

export const TYPES = {
  start: { name: 'Hallen', color: '#ffffff', ink: '#2a1745', text: 'Gå förbi och få 100 000 kr i nyårspeng.' },
  blue: { name: 'Klirr', color: '#2b8cff', ink: '#ffffff', text: 'Du får 50 000 kr.' },
  red: { name: 'Klant', color: '#f2384a', ink: '#ffffff', text: 'Du betalar 50 000 kr till banken.' },
  chans: { name: 'Vad som helst', color: '#2fbf71', ink: '#ffffff', text: 'Något händer. Bra eller dåligt.' },
  ljug: { name: 'Ljug', color: '#a04bff', ink: '#ffffff', text: 'Ljug bra och tjäna pengar på det.' },
  kupp: { name: 'Kupp', color: '#1c1830', ink: '#ffd34d', text: 'Råna ett annat lag.' },
  kasino: { name: 'Kasino', color: '#0f7a5a', ink: '#ffd34d', text: 'Avslöja en dealer som kanske ljuger.' },
  charad: { name: 'Charader', color: '#ff8a3d', ink: '#2a1745', text: 'En mimar, resten av laget gissar. Varje rätt ger 40 000 kr.' },
  bank: { name: 'Banken', color: '#ffc531', ink: '#2a1745', text: 'Gå förbi och sätt in 50 000 kr. Stanna här och ta hela potten.' },
  bar: { name: 'Baren', color: '#ff7fb6', ink: '#2a1745', text: 'Köp fuskgrejer när du går förbi.' },
}

export const ICONS = {
  blue: 'M9.500 3h5v6.500H21v5h-6.500V21h-5v-6.500H3v-5h6.500z',
  red: 'M3 9.300h18v5.400H3z',
  chans: 'M12 2C8 2 5.500 4.600 5.500 8.200h4.300c0-1.500.8-2.400 2.200-2.400 1.300 0 2.100.7 2.100 1.900 0 2.600-4.200 2.900-4.200 7.300h4.100c0-3 4.500-3.500 4.500-7.600C18.500 4.200 15.800 2 12 2zM9.700 17h4.500v4.600H9.700z',
  bank: 'M12 1.500 1.500 8v2.300h21V8zM4 12h3.600v6H4zm6.200 0h3.600v6h-3.600zm6.200 0H20v6h-3.600zM1.500 19.500h21v3h-21z',
  kasino: 'M12 1.500C9 6 2.500 9 2.500 14.200a4.300 4.300 0 0 0 7.600 2.700c0 2-.7 3.800-2.200 5.600h8.200c-1.500-1.800-2.200-3.600-2.200-5.600a4.300 4.300 0 0 0 7.600-2.700C21.500 9 15 6 12 1.500z',
  bar: 'M2 2.500h20l-8.300 10v6.700H18V22H6v-2.800h4.300v-6.700zM7.400 5.300l2 2.500h5.200l2-2.500z',
  ljug: 'M3 3.500c6 2 12 2 18 0 1.300 9.500-1.800 17.800-9 19C4.800 21.300 1.700 13 3 3.500zM6.300 10.200c1.100 1.900 3.500 1.900 4.600 0-1.100-1.700-3.500-1.700-4.600 0zm6.800 0c1.100 1.900 3.500 1.900 4.600 0-1.100-1.700-3.500-1.700-4.600 0zM7.500 14.500c.7 4.600 8.300 4.600 9 0-2.800 1.300-6.200 1.300-9 0z',
  kupp: 'M.8 8.600C4.500 5.400 9 6 12 8.200c3-2.200 7.500-2.800 11.200.4.200 5.700-2.800 9.200-6.300 9.200-2.400 0-3.400-2-4.900-2s-2.500 2-4.900 2c-3.500 0-6.500-3.500-6.300-9.200zM5.300 11.700c.9 2 3.600 2.200 4.700.4-1-1.500-3.400-1.900-4.700-.4zm8.700.4c1.100 1.800 3.800 1.600 4.700-.4-1.300-1.500-3.700-1.100-4.700.4z',
  charad: 'M12 1.400a3.200 3.200 0 1 1 0 6.400a3.200 3.200 0 1 1 0-6.400zM2.200 4.700l2.600-1.500 3.600 5.900h7.200l3.600-5.900 2.600 1.500-4.800 7.800v10.300h-3.300v-6.300h-3.400v6.300H7V12.500z',
  start: 'M4.500 1.500h2.800v21H4.500zM9 3h12.500l-3.800 5 3.800 5H9z',
  bottle: 'M9.800 1h4.400v5.300c0 2.200 3.300 3.200 3.300 7.200v7.700c0 1-.8 1.800-1.800 1.800H8.300c-1 0-1.800-.8-1.800-1.800v-7.700c0-4 3.300-5 3.300-7.200z',
  dubbel: 'M2.500 2h10A1.500 1.500 0 0 1 14 3.500v10a1.500 1.500 0 0 1-1.500 1.500h-10A1.500 1.500 0 0 1 1 13.500v-10A1.500 1.500 0 0 1 2.500 2zM5.800 8.500a1.700 1.700 0 1 0 3.400 0 1.700 1.700 0 1 0-3.400 0zM16 9h5.500A1.500 1.500 0 0 1 23 10.500v10a1.500 1.500 0 0 1-1.500 1.500h-10a1.500 1.500 0 0 1-1.500-1.500V17h3a3 3 0 0 0 3-3z',
  riggad: 'M4 2h16a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm8 2.800-2.100 4.700-5.100.5 3.800 3.400-1.100 5 4.500-2.600 4.500 2.600-1.100-5 3.800-3.400-5.100-.5z',
  tjuv: 'M.8 8.600C4.500 5.400 9 6 12 8.200c3-2.200 7.500-2.800 11.200.4.200 5.700-2.800 9.200-6.300 9.200-2.400 0-3.400-2-4.900-2s-2.500 2-4.900 2c-3.500 0-6.500-3.500-6.300-9.200zM5.300 11.700c.9 2 3.600 2.200 4.700.4-1-1.500-3.400-1.900-4.700-.4zm8.700.4c1.100 1.800 3.800 1.600 4.700-.4-1.300-1.500-3.700-1.100-4.700.4z',
}
