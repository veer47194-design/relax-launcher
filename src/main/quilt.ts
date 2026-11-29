import fs from 'node:fs'
import path from 'node:path'
import { ensureDir, exists, validVersionJson } from './fsutil'
import { runInstallerArgs } from './forge'
import { downloadFile } from './http'
import { selectJava } from './java'
import { getVersionJson } from './mojang'
import { p } from './paths'
import type { Progress } from './progress'

const MAVEN = 'https://maven.quiltmc.org/repository/release/org/quiltmc'
const INSTALLER_META = `${MAVEN}/quilt-installer/maven-metadata.xml`
const LOADER_META = `${MAVEN}/quilt-loader/maven-metadata.xml`

export interface QuiltLoader {
  version: string
  stable: boolean
  channel: 'release' | 'latest'
}

function compareVersions(a: string, b: string): number {
  const nums = (v: string) =>
    v.split(/[^\d]+/).filter(Boolean).map((x) => Number.parseInt(x, 10))
  const left = nums(a)
  const right = nums(b)
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

async function versionsFrom(url: string): Promise<string[]> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'RelaxLauncher' },
    signal: AbortSignal.timeout(20000),
  })
  if (!res.ok) throw new Error(`Quilt Maven ответил ${res.status}`)
  const xml = await res.text()
  return [...xml.matchAll(/<version>([^<]+)<\/version>/g)].map((m) => m[1].trim())
}

export async function quiltLoaders(): Promise<QuiltLoader[]> {
  const versions = (await versionsFrom(LOADER_META)).filter((v) => v.length > 0)
  if (versions.length === 0) return []
  const stable = versions.filter((v) => !/beta|alpha|rc|pre/i.test(v)).sort(compareVersions)
  const recommended = stable[stable.length - 1] ?? versions.sort(compareVersions)[versions.length - 1]
  const list: QuiltLoader[] = [{ version: recommended, stable: true, channel: 'release' }]
  const latest = versions.sort(compareVersions)[versions.length - 1]
  if (latest !== recommended) list.push({ version: latest, stable: false, channel: 'latest' })
  return list
}

export async function latestQuiltLoader(): Promise<string> {
  const list = await quiltLoaders()
  if (list.length === 0) throw new Error('Quilt пока недоступен')
  return list[0].version
}

export async function ensureQuiltVersion(
  mcVersion: string,
  loaderVersion: string | undefined,
  progress: Progress,
  javaPathOverride?: string | null,
): Promise<{ id: string; loader: string }> {
  const loader = loaderVersion || (await latestQuiltLoader())
  const id = `${mcVersion}-quilt-${loader}`
  const jsonPath = path.join(p.version(id), `${id}.json`)
  if (await validVersionJson(jsonPath)) return { id, loader }
  if (await exists(jsonPath)) await fs.promises.rm(jsonPath, { force: true }).catch(() => {})

  const installerVersion = (await versionsFrom(INSTALLER_META)).sort(compareVersions).at(-1)
  if (!installerVersion) throw new Error('Не удалось узнать версию Quilt installer')
  const cacheDir = path.join(p.cache(), 'quilt', installerVersion)
  await ensureDir(cacheDir)
  const installer = path.join(cacheDir, `quilt-installer-${installerVersion}.jar`)
  if (!(await exists(installer))) {
    progress.phase('forge', 1)
    progress.note(`Скачивание Quilt installer ${installerVersion}`)
    await downloadFile(
      `${MAVEN}/quilt-installer/${installerVersion}/quilt-installer-${installerVersion}.jar`,
      installer,
    )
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
  progress.note(`Quilt ${loader}: установка (Java ${java.java.major})`)
  await runInstallerArgs(
    java.java.path,
    [
      '-jar',
      installer,
      'install',
      'client',
      mcVersion,
      loader,
      `--install-dir=${p.root()}`,
      '--no-profile',
    ],
    p.root(),
    progress,
  )

  if (!(await exists(jsonPath))) {
    throw new Error(`Quilt ${loader} установился, но файл версии не найден: ${jsonPath}`)
  }
  try {
    const parsed = JSON.parse(await fs.promises.readFile(jsonPath, 'utf8')) as {
      id?: string
      mainClass?: string
    }
    if (!parsed.id || !parsed.mainClass) throw new Error('нет id или mainClass')
  } catch (e) {
    throw new Error(`Quilt ${loader}: повреждён файл версии — ${(e as Error).message}`)
  }
  return { id, loader }
}

export function quiltVersionId(mcVersion: string, loader: string): string {
  return `${mcVersion}-quilt-${loader}`
}

export type { Progress }
