import path from 'node:path'
import type { Instance, Loader, MrSearchHit, MrSearchResult } from '../shared/types'
import { config } from './config'
import { ensureDir, safeJoin } from './fsutil'
import { downloadFile } from './http'
import { p } from './paths'
import { listMods } from './mods'
import { extractZip, readZipFile } from './zip'

const API = 'https://api.curseforge.com/v1'

export interface CfSearchParams {
  query?: string
  gameVersion?: string
  loader?: Loader
  kind?: 'mod' | 'modpack'
  offset?: number
  limit?: number
}

interface CfCategory {
  name?: string
}
interface CfAuthor {
  name?: string
}
interface CfMod {
  id?: number
  slug?: string
  name?: string
  summary?: string
  thumbImageUrl?: string
  defaultImageUrl?: string
  categories?: CfCategory[]
  authors?: CfAuthor[]
  downloads?: number
  dateModified?: string
  gameVersions?: string[]
  classId?: number
}
interface CfFile {
  id?: number
  modId?: number
  displayName?: string
  fileName?: string
  releaseType?: number
  downloadUrl?: string
  fileLength?: number
  gameVersions?: string[]
  sortableGameVersions?: { gameVersionName?: string; gameVersionTypeID?: number; name?: string }[]
}

function apiKey(): string {
  const key = String(config().get().settings.curseforgeKey ?? '').trim()
  if (!key) throw new Error('Добавьте CurseForge API-ключ в Настройки → CurseForge')
  return key
}

