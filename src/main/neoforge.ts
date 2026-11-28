import fs from 'node:fs'
import path from 'node:path'
import { runInstaller } from './forge'
import { ensureDir, exists, validVersionJson } from './fsutil'
import { downloadFile } from './http'
import { selectJava } from './java'
import { getVersionJson } from './mojang'
import { p } from './paths'
import type { Progress } from './progress'

const MAVEN = 'https://maven.neoforged.net/releases/net/neoforged/neoforge'
const METADATA = `${MAVEN}/maven-metadata.xml`

export interface NeoForgeLoader {
  version: string
  stable: boolean
  channel: 'release' | 'latest'
}

/** NeoForge нумеруется по MC: 1.20.1 → 47.x, 1.20.2 → 20.2.x, 1.21.1 → 21.1.x. */
function prefixFor(mcVersion: string): string {
  if (mcVersion === '1.20.1') return '47.'
  const match = /^1\.(\d+)\.(\d+)/.exec(mcVersion)
  return match ? `${match[1]}.${match[2]}.` : `${mcVersion}.`
}

function compare(a: string, b: string): number {
  const nums = (v: string) => v.split(/[^\d]+/).filter(Boolean).map((x) => Number.parseInt(x, 10))
  const left = nums(a)
  const right = nums(b)
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

async function allVersions(): Promise<string[]> {
  const res = await fetch(METADATA, {
    headers: { 'User-Agent': 'RelaxLauncher' },
    signal: AbortSignal.timeout(20000),
  })
  if (!res.ok) throw new Error(`NeoForge ответил ${res.status}`)
  const xml = await res.text()
  return [...xml.matchAll(/<version>([^<]+)<\/version>/g)]
    .map((m) => m[1].trim())
    .filter((v) => v && !/SNAPSHOT/i.test(v))
}

export async function neoforgeLoaders(mcVersion: string): Promise<NeoForgeLoader[]> {
  const prefix = prefixFor(mcVersion)
  const versions = (await allVersions())
    .filter((v) => v.startsWith(prefix))
    .sort(compare)
  if (versions.length === 0) return []
  const stable = versions.filter((v) => !/beta|alpha|rc|preview/i.test(v))
  const recommended = stable[stable.length - 1] ?? versions[versions.length - 1]
  const list: NeoForgeLoader[] = [{ version: recommended, stable: true, channel: 'release' }]
  const latest = versions[versions.length - 1]
  if (latest !== recommended) list.push({ version: latest, stable: false, channel: 'latest' })
  return list
}

export async function latestNeoforgeLoader(mcVersion: string): Promise<string> {
  const list = await neoforgeLoaders(mcVersion)
  if (list.length === 0) throw new Error(`NeoForge пока не поддерживает Minecraft ${mcVersion}`)
  return list[0].version
}

/**
 * Ставит NeoForge официальным installer'ом в общую папку данных —
 * дальше используется обычный механизм запуска (inheritsFrom).
 */
export async function ensureNeoforgeVersion(
  mcVersion: string,
  loaderVersion: string | undefined,
  progress: Progress,
  javaPathOverride?: string | null,
): Promise<{ id: string; loader: string }> {
  const loader = loaderVersion || (await latestNeoforgeLoader(mcVersion))
  const id = `${mcVersion}-neoforge-${loader}`
  const jsonPath = path.join(p.version(id), `${id}.json`)
  if (await validVersionJson(jsonPath)) return { id, loader }
  if (await exists(jsonPath)) await fs.promises.rm(jsonPath, { force: true }).catch(() => {})

  await ensureDir(path.dirname(jsonPath))
  const cacheDir = path.join(p.cache(), 'neoforge', `${mcVersion}-${loader}`)
  await ensureDir(cacheDir)
  const installer = path.join(cacheDir, `neoforge-${loader}-installer.jar`)
  if (!(await exists(installer))) {
    progress.phase('forge', 1)
    progress.note(`Скачивание установщика NeoForge ${loader}`)
    await downloadFile(`${MAVEN}/${loader}/neoforge-${loader}-installer.jar`, installer)
  }

  const profiles = path.join(p.root(), 'launcher_profiles.json')
  if (!(await exists(profiles))) {
    await fs.promises.writeFile(
      profiles,
      JSON.stringify({ profiles: {}, settings: {}, version: 3 }, null, 2),
      'utf8',
    )
  }

  const vanilla = await getVersionJson(mcVersion)
  const required = vanilla.javaVersion?.majorVersion ?? 17
  const component = vanilla.javaVersion?.component ?? 'java-runtime-alpha'
  const java = await selectJava(component, required, javaPathOverride, progress)

  progress.phase('forge', 1)
  progress.note(`NeoForge ${loader}: установка (Java ${java.java.major})`)
  await runInstaller(java.java.path, installer, p.root(), progress)

  if (!(await exists(jsonPath))) {
    throw new Error(`NeoForge ${loader} установился, но файл версии не найден: ${jsonPath}`)
  }
  try {
    const parsed = JSON.parse(await fs.promises.readFile(jsonPath, 'utf8')) as { id?: string; mainClass?: string }
    if (!parsed.id || !parsed.mainClass) throw new Error('нет id или mainClass')
  } catch (e) {
    throw new Error(`NeoForge ${loader}: повреждён файл версии — ${(e as Error).message}`)
  }

  return { id, loader }
}

export function neoforgeVersionId(mcVersion: string, loader: string): string {
  return `${mcVersion}-neoforge-${loader}`
}
