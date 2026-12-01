import fs from 'node:fs'
import path from 'node:path'
import type { Instance, Loader, PreflightIssue, PreflightReport } from '../shared/types'
import { safeJoin } from './fsutil'
import { p } from './paths'
import { readZipFile } from './zip'

interface ModIdentity {
  file: string
  enabled: boolean
  id: string | null
  name: string
  loaders: Loader[]
  deps: { id: string; required: boolean }[]
  minecraft: string | null
}

const BUILTIN_IDS = new Set([
  'minecraft',
  'fabric',
  'fabric-loader',
  'fabricloader',
  'quilt-loader',
  'quilt_loader',
  'forge',
  'neoforge',
  'java',
  'mixin',
])

function readEntry(jar: string, name: string): string | null {
  try {
    const raw = readZipFile(jar, name)
    return raw ? raw.toString('utf8') : null
  } catch {
    return null
  }
}

function quoted(text: string, key: string): string | undefined {
  return new RegExp(`^\\s*${key}\\s*=\\s*['"]([^'"]*)['"]`, 'm').exec(text)?.[1]
}

function forgeDeps(text: string): { id: string; required: boolean }[] {
  const out: { id: string; required: boolean }[] = []
  for (const block of text.split(/\[\[dependencies\.[^\]]+\]\]/).slice(1)) {
    const id = quoted(block, 'modId')
    if (!id) continue
    const mandatory = /^\s*mandatory\s*=\s*false\s*$/m.test(block)
    out.push({ id, required: !mandatory })
  }
  return out
}

function readIdentity(jar: string): ModIdentity {
  const file = path.basename(jar)
  const enabled = !/\.disabled$/i.test(file)
  const base: ModIdentity = {
    file,
    enabled,
    id: null,
    name: file.replace(/\.(jar|zip)(\.disabled)?$/i, ''),
    loaders: [],
    deps: [],
    minecraft: null,
  }

  const fabricRaw = readEntry(jar, 'fabric.mod.json')
  if (fabricRaw) {
    try {
      const meta = JSON.parse(fabricRaw) as {
        id?: string
        name?: string
        depends?: Record<string, string | { version?: string }>
      }
      base.id = meta.id ?? null
      base.name = meta.name ?? base.name
      base.loaders.push('fabric')
      for (const [id] of Object.entries(meta.depends ?? {})) {
        if (id === 'minecraft') continue
        base.deps.push({ id, required: true })
      }
      const mc = meta.depends?.minecraft
      if (typeof mc === 'string') base.minecraft = mc
    } catch {
      /* битой JSON местами пренебрегаем */
    }
  }

  const quiltRaw = readEntry(jar, 'quilt.mod.json')
  if (quiltRaw) {
    try {
      const meta = JSON.parse(quiltRaw) as {
        quilt_loader?: { id?: string; depends?: string[] }
      }
      base.id = base.id ?? meta.quilt_loader?.id ?? null
      base.loaders.push('quilt')
      for (const id of meta.quilt_loader?.depends ?? []) base.deps.push({ id, required: true })
    } catch {
      /* то же самое */
    }
  }

  for (const [entry, loader] of [
    ['META-INF/neoforge.mods.toml', 'neoforge'],
    ['META-INF/mods.toml', 'forge'],
  ] as const) {
    const text = readEntry(jar, entry)
    if (!text) continue
    base.id = base.id ?? quoted(text, 'modId') ?? null
    base.name = quoted(text, 'displayName') ?? base.name
    base.deps.push(...forgeDeps(text))
    base.loaders.push(loader)
  }

  if (!fabricRaw && !quiltRaw && base.loaders.length === 0) {
    const legacyRaw = readEntry(jar, 'mcmod.info')
    if (legacyRaw) {
      try {
        const parsed = JSON.parse(legacyRaw) as
          | { modid?: string; name?: string }[]
          | { modList?: { modid?: string; name?: string }[] }
        const first = Array.isArray(parsed) ? parsed[0] : parsed.modList?.[0]
        if (first) {
          base.id = first.modid ?? null
          base.name = first.name ?? base.name
          base.loaders.push('forge')
        }
      } catch {
        /* неvanilla mods */
      }
    }
  }

  return base
}

function minorVersion(value: string): string | null {
  const match = /^(\d+\.\d+)/.exec(value)
  return match ? match[1] : null
}

/** Проверки, которые дешевле сделать до запуска игры, чем разбирать краш-репорт. */
export async function preflightInstance(instance: Instance): Promise<PreflightReport> {
  const errors: PreflightIssue[] = []
  const warnings: PreflightIssue[] = []
  const modsDir = safeJoin(p.instance(instance.id), 'mods')

  let entries: fs.Dirent[]
  try {
    entries = await fs.promises.readdir(modsDir, { withFileTypes: true })
  } catch {
    return { errors, warnings }
  }

  const mods = entries
    .filter((e) => e.isFile() && /\.(jar|zip)(\.disabled)?$/i.test(e.name))
    .map((e) => readIdentity(path.join(modsDir, e.name)))

  const installed = new Set(
    mods.filter((m) => m.enabled && m.id).map((m) => (m.id as string).toLowerCase()),
  )

  const byId = new Map<string, ModIdentity[]>()
  for (const mod of mods) {
    if (!mod.id) continue
    const key = mod.id.toLowerCase()
    const list = byId.get(key) ?? []
    list.push(mod)
    byId.set(key, list)
  }
  for (const [id, list] of byId) {
    if (list.length < 2) continue
    const active = list.filter((m) => m.enabled)
    const issue = {
      file: list.map((m) => m.file).join(', '),
      message: `Дубликат мода «${id}» в ${list.length} файлах — оставьте только один`,
    }
    if (active.length > 1) errors.push(issue)
    else warnings.push(issue)
  }

  const expected = instance.loader
  for (const mod of mods) {
    if (!mod.enabled) continue

    // Quilt backwards-compatibility слой грузит Fabric-моды, это не ошибка.
    const compatible = expected === 'quilt' && mod.loaders.includes('fabric')
    if (mod.loaders.length > 0 && !compatible && !mod.loaders.includes(expected)) {
      errors.push({
        file: mod.file,
        message:
          expected === 'vanilla'
            ? `Мод рассчитан на ${mod.loaders.join('/')}, а сборка — Vanilla: он не загрузится`
            : `Мод для ${mod.loaders.join('/')}, а сборка использует ${expected}`,
      })
    }

    const declared = minorVersion(mod.minecraft ?? '')
    const actual = minorVersion(instance.mcVersion)
    if (declared && actual && declared !== actual) {
      warnings.push({
        file: mod.file,
        message: `Мод заявлен для Minecraft ${mod.minecraft}, сборка — ${instance.mcVersion}`,
      })
    }

    for (const dep of mod.deps) {
      if (BUILTIN_IDS.has(dep.id.toLowerCase()) || installed.has(dep.id.toLowerCase())) continue
      const issue = {
        file: mod.file,
        message: `Отсутствует ${dep.required ? 'обязательная' : 'опциональная'} зависимость «${dep.id}»`,
      }
      if (dep.required) errors.push(issue)
      else warnings.push(issue)
    }
  }

  return { errors, warnings }
}
