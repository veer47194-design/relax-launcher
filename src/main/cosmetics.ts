import fs from 'node:fs'
import path from 'node:path'
import { deflateSync } from 'node:zlib'
import { config } from './config'
import { safeJoin } from './fsutil'
import { p } from './paths'
import { writeZip, type ZipWriteEntry } from './zip'

export interface Cosmetic {
  id: string
  title: string
  description: string
  kind: 'weapon' | 'wings' | 'hat' | 'cape'
  icon: string
  colors: [string, string]
  frames: number
}

/** Косметика клиентская: меняет только ваши текстуры, другие игроки видят обычные предметы. */
export const COSMETICS: Cosmetic[] = [
  { id: 'ember-wings', title: 'Огненные крылья', description: 'Анимированные крылья вместо элитр', kind: 'wings', icon: '🪽', colors: ['#ff8a3d', '#7c2d12'], frames: 6 },
  { id: 'aurora-wings', title: 'Сияние Севера', description: 'Переливающиеся крылья', kind: 'wings', icon: '🪽', colors: ['#5eead4', '#1e3a8a'], frames: 6 },
  { id: 'flame-mace', title: 'Пламенная булава', description: 'Булава с бегущим пламенем', kind: 'weapon', icon: '🔨', colors: ['#fbbf24', '#b91c1c'], frames: 6 },
  { id: 'void-sword', title: 'Меч Бездны', description: 'Меч с пульсирующей гранью', kind: 'weapon', icon: '⚔️', colors: ['#a78bfa', '#312e81'], frames: 6 },
  { id: 'frost-spear', title: 'Ледяное копьё', description: 'Трезубец с ледяным узором', kind: 'weapon', icon: '🔱', colors: ['#bae6fd', '#0369a1'], frames: 6 },
  { id: 'crown-hat', title: 'Корона', description: 'Золотой шлем-корона', kind: 'hat', icon: '👑', colors: ['#fde68a', '#b45309'], frames: 4 },
  { id: 'wizard-hat', title: 'Шляпа чародея', description: 'Фиолетовая шляпа со звёздами', kind: 'hat', icon: '🎩', colors: ['#c4b5fd', '#4c1d95'], frames: 4 },
  { id: 'royal-cape', title: 'Королевский плащ', description: 'Плащ на месте элитры', kind: 'cape', icon: '🦅', colors: ['#f472b6', '#701a75'], frames: 6 },
  { id: 'shadow-cape', title: 'Плащ тени', description: 'Тёмный плащ с бегущим краем', kind: 'cape', icon: '🌑', colors: ['#94a3b8', '#0f172a'], frames: 6 },
  { id: 'sky-wings', title: 'Небесные крылья', description: 'Голубое оперение с мягким мерцанием', kind: 'wings', icon: '🕊️', colors: ['#bae6fd', '#1d4ed8'], frames: 6 },
  { id: 'dragon-wings', title: 'Драконий закат', description: 'Красные чешуйчатые крылья', kind: 'wings', icon: '🐉', colors: ['#fb7185', '#7f1d1d'], frames: 6 },
  { id: 'storm-mace', title: 'Громовая булава', description: 'Булава с электрической разрядкой', kind: 'weapon', icon: '🔨', colors: ['#a5f3fc', '#4338ca'], frames: 6 },
  { id: 'nature-sword', title: 'Меч леса', description: 'Зелёное лезвие с бегущим узором', kind: 'weapon', icon: '🌿', colors: ['#86efac', '#14532d'], frames: 6 },
  { id: 'gold-spear', title: 'Позолоченное копьё', description: 'Трезубец с тёплым отливом', kind: 'weapon', icon: '🔱', colors: ['#fde047', '#92400e'], frames: 6 },
  { id: 'emerald-crown', title: 'Изумрудная корона', description: 'Зелёный камень в золотом ободе', kind: 'hat', icon: '💎', colors: ['#6ee7b7', '#065f46'], frames: 4 },
  { id: 'hunter-hat', title: 'Шляпа следопыта', description: 'Коричневый головной убор', kind: 'hat', icon: '🎩', colors: ['#d6b08c', '#451a03'], frames: 4 },
  { id: 'star-cape', title: 'Звёздный плащ', description: 'Ткань с бегущими созвездиями', kind: 'cape', icon: '✨', colors: ['#fef08a', '#312e81'], frames: 6 },
  { id: 'mist-cape', title: 'Туманный плащ', description: 'Серый полупрозрачный узор', kind: 'cape', icon: '🌫️', colors: ['#e2e8f0', '#334155'], frames: 6 },
]

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer: Buffer): number {
  let c = 0xffffffff
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const header = Buffer.alloc(8)
  header.writeUInt32BE(data.length, 0)
  header.write(type, 4, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([header.subarray(4), data])), 0)
  return Buffer.concat([header, data, crc])
}

function hexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ]
}

/**
 * Минимальный RGBA PNG-кодер: COSMETICS генерируются на лету, без внешних зависимостей.
 * Кадры складываются вертикально и имеют размер width × width — именно так Minecraft
 * делит анимацию (.mcmeta), если указан только frametime.
 */
function makePng(width: number, frames: number, colors: [string, string], seed: number): Buffer {
  const [r1, g1, b1] = hexRgb(colors[0])
  const [r2, g2, b2] = hexRgb(colors[1])
  const height = width * frames
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1)
    raw[row] = 0 // filter: none
    const frame = Math.floor(y / width)
    const localY = y % width
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1)
      const v = localY / (width - 1)
      // Псевдо-3D: диагональный блик, тёмные края и бегущая волна.
      const bevel = Math.max(0, 1 - Math.hypot(u - 0.32, v - 0.28) * 1.7)
      const rim = Math.min(u, 1 - u, v, 1 - v) * 4
      const wave = Math.sin((u * 7 + frame * 1.3 + seed) * 0.9) * 0.5 + 0.5
      const shimmer = Math.max(0, 1 - Math.abs(u + v - 0.7 - frame * 0.18) * 5)
      let mix = Math.max(0, Math.min(1, 0.25 + wave * 0.35 + bevel * 0.45 + shimmer * 0.3))
      mix = Math.max(0, Math.min(1, mix * Math.min(1, 0.55 + rim * 0.8)))
      const highlight = bevel * 60 + shimmer * 35
      const idx = row + 1 + x * 4
      raw[idx] = Math.min(255, Math.round(r2 + (r1 - r2) * mix + highlight))
      raw[idx + 1] = Math.min(255, Math.round(g2 + (g1 - g2) * mix + highlight))
      raw[idx + 2] = Math.min(255, Math.round(b2 + (b1 - b2) * mix + highlight))
      raw[idx + 3] = 255
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export function cosmeticFiles(cosmetic: Cosmetic): ZipWriteEntry[] {
  const seed = cosmetic.id.length * 7
  // Один PNG со всеми кадрами, сложенными вертикально, + mcmeta.
  // Так анимация работает и на предметах, и на элитрах.
  const width = cosmetic.kind === 'weapon' ? 32 : 64
  const texture = makePng(width, cosmetic.frames, cosmetic.colors, seed)
  const entries: ZipWriteEntry[] = [
    {
      name: 'pack.mcmeta',
      data: Buffer.from(
        JSON.stringify(
          {
            pack: {
              pack_format: 15,
              supported_formats: [1, 999],
              description: `Relax Cosmetic — ${cosmetic.title}`,
            },
          },
          null,
          2,
        ),
        'utf8',
      ),
    },
  ]

  const add = (name: string) => {
    entries.push({ name, data: texture })
    entries.push({
      name: `${name}.mcmeta`,
      data: Buffer.from(JSON.stringify({ animation: { frametime: 5, interpolate: false } }), 'utf8'),
    })
  }

  switch (cosmetic.kind) {
    case 'wings':
      add('assets/minecraft/textures/entity/elytra.png')
      break
    case 'cape':
      add('assets/minecraft/textures/entity/elytra.png')
      break
    case 'hat':
      add('assets/minecraft/textures/models/armor/leather_layer_1.png')
      add('assets/minecraft/textures/models/armor/chainmail_layer_1.png')
      break
    case 'weapon': {
      const suffix =
        cosmetic.id === 'flame-mace'
          ? 'mace'
          : cosmetic.id === 'frost-spear'
            ? 'trident'
            : 'diamond_sword'
      add(`assets/minecraft/textures/item/${suffix}.png`)
      break
    }
  }
  return entries
}

