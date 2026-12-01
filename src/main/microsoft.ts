import { clipboard, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import type { Account, MicrosoftDeviceCode } from '../shared/types'

/**
 * Публичный client_id с включённым device flow (используетсяPrism Launcher).
 * Свой приложение можно задать переменной RELAX_MSA_CLIENT_ID при сборке/запуске.
 */
const CLIENT_ID = process.env.RELAX_MSA_CLIENT_ID || 'c36a9fb6-4f2a-41ff-90bd-ae7cc92031eb'
const TENANT = 'https://login.microsoftonline.com/consumers/oauth2/v2.0'
const SCOPE = 'XboxLive.signin offline_access'
const XBL_HEADERS = { 'x-xbl-contract-version': '1' }

export interface MicrosoftSession {
  name: string
  uuid: string
  accessToken: string
  refreshToken: string
  tokenExpiresAt: number
  xuid?: string
  email?: string
}

interface TokenResponse {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

interface DeviceResponse {
  device_code?: string
  user_code?: string
  verification_uri?: string
  expires_in?: number
  interval?: number
  message?: string
  error?: string
  error_description?: string
}

interface XboxResponse {
  Token?: string
  DisplayClaims?: { xui?: { uhs?: string }[] }
  XErr?: number
}

interface McLoginResponse {
  access_token?: string
  expires_in?: number
}

interface McProfile {
  id?: string
  name?: string
}

interface Entitlements {
  items?: { name?: string }[]
}

interface PendingLogin {
  deviceCode: string
  expiresAt: number
  interval: number
  aborted: boolean
}

let pending: PendingLogin | null = null

function msError(data: { error?: string; error_description?: string }): string {
  if (data.error === 'invalid_grant') {
    return 'Токен обновления Microsoft истёк или отозван — войдите через Microsoft заново'
  }
  if (data.error === 'expired_token') return 'Код подтверждения устарел — начните вход заново'
  if (data.error === 'authorization_declined') return 'Вход через Microsoft отклонён'
  return data.error_description || data.error || 'Microsoft не вернул токен'
}

function xboxError(code: number): string {
  switch (code) {
    case 2148916233:
      return 'У этого Microsoft-аккаунта нет профиля Xbox Live. Купите Minecraft Java на minecraft.net'
    case 2148916235:
      return 'Xbox Live недоступен в вашем регионе'
    case 2148916238:
      return 'Аккаунт младше 18 лет и не привязан к семье — проверьте настройки Microsoft'
    case 2148916236:
      return 'Microsoft требует подтверждения возраста — войдите в login.live.com'
    case 2148916237:
      return 'Для аккаунта достигнут лимит игрового времени'
    case 2148916227:
      return 'Аккаунт заблокирован Xbox за нарушение правил'
    case 2148916229:
      return 'Родительские ограничения запрещают вход — проверьте account.microsoft.com/family'
    case 2148916234:
      return 'Не приняты условия использования Xbox — войдите и примите их'
    default:
      return `Xbox Live отклонил вход (код ${code})`
  }
}

async function postForm<T>(url: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(30000),
  })
  const text = await res.text().catch(() => '')
  let data: T | null = null
  try {
    data = JSON.parse(text) as T
  } catch {
    if (!res.ok) throw new Error(`Microsoft ответил HTTP ${res.status}: ${text.slice(0, 200)}`)
    throw new Error('Microsoft вернул некорректный ответ')
  }
  return data as T
}

async function jsonPost<T>(url: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  })
  const text = await res.text().catch(() => '')
  let data: T & { XErr?: number } | null = null
  try {
    data = JSON.parse(text) as T & { XErr?: number }
  } catch {
    /* обработаем ниже */
  }
  if (!res.ok) {
    if (data?.XErr) throw new Error(xboxError(data.XErr))
    throw new Error(`Microsoft ответил HTTP ${res.status}: ${text.slice(0, 200)}`)
  }
  if (!data) throw new Error('Не удалось разобрать ответ Microsoft')
  return data
}

async function jsonGet<T>(url: string, headers: Record<string, string>): Promise<T | null> {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(30000),
  })
  if (res.status === 404) return null
  const text = await res.text().catch(() => '')
  if (!res.ok) throw new Error(`Minecraft Services ответил HTTP ${res.status}: ${text.slice(0, 200)}`)
  try {
    return JSON.parse(text) as T
  } catch {
    throw new Error('Не удалось разобрать ответ Minecraft Services')
  }
}

function sleepAbortable(ms: number, login: PendingLogin): Promise<void> {
  return new Promise((resolve) => {
    const until = Date.now() + ms
    const timer = setInterval(() => {
      if (login.aborted || Date.now() >= until) {
        clearInterval(timer)
        resolve()
      }
    }, 250)
  })
}

