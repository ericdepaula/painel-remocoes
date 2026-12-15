// Gera os ícones do sistema sem dependências nem downloads (PNG RGBA montado à mão com zlib,
// com antisserrilhado por supersampling). Identidade InSaúde, sem a logo:
//   fundo ardósia #434F55 + cruz com braço vertical verde #ABCF84 e horizontal azul #6D9BB1,
//   cruzamento em verde-azulado #1E7F76 (lembra as formas sobrepostas da marca).
// Saídas (public/):
//   icon-192.png, icon-512.png  -> app instalado (Android/desktop), "any" e "maskable"
//   icon-180.png                -> iPhone/iPad (apple-touch-icon)
//   badge-96.png                -> ícone pequeno da barra de notificações do Android (branco sobre transparente)
//   favicon.svg                 -> aba do navegador (vetorial)
// Uso: node scripts/gerar-icones.mjs
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const ARDOSIA = [0x43, 0x4f, 0x55, 255]
const VERDE = [0xab, 0xcf, 0x84, 255]
const AZUL = [0x6d, 0x9b, 0xb1, 255]
const CRUZAMENTO = [0x1e, 0x7f, 0x76, 255]
const BRANCO = [255, 255, 255, 255]
const VAZIO = [0, 0, 0, 0]

// Geometria em coordenadas 0..1. A cruz ocupa o centro (cabe na zona segura de 80% dos ícones "maskable").
const BRACO = 0.115 // meia largura do braço
const EXT = 0.30    // meio comprimento do braço
// Pílula (retângulo de pontas arredondadas) centrada em (0.5, 0.5).
function naPilula(x, y, vertical) {
  const [dx, dy] = vertical ? [Math.abs(x - 0.5), Math.abs(y - 0.5)] : [Math.abs(y - 0.5), Math.abs(x - 0.5)]
  if (dx > BRACO) return false
  if (dy <= EXT - BRACO) return true
  const cy = dy - (EXT - BRACO)
  return dx * dx + cy * cy <= BRACO * BRACO
}

function corIcone(x, y) {
  const v = naPilula(x, y, true), h = naPilula(x, y, false)
  if (v && h) return CRUZAMENTO
  if (v) return VERDE
  if (h) return AZUL
  return ARDOSIA
}
const corBadge = (x, y) => (naPilula(x, y, true) || naPilula(x, y, false) ? BRANCO : VAZIO)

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

function png(tam, cor, amostras = 4) {
  const linhas = []
  for (let y = 0; y < tam; y++) {
    const linha = Buffer.alloc(1 + tam * 4) // byte 0 = filtro "none"
    for (let x = 0; x < tam; x++) {
      const soma = [0, 0, 0, 0]
      for (let sy = 0; sy < amostras; sy++) for (let sx = 0; sx < amostras; sx++) {
        const c = cor((x + (sx + 0.5) / amostras) / tam, (y + (sy + 0.5) / amostras) / tam)
        soma[0] += c[0] * c[3]; soma[1] += c[1] * c[3]; soma[2] += c[2] * c[3]; soma[3] += c[3]
      }
      const a = soma[3]
      const o = 1 + x * 4
      linha[o] = a ? Math.round(soma[0] / a) : 0
      linha[o + 1] = a ? Math.round(soma[1] / a) : 0
      linha[o + 2] = a ? Math.round(soma[2] / a) : 0
      linha[o + 3] = Math.round(a / (amostras * amostras))
    }
    linhas.push(linha)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(tam, 0); ihdr.writeUInt32BE(tam, 4)
  ihdr[8] = 8; ihdr[9] = 6 // 8 bits, RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(linhas))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const hex = (c) => '#' + c.slice(0, 3).map((n) => n.toString(16).padStart(2, '0')).join('')
const p = (n) => +(n * 64).toFixed(2)
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="14" fill="${hex(ARDOSIA)}"/>
<rect x="${p(0.5 - BRACO)}" y="${p(0.5 - EXT)}" width="${p(2 * BRACO)}" height="${p(2 * EXT)}" rx="${p(BRACO)}" fill="${hex(VERDE)}"/>
<rect x="${p(0.5 - EXT)}" y="${p(0.5 - BRACO)}" width="${p(2 * EXT)}" height="${p(2 * BRACO)}" rx="${p(BRACO)}" fill="${hex(AZUL)}"/>
<rect x="${p(0.5 - BRACO)}" y="${p(0.5 - BRACO)}" width="${p(2 * BRACO)}" height="${p(2 * BRACO)}" fill="${hex(CRUZAMENTO)}"/>
</svg>
`

const saidas = [
  ['icon-192.png', png(192, corIcone)],
  ['icon-512.png', png(512, corIcone)],
  ['icon-180.png', png(180, corIcone)],
  ['badge-96.png', png(96, corBadge)],
  ['favicon.svg', svg],
]
for (const [nome, dados] of saidas) {
  writeFileSync(join(raiz, 'public', nome), dados)
  console.log(`public/${nome}`)
}
