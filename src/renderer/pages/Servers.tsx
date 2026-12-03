import { useEffect, useState } from 'react'
import type { ServerStatus } from '../../shared/types'
import { t, tf } from '../i18n'
import { api, errText } from '../api'
import { useApp } from '../context'
import { Badge, Button, Card, EmptyState, Icon, PageHeader } from '../ui'

export default function Servers() {
  const { state, toast, refresh, start, instance } = useApp()
  const favorites = state.settings.favoriteServers ?? []
  const [name, setName] = useState('')
  const [host, setHost] = useState('')
  const [port, setPort] = useState('25565')
  const [statuses, setStatuses] = useState<Record<string, ServerStatus>>({})
  const [busy, setBusy] = useState(false)

  const key = (h: string, p: number) => `${h}:${p}`

  const ping = async (h: string, p: number) => {
    try {
      const status = await api.servers.ping(h, p)
      setStatuses((prev) => ({ ...prev, [key(h, p)]: status }))
      return status
    } catch (e) {
      const status = { online: false, error: errText(e) }
      setStatuses((prev) => ({ ...prev, [key(h, p)]: status }))
      return status
    }
  }

  useEffect(() => {
    for (const server of favorites) void ping(server.host, server.port)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [favorites.map((s) => `${s.host}:${s.port}`).join('|')])

  const add = async () => {
    if (!host.trim()) return
    setBusy(true)
    try {
      await api.servers.add({ name: name.trim() || host.trim(), host: host.trim(), port: Number(port) || 25565 })
      await refresh()
      setName('')
      setHost('')
      toast(t('Сервер добавлен'), 'ok')
    } catch (e) {
      toast(errText(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (index: number) => {
    try {
      await api.servers.remove(index)
      await refresh()
      toast(t('Сервер удалён'), 'ok')
    } catch (e) {
      toast(errText(e), 'err')
    }
  }

  const join = (h: string, p: number) => {
    if (!instance) {
      toast(t('Сначала выберите сборку'), 'err')
      return
    }
    void start(instance.id, `${h}:${p}`)
  }

  return (
    <div>
      <PageHeader title={t('Сервера Minecraft')} subtitle={t('Избранные сервера, пинг и количество игроков')} />

      <Card style={{ marginBottom: 18 }}>
        <div className="settings-card-head">
          <div className="settings-icon"><Icon name="plus" size={18} /></div>
          <div className="grow">
            <h3 style={{ fontSize: 14.5 }}>{t('Добавить сервер')}</h3>
            <p className="tiny">{t('Адрес и порт — например mc.hypixel.net:25565')}</p>
          </div>
        </div>
        <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <input
            className="input"
            value={name}
            placeholder={t('Название (необязательно)')}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="input"
            value={host}
            placeholder={t('Адрес сервера')}
            onChange={(e) => setHost(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void add()}
            style={{ flex: '1 1 240px' }}
          />
          <input
            className="input"
            value={port}
            inputMode="numeric"
            maxLength={5}
            onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))}
            style={{ width: 90 }}
          />
          <Button variant="primary" icon="plus" loading={busy} disabled={!host.trim()} onClick={add}>
            {t('Добавить')}
          </Button>
        </div>
      </Card>

      {favorites.length === 0 ? (
        <EmptyState icon="grid" title={t('Серверов пока нет')} text={t('Добавьте адрес, чтобы видеть его статус и игроков.')} />
      ) : (
        <div className="server-grid">
          {favorites.map((server, index) => {
            const status = statuses[key(server.host, server.port)]
            return (
              <Card key={`${server.host}:${server.port}`} className="server-card">
                <div className="server-top">
                  <div className="grow">
                    <strong>{server.name}</strong>
                    <div className="tiny">{server.host}:{server.port}</div>
                  </div>
                  {status ? (
                    status.online ? (
                      <Badge tone="green">{t('В сети')}</Badge>
                    ) : (
                      <Badge tone="neutral">{status.error ?? t('Не в сети')}</Badge>
                    )
                  ) : (
                    <Badge tone="neutral">{t('Проверка…')}</Badge>
                  )}
                </div>
                {status?.online && (
                  <div className="server-meta tiny">
                    <span>{tf`Игроков: ${status.players ?? 0} / ${status.maxPlayers ?? 0}`}</span>
                    {status.version && <span>{status.version}</span>}
                    {status.latency != null && <span>{status.latency} ms</span>}
                  </div>
                )}
                {status?.name && <div className="server-motd tiny">{status.name}</div>}
                <div className="row" style={{ marginTop: 10 }}>
                  <Button size="sm" variant="primary" icon="play" onClick={() => join(server.host, server.port)}>
                    {t('Подключиться')}
                  </Button>
                  <Button size="sm" variant="ghost" icon="refresh" onClick={() => ping(server.host, server.port)}>
                    {t('Проверить')}
                  </Button>
                  <Button size="sm" variant="ghost" icon="x" onClick={() => remove(index)}>
                    {t('Удалить')}
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