/** Шаг 1: получаем device code и открываем страницу подтверждения. */
export async function microsoftDeviceStart(): Promise<MicrosoftDeviceCode> {
  const dev = await postForm<DeviceResponse>(`${TENANT}/devicecode`, {
    client_id: CLIENT_ID,
    scope: SCOPE,
  })
  if (dev.error || !dev.device_code || !dev.user_code || !dev.verification_uri) {
    throw new Error(msError(dev))
  }
  pending = {
    deviceCode: dev.device_code,
    expiresAt: Date.now() + Math.min(dev.expires_in ?? 900, 900) * 1000,
    interval: Math.max(dev.interval ?? 5, 5),
    aborted: false,
  }
  await shell.openExternal(dev.verification_uri).catch(() => {})
  await clipboard.writeText(dev.user_code).catch(() => {})
  return {
    userCode: dev.user_code,
    verificationUri: dev.verification_uri,
    expiresAt: pending.expiresAt,
    interval: pending.interval,
    message: dev.message,
  }
}

export function microsoftCancel(): void {
  if (pending) pending.aborted = true
  pending = null
}

async function minecraftSession(
  msaAccess: string,
  refreshToken: string,
): Promise<MicrosoftSession> {
  const xbl = await jsonPost<XboxResponse>(
    'https://user.auth.xboxlive.com/user/authenticate',
    {
      Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: `d=${msaAccess}` },
      RelyingParty: 'http://auth.xboxlive.com',
      TokenType: 'JWT',
    },
    XBL_HEADERS,
  )
  const uhs = xbl.DisplayClaims?.xui?.[0]?.uhs
  if (!xbl.Token || !uhs) throw new Error('Xbox Live вернул неполный ответ')

  const xsts = await jsonPost<XboxResponse>(
    'https://xsts.auth.xboxlive.com/xsts/authorize',
    {
      Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.Token] },
      RelyingParty: 'rp://api.minecraftservices.com/',
      TokenType: 'JWT',
    },
    XBL_HEADERS,
  )
  if (!xsts.Token || xsts.DisplayClaims?.xui?.[0]?.uhs !== uhs) {
    throw new Error('Xbox Live не подтвердил пользователя (UHS не совпал)')
  }

  const mc = await jsonPost<McLoginResponse>('https://api.minecraftservices.com/launcher/login', {
    xtoken: `XBL3.0 x=${uhs};${xsts.Token}`,
    platform: 'PC_LAUNCHER',
  })
  if (!mc.access_token) throw new Error('Minecraft не вернул токен доступа')

  const auth = { Authorization: `Bearer ${mc.access_token}` }
  const licence = await jsonGet<Entitlements>(
    `https://api.minecraftservices.com/entitlements/license?requestId=${randomUUID()}`,
    auth,
  )
  if (!licence?.items?.some((item) => item.name === 'game_minecraft' || item.name === 'product_minecraft')) {
    throw new Error('У этого Microsoft-аккаунта нет лицензии Minecraft Java')
  }

  const profile = await jsonGet<McProfile>('https://api.minecraftservices.com/minecraft/profile', auth)
  if (!profile?.id || !profile.name) {
    throw new Error('У Microsoft-аккаунта нет профиля Minecraft Java')
  }

  return {
    name: profile.name,
    uuid: profile.id,
    accessToken: mc.access_token,
    refreshToken,
    tokenExpiresAt: Date.now() + (mc.expires_in ?? 86400) * 1000,
    xuid: uhs,
  }
}

/** Шаг 2: опрашиваем Microsoft, пока пользователь подтвердит код. */
export async function microsoftDevicePoll(): Promise<MicrosoftSession> {
  const login = pending
  if (!login) throw new Error('Вход через Microsoft не начат')

  while (!login.aborted) {
    await sleepAbortable(login.interval * 1000, login)
    if (login.aborted) throw new Error('Вход через Microsoft отменён')
    if (Date.now() >= login.expiresAt) throw new Error('Код подтверждения устарел — начните вход заново')

    let token: TokenResponse
    try {
      token = await postForm<TokenResponse>(`${TENANT}/token`, {
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        client_id: CLIENT_ID,
        device_code: login.deviceCode,
      })
    } catch (e) {
      // RFC 8628: при таймауте увеличиваем интервал, при сетевой ошибке просто повторяем
      login.interval = Math.min(login.interval * 2, 30)
      void e
      continue
    }

    if (token.error === 'authorization_pending') continue
    if (token.error === 'slow_down') {
      login.interval += 5
      continue
    }
    if (token.error) throw new Error(msError(token))
    if (!token.access_token || !token.refresh_token) throw new Error('Microsoft не вернул токены')

    pending = null
    return await minecraftSession(token.access_token, token.refresh_token)
  }
  throw new Error('Вход через Microsoft отменён')
}

/** Продление сессии перед запуском игры. Refresh-токен может ротироваться. */
export async function refreshMicrosoftAccount(account: Account): Promise<MicrosoftSession> {
  if (!account.refreshToken) throw new Error('Нет токена Microsoft — войдите в аккаунт заново')
  const token = await postForm<TokenResponse>(`${TENANT}/token`, {
    grant_type: 'refresh_token',
    client_id: CLIENT_ID,
    refresh_token: account.refreshToken,
    scope: SCOPE,
  })
  if (token.error) throw new Error(msError(token))
  if (!token.access_token) throw new Error('Microsoft не вернул новый токен')
  return minecraftSession(token.access_token, token.refresh_token || account.refreshToken)
}
