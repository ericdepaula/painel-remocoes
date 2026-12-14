// Gera os ícones do PWA (public/icon-192.png e public/icon-512.png) sem dependências nem
// downloads: PNG RGB montado à mão com zlib. Fundo = --ink do protótipo (#111417) e uma cruz
// vermelha (--red, #e8251a) no centro. Uso: node scripts/gerar-icones.mjs (spec 5.5).
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const FUNDO = [0x11, 0x14, 0x17]
const CRUZ = [0xe8, 0x25, 0x1a]

// CRC-32 (polinômio do PNG) de cada chunk.
const TABELA = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = TABELA[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(tipo, dados) {
  const t = Buffer.from(tipo, 'ascii')
  const len = Buffer.alloc(4); len.writeUInt32BE(dados.length)
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, dados])))
  return Buffer.concat([len, t, dados, crc])
}

function png(tam) {
  const braco = Math.round(tam * 0.14) // meia largura do braço da cruz
  const ext = Math.round(tam * 0.32)   // meio comprimento da cruz
  const meio = tam / 2
  const linhas = []
  for (let y = 0; y < tam; y++) {
    const linha = Buffer.alloc(1 + tam * 3) // byte 0 = filtro "none"
    for (let x = 0; x < tam; x++) {
      const dx = Math.abs(x + 0.5 - meio), dy = Math.abs(y + 0.5 - meio)
      const naCruz = (dx <= braco && dy <= ext) || (dy <= braco && dx <= ext)
      const [r, g, b] = naCruz ? CRUZ : FUNDO
      linha[1 + x * 3] = r; linha[2 + x * 3] = g; linha[3 + x * 3] = b
    }
    linhas.push(linha)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(tam, 0); ihdr.writeUInt32BE(tam, 4)
  ihdr[8] = 8; ihdr[9] = 2 // 8 bits, RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(linhas))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

for (const tam of [192, 512]) {
  writeFileSync(join(raiz, 'public', `icon-${tam}.png`), png(tam))
  console.log(`public/icon-${tam}.png`)
}
