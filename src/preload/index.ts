import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { DownloadRecord, ExitEvent, LogEvent, ProgressEvent, RelaxApi, UpdateProgress } from '../shared/types'

const on = <T>(channel: string, cb: (payload: T) => void) => {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: RelaxApi = {
  app: {
    info: () => ipcRenderer.invoke('app:info'),
    system: () => ipcRenderer.invoke('app:system'),
    pathForFile: (file) => webUtils.getPathForFile(file),
    openPath: (kind, instanceId) => ipcRenderer.invoke('app:open-path', kind, instanceId),
    openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
    pickDirectory: () => ipcRenderer.invoke('app:pick-directory'),
    pickFile: (filters) => ipcRenderer.invoke('app:pick-file', filters),
    cacheIcon: (url) => ipcRenderer.invoke('app:cache-icon', url),
    clipboard: (text) => ipcRenderer.invoke('app:clipboard', text),
  },
  state: {
    get: () => ipcRenderer.invoke('state:get'),
  },
  settings: {
    update: (patch) => ipcRenderer.invoke('settings:update', patch),
    setBackground: (filePath) => ipcRenderer.invoke('settings:set-background', filePath),
  },
  accounts: {
    add: (name) => ipcRenderer.invoke('accounts:add', name),
    elyLogin: (login, password, totp) => ipcRenderer.invoke('accounts:ely-login', login, password, totp),
    microsoftStart: () => ipcRenderer.invoke('accounts:ms-start'),
    microsoftPoll: () => ipcRenderer.invoke('accounts:ms-poll'),
    microsoftCancel: () => ipcRenderer.invoke('accounts:ms-cancel'),
    setSkin: (id, model) => ipcRenderer.invoke('accounts:set-skin', id, model),
    removeSkin: (id) => ipcRenderer.invoke('accounts:remove-skin', id),
    setCape: (id) => ipcRenderer.invoke('accounts:set-cape', id),
    removeCape: (id) => ipcRenderer.invoke('accounts:remove-cape', id),
    customSkin: (id) => ipcRenderer.invoke('accounts:custom-skin', id),
    remove: (id) => ipcRenderer.invoke('accounts:remove', id),
    select: (id) => ipcRenderer.invoke('accounts:select', id),
    skin: (name) => ipcRenderer.invoke('accounts:skin', name),
  },
  versions: {
    manifest: (refresh) => ipcRenderer.invoke('versions:manifest', refresh),
    installed: () => ipcRenderer.invoke('versions:installed'),
    fabricLoaders: (mcVersion) => ipcRenderer.invoke('versions:fabric-loaders', mcVersion),
    forgeLoaders: (mcVersion) => ipcRenderer.invoke('versions:forge-loaders', mcVersion),
    neoforgeLoaders: (mcVersion) => ipcRenderer.invoke('versions:neoforge-loaders', mcVersion),
    quiltLoaders: () => ipcRenderer.invoke('versions:quilt-loaders'),
    install: (versionId) => ipcRenderer.invoke('versions:install', versionId),
    remove: (versionId) => ipcRenderer.invoke('versions:remove', versionId),
  },
  download: {
    pause: (taskId, paused) => ipcRenderer.invoke('download:pause', taskId, paused),
    cancel: (taskId) => ipcRenderer.invoke('download:cancel', taskId),
  },
  instances: {
    create: (input) => ipcRenderer.invoke('instances:create', input),
    update: (id, patch) => ipcRenderer.invoke('instances:update', id, patch),
    remove: (id) => ipcRenderer.invoke('instances:remove', id),
    duplicate: (id) => ipcRenderer.invoke('instances:duplicate', id),
    select: (id) => ipcRenderer.invoke('instances:select', id),
    size: (id) => ipcRenderer.invoke('instances:size', id),
    export: (id, options) => ipcRenderer.invoke('instances:export', id, options),
  },
  launch: {
    start: (instanceId, server, safe) => ipcRenderer.invoke('launch:start', instanceId, server, safe),
    stop: (instanceId) => ipcRenderer.invoke('launch:stop', instanceId),
    running: () => ipcRenderer.invoke('launch:running'),
    preflight: (instanceId) => ipcRenderer.invoke('launch:preflight', instanceId),
  },
  modrinth: {
    search: (params) => ipcRenderer.invoke('modrinth:search', params),
    project: (id) => ipcRenderer.invoke('modrinth:project', id),
    versions: (projectId, gameVersion, loader) =>
      ipcRenderer.invoke('modrinth:versions', projectId, gameVersion, loader),
  },
  mods: {
    list: (instanceId, kind) => ipcRenderer.invoke('mods:list', instanceId, kind),
    install: (instanceId, projectId, kind) => ipcRenderer.invoke('mods:install', instanceId, projectId, kind),
    installLocal: (instanceId, filePath) => ipcRenderer.invoke('mods:install-local', instanceId, filePath),
    remove: (instanceId, file, kind) => ipcRenderer.invoke('mods:remove', instanceId, file, kind),
    toggle: (instanceId, file, enabled, kind) =>
      ipcRenderer.invoke('mods:toggle', instanceId, file, enabled, kind),
    optimizePlan: (instanceId) => ipcRenderer.invoke('mods:optimize-plan', instanceId),
    optimizeApply: (instanceId, slugs) => ipcRenderer.invoke('mods:optimize-apply', instanceId, slugs),
  },
  servers: {
    ping: (host, port) => ipcRenderer.invoke('servers:ping', host, port),
    add: (server) => ipcRenderer.invoke('servers:add', server),
    remove: (index) => ipcRenderer.invoke('servers:remove', index),
  },
  downloads: {
    list: () => ipcRenderer.invoke('downloads:list'),
    clearHistory: () => ipcRenderer.invoke('downloads:clear-history'),
    cacheInfo: () => ipcRenderer.invoke('downloads:cache-info'),
    clearCache: () => ipcRenderer.invoke('downloads:clear-cache'),
  },
  screenshots: {
    list: (instanceId) => ipcRenderer.invoke('screenshots:list', instanceId),
    remove: (instanceId, file) => ipcRenderer.invoke('screenshots:remove', instanceId, file),
    open: (instanceId, file) => ipcRenderer.invoke('screenshots:open', instanceId, file),
  },
  modpacks: {
    install: (projectId) => ipcRenderer.invoke('modpacks:install', projectId),
    installFile: (filePath) => ipcRenderer.invoke('modpacks:install-file', filePath),
  },
  java: {
    detect: () => ipcRenderer.invoke('java:detect'),
    runtimes: () => ipcRenderer.invoke('java:runtimes'),
  },
  logs: {
    history: (instanceId) => ipcRenderer.invoke('logs:history', instanceId),
  },
  diagnostics: {
    crash: (instanceId) => ipcRenderer.invoke('diagnostics:crash', instanceId),
  },
  curseforge: {
    status: () => ipcRenderer.invoke('curseforge:status'),
    search: (params) => ipcRenderer.invoke('curseforge:search', params),
    installMod: (instanceId, projectId) =>
      ipcRenderer.invoke('curseforge:install-mod', instanceId, projectId),
    installModpack: (projectId) => ipcRenderer.invoke('curseforge:install-modpack', projectId),
  },
  cosmetics: {
    list: () => ipcRenderer.invoke('cosmetics:list'),
    current: (instanceId) => ipcRenderer.invoke('cosmetics:current', instanceId),
    apply: (instanceId, id) => ipcRenderer.invoke('cosmetics:apply', instanceId, id),
    clear: (instanceId) => ipcRenderer.invoke('cosmetics:clear', instanceId),
  },
  update: {
    check: (force) => ipcRenderer.invoke('update:check', force),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),
    openRelease: () => ipcRenderer.invoke('update:open-release'),
    onProgress: (cb) => on<UpdateProgress>('update:progress', cb),
  },
  window: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
    close: () => ipcRenderer.send('win:close'),
    onMaximize: (cb) => on<boolean>('win:maximized', cb),
  },
  on: {
    progress: (cb) => on<ProgressEvent>('progress', cb),
    download: (cb) => on<{ id: string; paused: boolean }>('download:state', cb),
    downloads: (cb) => on<DownloadRecord[]>('downloads:list', cb),
    log: (cb) => on<LogEvent>('launch:log', cb),
    logs: (cb) => on<LogEvent[]>('launch:logs', cb),
    exit: (cb) => on<ExitEvent>('launch:exit', cb),
    state: (cb) => on('state', cb),
    screenshots: (cb) => on<{ instanceId: string }>('screenshots:changed', cb),
    safeSuggest: (cb) => on<{ instanceId: string }>('launch:safe-suggest', cb),
  },
}

contextBridge.exposeInMainWorld('relax', api)
