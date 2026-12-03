import { resolveSrv } from 'node:dns/promises'
import net from 'node:net'
import type { ServerStatus } from '../shared/types'

const TIMEOUT_MS = 5000
const PROTOCOL = 765

function varint(value: number): Buffer {
  const out: number[] = []
  let v = value
  do {
    let byte = v & 0x7f
    v >>>= 7
    if (v > 0) byte |= 0x80
    out.push(byte)
  } while (v > 0)
  return Buffer.from(out)
}

function packet(id: number, payload: Buffer): Buffer {
  const body = Buffer.concat([varint(id), payload])
  return Buffer.concat([varint(body.length), body])
}

function readVarint(buffer: Buffer, offset: number): { value: number; next: number } {
  let value = 0
  let shift = 0
  let byte = 0
  do {
    if (offset >= buffer.length) throw new Error('Неполный ответ сервера')
    byte = buffer[offset++]
    value |= (byte & 0x7f) << shift
    shift += 7
  } while (byte & 0x80)
  return { value, next: offset }
}

function serverName(raw: unknown): string {
  if (typeof raw === 'string') return raw.replace(/§./g, '').trim()
  if (raw && typeof raw === 'object') {
    const obj = raw as { text?: string; extra?: { text?: string }[] }
    const parts = [obj.text ?? '', ...(obj.extra ?? []).map((e) => e.text ?? '')]
    return parts.join('').replace(/§./g, '').trim()
  }
  return ''
}

async function resolveTarget(host: string, port: number): Promise<{ host: string; port: number }> {
  try {
    const records = await resolveSrv(`_minecraft._tcp.${host}`)
    if (records.length > 0) {
      return {
        host: records[0].name.replace(/\.$/, ''),
        port: records[0].port || port,
      }
    }
  } catch {
    /* SRV не найден — подключаемся напрямую */
  }
  return { host, port }
}

/** Классический Minecraft Server List Ping (status handshake). */
export function pingServer(host: string, port = 25565): Promise<ServerStatus> {
  return new Promise((resolve) => {
    const started = Date.now()
    let done = false
    const finish = (status: ServerStatus) => {
      if (done) return
      done = true
      clearTimeout(timer)
      if (socket) socket.destroy()
      resolve(status)
    }
    const portNumber = Number.isFinite(Number(port)) ? Number(port) : 25565
    let socket: net.Socket | null = null
    const timer = setTimeout(() => finish({ online: false, error: 'Сервер не ответил вовремя' }), TIMEOUT_MS)

    void resolveTarget(host.trim(), portNumber)
      .then((target) => {
        socket = net.createConnection({ host: target.host, port: target.port })
        socket.setTimeout(TIMEOUT_MS)
        socket.on('timeout', () => finish({ online: false, error: 'Таймаут подключения' }))
        socket.on('error', (e) => finish({ online: false, error: e.message }))

        const address = host.trim()
        const handshake = packet(0, Buffer.concat([
          varint(PROTOCOL),
          varint(Buffer.byteLength(address)),
          Buffer.from(address, 'utf8'),
          Buffer.from([(portNumber >> 8) & 0xff, portNumber & 0xff]),
          varint(1),
        ]))
        socket.write(Buffer.concat([handshake, packet(0, Buffer.alloc(0))]))

        let buffer = Buffer.alloc(0)
        socket.on('data', (chunk) => {
          const data = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
          buffer = Buffer.concat([buffer, data])
          try {
            const length = readVarint(buffer, 0)
            if (buffer.length < length.next + length.value) return
            const body = buffer.subarray(length.next, length.next + length.value)
            const id = readVarint(body, 0)
            if (id.value !== 0) return
            const strLen = readVarint(body, id.next)
            const text = body.subarray(strLen.next, strLen.next + strLen.value).toString('utf8')
            const json = JSON.parse(text) as {
              description?: unknown
              players?: { online?: number; max?: number }
              version?: { name?: string }
            }
            finish({
              online: true,
              name: serverName(json.description),
              players: json.players?.online ?? 0,
              maxPlayers: json.players?.max ?? 0,
              version: json.version?.name,
              latency: Date.now() - started,
            })
          } catch (e) {
            finish({ online: false, error: (e as Error).message })
          }
        })
      })
      .catch((e) => finish({ online: false, error: (e as Error).message }))
  })
}