function optionsPath(instanceId: string): string {
  return path.join(p.instance(instanceId), 'options.txt')
}

async function readOptions(instanceId: string): Promise<string> {
  try {
    return await fs.promises.readFile(optionsPath(instanceId), 'utf8')
  } catch {
    return ''
  }
}

async function writeOptions(instanceId: string, text: string): Promise<void> {
  await fs.promises.mkdir(p.instance(instanceId), { recursive: true })
  await fs.promises.writeFile(optionsPath(instanceId), text, 'utf8')
}

function packName(id: string): string {
  return `relax-cosmetic-${id}.zip`
}

export async function currentCosmetic(instanceId: string): Promise<string | null> {
  const text = await readOptions(instanceId)
  const line = text.split(/\r?\n/).find((l) => /^resourcePacks:/.test(l))
  if (!line) return null
  const found = COSMETICS.find((c) => line.includes(packName(c.id)))
  return found?.id ?? null
}

function cosmeticPackName(entry: string): boolean {
  return entry.includes('relax-cosmetic-')
}

async function readPackList(instanceId: string): Promise<string[]> {
  const text = await readOptions(instanceId)
  const match = /^resourcePacks:(.*)$/m.exec(text)
  if (!match) return []
  try {
    const value = JSON.parse(match[1])
    return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

async function setPackList(instanceId: string, packs: string[]): Promise<void> {
  const original = await readOptions(instanceId)
  const line = `resourcePacks:${JSON.stringify(packs)}`
  const next = /^resourcePacks:/m.test(original)
    ? original.replace(/^resourcePacks:.*$/m, line)
    : `${original.trimEnd()}${original.trimEnd() ? '\n' : ''}${line}\n`
  await writeOptions(instanceId, next)
}

export async function applyCosmetic(instanceId: string, id: string): Promise<void> {
  config().getInstance(instanceId)
  const cosmetic = COSMETICS.find((c) => c.id === id)
  if (!cosmetic) throw new Error('Косметика не найдена')
  const dir = path.join(p.instance(instanceId), 'resourcepacks')
  await fs.promises.mkdir(dir, { recursive: true })

  // Убираем предыдущие пакеты Relax, чтобы не накапливать их.
  for (const other of COSMETICS) {
    await fs.promises.rm(path.join(dir, packName(other.id)), { force: true }).catch(() => {})
  }
  await writeZip(safeJoin(dir, packName(id)), cosmeticFiles(cosmetic))

  // Сохраняем чужие ресурс-паки пользователя, если они были выбраны в options.txt.
  const packs = (await readPackList(instanceId)).filter((entry) => !cosmeticPackName(entry))
  packs.unshift(`file/${packName(id)}`)
  await setPackList(instanceId, packs)
}

export async function clearCosmetic(instanceId: string): Promise<void> {
  const dir = path.join(p.instance(instanceId), 'resourcepacks')
  for (const other of COSMETICS) {
    await fs.promises.rm(path.join(dir, packName(other.id)), { force: true }).catch(() => {})
  }
  const packs = (await readPackList(instanceId)).filter((entry) => !cosmeticPackName(entry))
  await setPackList(instanceId, packs)
}