async function cf<T>(endpoint: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API}${endpoint}`, {
      headers: { 'x-api-key': apiKey(), 'User-Agent': 'RelaxLauncher', Accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    })
  } catch (e) {
    throw new Error(`CurseForge недоступен: ${(e as Error).message}`)
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error('CurseForge API-ключ недействителен или без доступа к поиску')
  }
  if (!res.ok) throw new Error(`CurseForge ответил ${res.status}`)
  return (await res.json()) as T
}

function loaderType(loader?: Loader): number {
  if (loader === 'forge') return 1
  if (loader === 'fabric') return 4
  if (loader === 'quilt') return 5
  if (loader === 'neoforge') return 6
  return 0
}

function hitOf(mod: CfMod): MrSearchHit {
  const categories = (mod.categories ?? []).map((c) => c.name ?? '').filter(Boolean)
  return {
    project_id: String(mod.id ?? ''),
    slug: mod.slug ?? '',
    title: mod.name ?? 'Мод',
    description: mod.summary ?? '',
    categories,
    display_categories: categories,
    client_side: 'required',
    server_side: 'optional',
    project_type: mod.classId === 4471 ? 'modpack' : 'mod',
    downloads: mod.downloads ?? 0,
    follows: 0,
    icon_url: mod.thumbImageUrl ?? mod.defaultImageUrl ?? null,
    date_modified: mod.dateModified ?? '',
    versions: mod.gameVersions ?? [],
    author: mod.authors?.[0]?.name ?? 'CurseForge',
  }
}

export async function cfSearch(params: CfSearchParams): Promise<MrSearchResult> {
  const searchParams = new URLSearchParams({
    gameId: '432',
    pageSize: String(Math.max(1, Math.min(50, params.limit ?? 24))),
    index: String(Math.max(0, params.offset ?? 0)),
    sortField: '4',
    sortOrder: 'desc',
  })
  if (params.query) searchParams.set('search', params.query)
  if (params.gameVersion) searchParams.set('gameVersion', params.gameVersion)
  const lt = loaderType(params.loader)
  if (lt) searchParams.set('modLoaderType', String(lt))
  // 6 — моды, 4471 — модпаки (CurseForge classId).
  searchParams.set('classId', params.kind === 'modpack' ? '4471' : '6')

  const data = await cf<{ data?: CfMod[]; pagination?: { totalCount?: number } }>(
    `/mods/search?${searchParams.toString()}`,
  )
  const hits = (data.data ?? []).map(hitOf)
  return {
    hits,
    offset: params.offset ?? 0,
    limit: params.limit ?? 24,
    total_hits: data.pagination?.totalCount ?? hits.length,
  }
}

function fileMatches(file: CfFile, mcVersion?: string, loader?: Loader): boolean {
  if (mcVersion && file.gameVersions?.length && !file.gameVersions.includes(mcVersion)) return false
  if (loader && file.sortableGameVersions?.length) {
    const ok = file.sortableGameVersions.some((v) => {
      const name = String(v.name ?? v.gameVersionName ?? '').toLowerCase()
      if (loader === 'forge') return name.includes('forge') && !name.includes('neoforge')
      if (loader === 'fabric') return name.includes('fabric')
      if (loader === 'quilt') return name.includes('quilt')
      if (loader === 'neoforge') return name.includes('neoforge')
      return true
    })
    if (!ok) return false
  }
  return true
}

async function pickFile(modId: number, mcVersion?: string, loader?: Loader): Promise<CfFile> {
  const data = await cf<{ data?: CfFile[] }>(`/mods/${modId}/files`)
  const files = (data.data ?? []).filter((f) => fileMatches(f, mcVersion, loader))
  const chosen = files.find((f) => f.releaseType === 1) ?? files[0]
  if (!chosen?.downloadUrl) throw new Error('Для этого мода нет подходящего файла CurseForge')
  return chosen
}

export async function cfInstallMod(instanceId: string, projectId: string): Promise<void> {
  const cfg = config()
  const instance = cfg.getInstance(instanceId)
  if (instance.loader === 'vanilla') throw new Error('Vanilla-сборка не поддерживает моды')
  const modId = Number(projectId)
  if (!Number.isFinite(modId)) throw new Error('Некорректный id мода CurseForge')
  const file = await pickFile(modId, instance.mcVersion, instance.loader)
  const dir = path.join(p.instance(instanceId), 'mods')
  await ensureDir(dir)
  const filename = path.basename(file.fileName ?? `curseforge-${file.id}.jar`)
  await downloadFile(file.downloadUrl!, safeJoin(dir, filename), { size: file.fileLength })
  await listMods(instanceId)
}

interface CfManifest {
  minecraft?: { version?: string; modLoaders?: { id?: string }[] }
  files?: { projectID?: number; fileID?: number; required?: boolean }[]
  name?: string
  version?: string
}

function loaderFromManifest(manifest: CfManifest): Loader {
  const value = String(manifest.minecraft?.modLoaders?.[0]?.id ?? '').toLowerCase()
  if (value.startsWith('neoforge')) return 'neoforge'
  if (value.startsWith('quilt')) return 'quilt'
  if (value.startsWith('fabric')) return 'fabric'
  if (value.startsWith('forge')) return 'forge'
  return 'vanilla'
}

export async function cfInstallModpack(projectId: string): Promise<Instance> {
  const modId = Number(projectId)
  if (!Number.isFinite(modId)) throw new Error('Некорректный id сборки CurseForge')
  const file = await pickFile(modId)
  const cacheDir = path.join(p.cache(), 'curseforge')
  await ensureDir(cacheDir)
  const zipPath = path.join(cacheDir, `cf-${modId}-${file.id ?? 'latest'}.zip`)
  await downloadFile(file.downloadUrl!, zipPath, { size: file.fileLength })

  const raw = readZipFile(zipPath, 'manifest.json')
  if (!raw) throw new Error('В архиве CurseForge нет manifest.json')
  const manifest = JSON.parse(raw.toString('utf8')) as CfManifest
  const mcVersion = String(manifest.minecraft?.version ?? '')
  if (!mcVersion) throw new Error('Манифест CurseForge не содержит версию Minecraft')
  const loader = loaderFromManifest(manifest)

  const cfg = config()
  const instance = cfg.createInstance({
    name: String(manifest.name ?? `CurseForge ${modId}`).slice(0, 60),
    mcVersion,
    loader,
    icon: '📦',
  })
  await ensureDir(p.instance(instance.id))

  const files = (manifest.files ?? []).filter((f) => f.required !== false && f.projectID && f.fileID)
  for (const entry of files) {
    try {
      const data = await cf<{ data?: CfFile }>(
        `/mods/${entry.projectID}/files/${entry.fileID}`,
      )
      const target = data.data?.downloadUrl
      if (!target) continue
      const dest = safeJoin(p.instance(instance.id), `mods/cf-${entry.projectID}-${entry.fileID}.jar`)
      await ensureDir(path.dirname(dest))
      await downloadFile(target, dest)
    } catch (e) {
      console.warn('[curseforge] пропущен файл', entry.projectID, (e as Error).message)
    }
  }
  await extractZip(zipPath, p.instance(instance.id), {
    prefix: 'overrides/',
    onProgress: () => {},
  })
  return instance
}

export async function cfStatus(): Promise<{ configured: boolean; error?: string }> {
  try {
    await cf('/mods/search?gameId=432&pageSize=1')
    return { configured: true }
  } catch (e) {
    return { configured: false, error: (e as Error).message }
  }
}

export function hasCfKey(): boolean {
  return Boolean(String(config().get().settings.curseforgeKey ?? '').trim())
}

