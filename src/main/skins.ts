import { dialog } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { Account, AppState } from '../shared/types'
import { config } from './config'
import { ensureDir } from './fsutil'
import { p } from './paths'
import { writeZip, type ZipWriteEntry } from './zip'

const SKIN_PACK = 'relax-skin.zip'

function isPng(file: string): boolean {
  return /\.png$/i.test(file)
}

async function pickPng(): Promise<string | null> {
  const picked = await dialog.showOpenDialog({
    title: 'Выбрать PNG-текстуру',
    filters: [{ name: 'PNG', extensions: ['png'] }],
    properties: ['openFile'],
  })
  if (picked.canceled || picked.filePaths.length === 0) return null
  const file = picked.filePaths[0]
  if (!isPng(file)) throw new Error('Нужна текстура в формате PNG')
  return file
}

async function storeFile(source: string, name: string): Promise<string> {
  const dir = p.skins()
  await ensureDir(dir)
  const target = path.join(dir, name)
  await fs.promises.copyFile(source, target)
  return name
}

function update(id: string, patch: Partial<Account>): AppState {
  return config().updateAccount(id, patch)
}

export async function setAccountSkin(id: string, model?: string): Promise<AppState> {
  const source = await pickPng()
  if (!source) return config().state()
  const raw = await fs.promises.readFile(source)
  if (raw.length > 4 * 1024 * 1024) throw new Error('PNG слишком большой — максимум 4 МБ')
  if (raw.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Это не PNG-файл')
  const file = await storeFile(source, `${id}-skin.png`)
  return update(id, { skinFile: file, skinModel: model === 'slim' ? 'slim' : 'classic' })
}

export function removeAccountSkin(id: string): AppState {
  const account = config().get().accounts.find((a) => a.id === id)
  if (account?.skinFile) {
    fs.promises.rm(path.join(p.skins(), account.skinFile), { force: true }).catch(() => {})
  }
  return update(id, { skinFile: null })
}

export async function setAccountCape(id: string): Promise<AppState> {
  const source = await pickPng()
  if (!source) return config().state()
  const raw = await fs.promises.readFile(source)
  if (raw.length > 4 * 1024 * 1024) throw new Error('PNG слишком большой — максимум 4 МБ')
  if (raw.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Это не PNG-файл')
  const file = await storeFile(source, `${id}-cape.png`)
  return update(id, { capeFile: file })
}

export function removeAccountCape(id: string): AppState {
  const account = config().get().accounts.find((a) => a.id === id)
  if (account?.capeFile) {
    fs.promises.rm(path.join(p.skins(), account.capeFile), { force: true }).catch(() => {})
  }
  return update(id, { capeFile: null })
}

/** Картинки для предпросмотра в интерфейсе. */
export async function customSkinImages(id: string): Promise<{ skin: string | null; cape: string | null }> {
  const account = config().get().accounts.find((a) => a.id === id)
  const read = async (file?: string | null) => {
    if (!file) return null
    try {
      const data = await fs.promises.readFile(path.join(p.skins(), file))
      return `data:image/png;base64,${data.toString('base64')}`
    } catch {
      return null
    }
  }
  return { skin: await read(account?.skinFile), cape: await read(account?.capeFile) }
}

/** Формат ресурс-пака должен соответствовать версии Minecraft, иначе игра его проигнорирует. */
function packFormat(mcVersion: string): number {
  const match = /^(\d+)\.(\d+)/.exec(mcVersion)
  const major = Number(match?.[1] ?? 1)
  const minor = Number(match?.[2] ?? 20)
  if (major > 1) return 48
  if (minor >= 21) return 48
  if (minor >= 20) return 15
  if (minor >= 19) return 9
  if (minor >= 18) return 8
  if (minor >= 17) return 7
  if (minor >= 16) return 6
  if (minor >= 15) return 5
  if (minor >= 14) return 4
  if (minor >= 13) return 4
  return 3
}

function setResourcePack(instanceId: string, enabled: boolean): void {
  const optionsFile = path.join(p.instance(instanceId), 'options.txt')
  let text = ''
  try {
    text = fs.readFileSync(optionsFile, 'utf8')
  } catch {
    if (!enabled) return
  }
  const name = `file/${SKIN_PACK}`
  const match = /^resourcePacks:(.*)$/m.exec(text)
  let list: string[] = []
  if (match) {
    list = match[1]
      .trim()
      .replace(/^\[|\]$/g, '')
      .split(',')
      .map((s) => s.trim().replace(/^"|"$/g, ''))
      .filter(Boolean)
  }
  list = list.filter((item) => item !== name)
  if (enabled) list.push(name)
  const line = `resourcePacks:[${list.map((item) => `"${item}"`).join(',')}]`
  const next = match ? text.replace(match[0], line) : `${text.trimEnd()}\n${line}\n`
  fs.writeFileSync(optionsFile, next)
}

/** Кладет скин/плащ офлайн-аккаунта в сборку как небольшой ресурс-пак. */
export async function applyCustomSkin(instanceId: string, account: Account): Promise<void> {
  const mcVersion = config().getInstance(instanceId).mcVersion
  const skin = account.skinFile ? path.join(p.skins(), account.skinFile) : null
  if (!skin || !fs.existsSync(skin)) {
    setResourcePack(instanceId, false)
    return
  }

  const dir = path.join(p.instance(instanceId), 'resourcepacks')
  await ensureDir(dir)
  const entries: ZipWriteEntry[] = [
    {
      name: 'pack.mcmeta',
      data: Buffer.from(
        `${JSON.stringify(
          { pack: { pack_format: packFormat(mcVersion), description: 'Relax Launcher skin' } },
          null,
          2,
        )}\n`,
      ),
    },
    {
      name: `textures/entity/${account.skinModel === 'slim' ? 'alex' : 'steve'}.png`,
      file: skin,
    },
  ]
  if (account.capeFile) {
    const cape = path.join(p.skins(), account.capeFile)
    if (fs.existsSync(cape)) entries.push({ name: 'textures/entity/cape.png', file: cape })
  }
  await fs.promises.rm(path.join(dir, SKIN_PACK), { force: true })
  await writeZip(path.join(dir, SKIN_PACK), entries)
  setResourcePack(instanceId, true)
}
