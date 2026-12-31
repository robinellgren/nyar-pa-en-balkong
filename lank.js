const RELAYS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt']
const ABC = 'abcdefghijkmnpqrstuvwxyz23456789'
const enc = new TextEncoder(), dec = new TextDecoder()

export const random = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => ABC[x % 32]).join('')
export const newRoom = () => random(10) + '.' + random(26)
export const validRoom = r => /^[a-z2-9]{10}\.[a-z2-9]{26}$/.test(r)
export const possible = () => !!(globalThis.crypto?.subtle && globalThis.WebSocket)

const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b] }
function packet(type, parts) {
  const size = parts.reduce((s, p) => s + p.length, 0), len = []
  let n = size
  do { let b = n & 127; n >>= 7; if (n) b |= 128; len.push(b) } while (n)
  const out = new Uint8Array(1 + len.length + size)
  out[0] = type; out.set(len, 1)
  let at = 1 + len.length
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
function join(a, b) { const c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c }

function relay(url, topic, receive, status) {
  let ws, ready = false, buf = new Uint8Array(0), heard = 0, delay = 800, timer
  const again = () => {
    if (ready) { ready = false; status() }
    clearTimeout(timer); timer = setTimeout(dial, delay); delay = Math.min(8000, delay * 1.7)
  }
  function dial() {
    clearTimeout(timer)
    const s = ws = new WebSocket(url, 'mqtt'); s.binaryType = 'arraybuffer'; buf = new Uint8Array(0); heard = Date.now()
    const slow = setTimeout(() => { if (ws === s && !ready) { s.onclose = null; s.close(); again() } }, 7000)
    s.onopen = () => s.send(packet(16, [str('MQTT'), [4, 2, 0, 40], str('mk' + random(16))]))
    s.onclose = () => { clearTimeout(slow); if (ws === s) again() }
    s.onmessage = e => {
      heard = Date.now(); buf = join(buf, new Uint8Array(e.data))
      while (buf.length > 1) {
        let len = 0, shift = 0, i = 1, b
        do { if (i >= buf.length) return; b = buf[i++]; len |= (b & 127) << shift; shift += 7 } while (b & 128)
        if (buf.length < i + len) return
        const type = buf[0] >> 4, body = buf.slice(i, i + len); buf = buf.slice(i + len)
        if (type === 2) { if (body[1]) { s.close(); return } s.send(packet(130, [[0, 1], str(topic), [0]])) }
        if (type === 9) { clearTimeout(slow); ready = true; delay = 800; status() }
        if (type === 3) receive(body.slice(2 + (body[0] << 8 | body[1])))
      }
    }
  }
  setInterval(() => {
    if (!ready) return
    if (Date.now() - heard > 40000) { ws.onclose = null; ws.close(); again(); return }
    ws.send(new Uint8Array([192, 0]))
  }, 15000)
  dial()
  return {
    get ready() { return ready },
    publish(to, payload) { if (ready && ws.readyState === 1) ws.send(packet(48, [str(to), payload])) },
    check(force) {
      if (force && ready) { ready = false; status(); ws.onclose = null; ws.close(); dial(); return }
      if (!ready) { delay = 800; if (ws.readyState > 1) dial(); return }
      const mark = Date.now()
      try { ws.send(new Uint8Array([192, 0])) } catch {}
      setTimeout(() => { if (ready && heard < mark) { ws.onclose = null; ws.close(); delay = 200; again() } }, 2500)
    },
  }
}

export async function openLink(roomKey, side, onMessage, onStatus = () => {}) {
  const [room, secret] = roomKey.split('.'), base = `mk27/${room}/`
  const key = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(secret)), 'AES-GCM', false, ['encrypt', 'decrypt'])
  const seen = new Set()
  const receive = async data => {
    try {
      const msg = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12))))
      if (seen.has(msg.i)) return
      seen.add(msg.i); if (seen.size > 600) seen.delete(seen.values().next().value)
      onMessage(msg)
    } catch (e) { if (e.name !== 'OperationError' && !(e instanceof SyntaxError)) throw e }
  }
  const status = () => onStatus(relays.filter(r => r.ready).length)
  const relays = []
  for (const url of RELAYS) relays.push(relay(url, base + side, receive, status))
  let hid = 0
  const check = () => {
    if (document.visibilityState !== 'visible') { hid = Date.now(); return }
    const force = hid && Date.now() - hid > 8000; hid = 0
    relays.forEach(r => r.check(force))
  }
  document.addEventListener('visibilitychange', check); addEventListener('online', check); addEventListener('pageshow', check)
  return {
    get ready() { return relays.some(r => r.ready) },
    async send(to, msg) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify({ ...msg, i: random(10) }))))
      const payload = join(iv, body)
      relays.forEach(r => r.publish(base + to, payload))
    },
  }
}
