// Gera os ícones PNG do PWA sem dependências: desenha o passarinho
// pixel a pixel e codifica o PNG na mão (zlib do Node + chunks manuais).
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
mkdirSync(root, { recursive: true })

// ---------- codificador PNG ----------
const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})

function crc32(buf) {
  let c = -1
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function encodePNG(width, height, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  // linhas com filtro 0
  const raw = Buffer.alloc(height * (width * 4 + 1))
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---------- desenho ----------
const inEllipse = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1

function drawIcon(S) {
  const px = Buffer.alloc(S * S * 4)
  const set = (x, y, r, g, b) => {
    const i = (y * S + x) * 4
    px[i] = r
    px[i + 1] = g
    px[i + 2] = b
    px[i + 3] = 255
  }
  const u = S / 100 // unidades relativas

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // céu pastel em gradiente
      const t = y / S
      let r = 170 + t * 60
      let g = 220 + t * 25
      let b = 245 + t * 8
      // sol
      if (inEllipse(x, y, 76 * u, 22 * u, 11 * u, 11 * u)) [r, g, b] = [255, 236, 178]
      // colinas listradas pastéis
      const hill = 78 * u - 14 * u * Math.sin((x / S) * Math.PI * 1.7)
      if (y > hill) {
        const band = Math.floor((x * 0.86 + y * 0.5) / (9 * u)) % 3
        ;[r, g, b] = band === 0 ? [177, 224, 165] : band === 1 ? [149, 205, 141] : [211, 238, 188]
      }
      // passarinho (corpo menta pastel, barriga creme, olho, bico)
      if (inEllipse(x, y, 47 * u, 50 * u, 21 * u, 18 * u)) [r, g, b] = [143, 217, 200]
      if (inEllipse(x, y, 51 * u, 56 * u, 14 * u, 11 * u)) [r, g, b] = [255, 250, 240]
      if (inEllipse(x, y, 38 * u, 52 * u, 11 * u, 6 * u)) [r, g, b] = [109, 188, 171] // asa
      if (inEllipse(x, y, 56 * u, 43 * u, 5.2 * u, 5.2 * u)) [r, g, b] = [255, 255, 255]
      if (inEllipse(x, y, 58 * u, 43 * u, 2.4 * u, 2.4 * u)) [r, g, b] = [90, 76, 84]
      // bico: triângulo
      const bx = 66 * u
      if (x >= bx && x <= bx + 10 * u) {
        const half = 4 * u * (1 - (x - bx) / (10 * u))
        if (Math.abs(y - 48 * u) <= half) [r, g, b] = [255, 186, 122]
      }
      set(x, y, Math.round(r), Math.round(g), Math.round(b))
    }
  }
  return encodePNG(S, S, px)
}

for (const [name, size] of [
  ['icon-512.png', 512],
  ['icon-192.png', 192],
  ['apple-touch-icon.png', 180],
]) {
  writeFileSync(join(root, name), drawIcon(size))
  console.log(`✓ ${name} (${size}×${size})`)
}
