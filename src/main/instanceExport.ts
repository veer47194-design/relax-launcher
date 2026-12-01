import fs from 'node:fs'
import path from 'node:path'
import type { Instance, Loader, MrpackIndex } from '../shared/types'
import { contentProjectMap } from './content-manifest'
import { mapLimit } from './http'
import { getVersions, pickFile } from './modrinth'
import { p } from './paths'
import type { Progress } from './progress'
import { writeZip, type ZipWriteEntry } from './zip'

export interface InstanceExportOptions {
  /** Добавить папку saves с мирами. */
  includeSaves?: boolean
  /** Добавить папку screenshots. */
  includeScreenshots?: boolean
  /** Стандартный .mrpack вместо собственного .zip. */
  format?: 'zip' | 'mrpack'
}

export interface InstanceExportResult {
  file: string
  files: number
  bytes: number
}

/** Папки, которые имеет смысл переносить между лаунчерами. */
const CONTENT_DIRS = ['mods', 'config', 'defaultconfigs', 'resourcepacks', 'shaderpacks', 'scripts']

const ROOT_FILES = [
  'options.txt',
  'optionsof.txt',
  'servers.dat',
  'servers.dat_old',
  'realms_persistence.json',
  'iris.properties',
  'sodium-options.json',
  'sodium-fingerprint.json',
  'xaero-waypoints.json',
]

const SKIP_NAMES = new Set([
  '.git',
  '.svn',
  '.DS_Store',
  'Thumbs.db',
  'desktop.ini',
  '__MACOSX',
  '.cache',
  'natives',
])

interface CollectedFile {
  rel: string
  abs: string
  size: number
  mtime: Date
}

function loaderDependencyKey(loader: Loader): string {
  if (loader === 'fabric') return 'fabric-loader'
  if (loader === 'quilt') return 'quilt-loader'
  return loader
}

async function collectDir(base: string, relDir: string, out: CollectedFile[]) {
  const full = path.join(base, relDir)
  let entries: fs.Dirent[]
  try {
    entries = await fs.promises.readdir(full, { withFileTypes: true })
  } catch {
    return
  }

  for (const entry of entries) {
    if (SKIP_NAMES.has(entry.name)) continue
    if (entry.isSymbolicLink()) continue
    const rel = `${relDir}/${entry.name}`.replace(/\\/g, '/')
    const abs = path.join(full, entry.name)
    if (entry.isDirectory()) {
      await collectDir(base, rel, out)
    } else if (entry.isFile()) {
      try {
        const stat = await fs.promises.stat(abs)
        out.push({ rel, abs, size: stat.size, mtime: stat.mtime })
      } catch {
        /* файл могли удалить во время экспорта */
      }
    }
  }
}

/**
 * Для модов, скачанных через лаунчер, пытаемся найти официальную ссылку Modrinth.
 * Не нашли — файл просто уедет в overrides, сборка останется рабочей.
 */
async function resolveHostedMods(
  instance: Instance,
  files: CollectedFile[],
): Promise<Map<string, MrpackIndex['files'][number]>> {
  const hosted = new Map<string, MrpackIndex['files'][number]>()
  const candidates = files.filter(
    (f) => f.rel.startsWith('mods/') && /\.(jar|zip)$/i.test(f.rel) && !/\.disabled$/i.test(f.rel),
  )
  if (candidates.length === 0) return hosted

  const projectMap = await contentProjectMap(instance.id, 'mod')
  await mapLimit(candidates, 4, async (file) => {
    const base = path.posix.basename(file.rel)
    const projectId = projectMap.get(base)
    if (!projectId) return
    try {
      const versions = await getVersions(projectId, instance.mcVersion, instance.loader)
      const version = versions.find((v) => v.files.some((f) => f.filename === base)) ?? versions[0]
      if (!version) return
      const picked = version.files.find((f) => f.filename === base) ?? pickFile(version)
      if (!picked?.url) return
      hosted.set(file.rel, {
        path: file.rel,
        hashes: { sha1: picked.hashes.sha1 },
        downloads: [picked.url],
        fileSize: picked.size || file.size,
        env: { client: 'required', server: 'required' },
      })
    } catch {
      /* сеть недоступна или проект удалён — файл останется в overrides */
    }
  })
  return hosted
}

export async function exportInstance(
  instance: Instance,
  targetFile: string,
  options: InstanceExportOptions,
  progress: Progress,
): Promise<InstanceExportResult> {
  const base = p.instance(instance.id)
  progress.phase('prepare', 1)
  progress.note('Чтение списка файлов')

  const files: CollectedFile[] = []
  const dirs = [...CONTENT_DIRS]
  if (options.includeSaves) dirs.push('saves')
  if (options.includeScreenshots) dirs.push('screenshots')

  for (const dir of dirs) await collectDir(base, dir, files)

  for (const name of ROOT_FILES) {
    const abs = path.join(base, name)
    try {
      const stat = await fs.promises.stat(abs)
      if (stat.isFile()) files.push({ rel: name, abs, size: stat.size, mtime: stat.mtime })
    } catch {
      /* необязательный файл */
    }
  }

  const manifest = {
    format: 'relax-pack',
    formatVersion: 1,
    createdAt: Date.now(),
    name: instance.name,
    mcVersion: instance.mcVersion,
    loader: instance.loader,
    loaderVersion: instance.loaderVersion ?? null,
    icon: instance.icon,
    modpack: instance.modpack ?? null,
    includesSaves: !!options.includeSaves,
    files: files.length,
  }
  const manifestData = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

  const entries: ZipWriteEntry[] = []
  if (options.format === 'mrpack') {
    progress.note('Поиск ссылок на моды Modrinth')
    const hosted = await resolveHostedMods(instance, files)

    const dependencies: Record<string, string> = { minecraft: instance.mcVersion }
    if (instance.loader !== 'vanilla' && instance.loaderVersion) {
      dependencies[loaderDependencyKey(instance.loader)] = instance.loaderVersion
    }
    const index: MrpackIndex = {
      formatVersion: 1,
      game: 'minecraft',
      versionId:
        instance.loader !== 'vanilla' && instance.loaderVersion
          ? `${instance.mcVersion}-${instance.loader}-${instance.loaderVersion}`
          : instance.mcVersion,
      name: instance.name,
      summary: `Сборка ${instance.name} · экспорт Relax Launcher`,
      files: [...hosted.values()],
      dependencies,
    }
    entries.push({
      name: 'modrinth.index.json',
      data: Buffer.from(`${JSON.stringify(index, null, 2)}\n`, 'utf8'),
      mtime: new Date(),
    })
    for (const file of files) {
      if (hosted.has(file.rel)) continue
      entries.push({ name: `overrides/${file.rel}`, file: file.abs, mtime: file.mtime })
    }
    entries.push({ name: 'overrides/relax-pack.json', data: manifestData, mtime: new Date() })
  } else {
    entries.push({ name: 'relax-pack.json', data: manifestData, mtime: new Date() })
    for (const file of files) {
      entries.push({ name: file.rel, file: file.abs, mtime: file.mtime })
    }
  }

  const total = entries.length
  progress.phase('export', total)
  progress.set(0, total, `0 / ${total}`)

  const result = await writeZip(targetFile, entries, {
    onProgress: (done, all, name) => {
      progress.set(done, all, `${done} / ${all} · ${path.posix.basename(name)}`)
    },
  })

  return { file: targetFile, files: result.files, bytes: result.bytes }
}
