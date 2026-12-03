import { t, tf } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import type { MicrosoftDeviceCode, SkinInfo } from '../../shared/types'
import { api, errText } from '../api'
import { useApp } from '../context'
import { Badge, Button, Card, ConfirmButton, ElyHead, EmptyState, Head, Icon, PageHeader, Spinner } from '../ui'

/** Рисует переднюю проекцию скина из текстуры 64×64 без сглаживания. */
function SkinPreview({ url, slim, width = 168 }: { url: string | null; slim: boolean; width?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!url) return

    const image = new Image()
    image.onload = () => {
      const scale = canvas.width / 24
      ctx.imageSmoothingEnabled = false
      const arm = slim ? 3 : 4
      const parts: [number, number, number, number, number, number, number, number][] = [
        [8, 8, 8, 8, 4, 0, 8, 8], // голова
        [20, 20, 8, 12, 4, 8, 8, 12], // корпус
        [44, 20, arm, 12, 4 - arm, 8, arm, 12], // правая рука (слева на экране)
        [36, 52, arm, 12, 12, 8, arm, 12], // левая рука
        [4, 20, 4, 12, 4, 20, 4, 12], // правая нога
        [20, 52, 4, 12, 8, 20, 4, 12], // левая нога
      ]
      for (const [sx, sy, sw, sh, dx, dy, dw, dh] of parts) {
        ctx.drawImage(image, sx, sy, sw, sh, dx * scale, dy * scale, dw * scale, dh * scale)
      }
    }
    image.src = url
    return () => {
      image.onload = null
    }
  }, [url, slim])

  return (
    <canvas
      ref={ref}
      className="skin-canvas"
      width={168}
      height={224}
      style={{ width, height: (width / 168) * 224 }}
      aria-label={t("Предпросмотр скина")}
    />
  )
}

export default function Accounts() {
  const { state, toast, refresh } = useApp()
  const [name, setName] = useState('')
  const [adding, setAdding] = useState(false)

  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [totp, setTotp] = useState('')
  const [needTotp, setNeedTotp] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [elyBusy, setElyBusy] = useState(false)

  const [msBusy, setMsBusy] = useState(false)
  const [msCode, setMsCode] = useState<MicrosoftDeviceCode | null>(null)
  const msCancelled = useRef(false)

  const activeId = state.settings.activeAccountId
  const activeAccount = state.accounts.find((a) => a.id === activeId) ?? null
  const elyAccount =
    activeAccount?.type === 'ely'
      ? activeAccount
      : (state.accounts.find((a) => a.type === 'ely') ?? null)

  const [skin, setSkin] = useState<SkinInfo | null>(null)
  const [skinBusy, setSkinBusy] = useState(false)
  const [skinError, setSkinError] = useState<string | null>(null)
  const [skinNonce, setSkinNonce] = useState(0)

  const skinAccount =
    activeAccount?.type === 'offline'
      ? activeAccount
      : (state.accounts.find((a) => a.type === 'offline') ?? null)
  const [customImages, setCustomImages] = useState<{ skin: string | null; cape: string | null } | null>(null)

  useEffect(() => {
    let cancelled = false
    if (!skinAccount) {
      setCustomImages(null)
      return
    }
    api.accounts
      .customSkin(skinAccount.id)
      .then((images) => {
        if (!cancelled) setCustomImages(images)
      })
      .catch(() => {
        if (!cancelled) setCustomImages(null)
      })
    return () => {
      cancelled = true
    }
  }, [skinAccount?.id, skinAccount?.skinFile, skinAccount?.capeFile])

  useEffect(() => {
    let cancelled = false
    if (!elyAccount) {
      setSkin(null)
      setSkinError(null)
      return
    }
    setSkinBusy(true)
    setSkinError(null)
    api.accounts
      .skin(elyAccount.name)
      .then((info) => {
        if (!cancelled) setSkin(info)
      })
      .catch((e) => {
        if (!cancelled) {
          setSkin(null)
          setSkinError(errText(e))
        }
      })
      .finally(() => {
        if (!cancelled) setSkinBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [elyAccount?.name, skinNonce])

  const add = async () => {
    if (!name.trim()) return
    setAdding(true)
    try {
      await api.accounts.add(name)
      await refresh()
      toast(tf`Аккаунт «${name.trim()}» добавлен`, 'ok')
      setName('')
    } catch (e) {
      toast(errText(e), 'err')
    } finally {
      setAdding(false)
    }
  }

  const elyLogin = async () => {
    if (!login.trim() || !password) return
    setElyBusy(true)
    try {
      await api.accounts.elyLogin(login.trim(), password, needTotp ? totp : undefined)
      await refresh()
      toast(t('Вход через Ely.by выполнен'), 'ok')
      setLogin('')
      setPassword('')
      setTotp('')
      setNeedTotp(false)
      setShowPassword(false)
    } catch (e) {
      const message = errText(e)
      if (/двухфактор|two[ -]?factor/i.test(message)) setNeedTotp(true)
      toast(message, 'err')
    } finally {
      setElyBusy(false)
    }
  }

  const msLogin = async () => {
    if (msBusy) return
    setMsBusy(true)
    msCancelled.current = false
    try {
      const code = await api.accounts.microsoftStart()
      setMsCode(code)
      toast(t('Код скопирован — введите его на странице Microsoft'), 'ok')
      await api.accounts.microsoftPoll()
      setMsCode(null)
      await refresh()
      toast(t('Вход через Microsoft выполнен'), 'ok')
    } catch (e) {
      const message = errText(e)
      if (msCancelled.current) toast(t('Вход через Microsoft отменён'), 'info')
      else toast(message, 'err')
    } finally {
      setMsCode(null)
      setMsBusy(false)
    }
  }

  const msCancel = async () => {
    msCancelled.current = true
    try {
      await api.accounts.microsoftCancel()
    } catch {
      /* отмена не должна ломать интерфейс */
    }
  }

  const uploadSkin = async (model: 'classic' | 'slim') => {
    if (!skinAccount) return
    try {
      await api.accounts.setSkin(skinAccount.id, model)
      await refresh()
      toast(t('Скин загружен'), 'ok')
    } catch (e) {
      toast(errText(e), 'err')
    }
  }

  const removeSkin = async () => {
    if (!skinAccount) return
    try {
      await api.accounts.removeSkin(skinAccount.id)
      await refresh()
      toast(t('Скин удалён'), 'ok')
    } catch (e) {
      toast(errText(e), 'err')
    }
  }

  const uploadCape = async () => {
    if (!skinAccount) return
    try {
      await api.accounts.setCape(skinAccount.id)
      await refresh()
      toast(t('Плащ загружен'), 'ok')
    } catch (e) {
      toast(errText(e), 'err')
    }
  }

  const removeCape = async () => {
    if (!skinAccount) return
    try {
      await api.accounts.removeCape(skinAccount.id)
      await refresh()
      toast(t('Плащ удалён'), 'ok')
    } catch (e) {
      toast(errText(e), 'err')
    }
  }

  const select = async (id: string) => {
    try {
      await api.accounts.select(id)
      await refresh()
    } catch (e) {
      toast(errText(e), 'err')
    }
  }

  const remove = async (id: string) => {
    try {
      await api.accounts.remove(id)
      await refresh()
      toast(t('Аккаунт удалён'), 'ok')
    } catch (e) {
      toast(errText(e), 'err')
    }
  }

  const copyUuid = async (uuid: string) => {
    try {
      await api.app.clipboard(uuid)
      toast(t('UUID скопирован'), 'ok')
    } catch (e) {
      toast(errText(e), 'err')
    }
  }

  return (
    <div>
      <PageHeader
        title={t("Аккаунты")}
        subtitle={t("Офлайн-профили, Microsoft и Ely.by")}
      />

      <div className="info-banner" style={{ marginBottom: 18 }}>
        <Icon name="shield" size={18} />
        <div>
          {t("Офлайн-аккаунт работает в одиночной игре и на серверах с")} <b>online-mode=false</b>{t(". Вход\n          через Microsoft — для оригинального Minecraft, через Ely.by — для серверов Ely.by и\n          синхронизации скинов (лаунчер сам подключит authlib-injector).")}
        </div>
      </div>

      <div className="account-grid" style={{ marginBottom: 18 }}>
        {state.accounts.map((account) => {
          const active = account.id === activeId
          return (
            <Card key={account.id} className="account-card">
              <div className="account-top">
                {account.type === 'ely' ? (
                  <ElyHead name={account.name} />
                ) : (
                  <Head name={account.name} size={52} />
                )}
                <div className="account-info grow">
                  <div className="account-name-row">
                    <strong title={account.name}>{account.name}</strong>
                    {account.type === 'ely' && <Badge tone="accent">Ely.by</Badge>}
                    {account.type === 'microsoft' && <Badge tone="accent">Microsoft</Badge>}
                    {active && <Badge tone="green">{t("Активный")}</Badge>}
                  </div>
                  <button className="account-uuid" title={t("Скопировать UUID")} onClick={() => copyUuid(account.uuid)}>
                    <span>{account.uuid}</span>
                    <Icon name="copy" size={12} />
                  </button>
                </div>
              </div>
              <div className="account-controls">
                {active ? (
                  <span className="tiny">{t("Используется для запуска игр")}</span>
                ) : (
                  <Button size="sm" variant="soft" onClick={() => select(account.id)}>
                    {t("Выбрать")}
                  </Button>
                )}
                <ConfirmButton size="sm" onConfirm={() => remove(account.id)} confirmText={t("Удалить?")}>
                  {t("Удалить")}
                </ConfirmButton>
              </div>
            </Card>
          )
        })}
        {state.accounts.length === 0 && (
          <div style={{ gridColumn: '1 / -1' }}>
            <EmptyState
              icon="user"
              title={t("Аккаунтов пока нет")}
              text={t("Создайте офлайн-аккаунт, войдите через Microsoft или Ely.by — пароль от Ely.by нигде не сохраняется.")}
            />
          </div>
        )}
      </div>

      {elyAccount && (
        <Card className="skin-card">
          <div className="skin-preview-wrap">
            <SkinPreview
              url={
                skin?.url ??
                `https://skinsystem.ely.by/skins/${encodeURIComponent(elyAccount.name)}.png`
              }
              slim={skin?.model === 'slim'}
              width={150}
            />
          </div>
          <div className="skin-info grow">
            <div className="settings-card-head">
              <div className="settings-icon ely-icon">
                <Icon name="user" size={18} />
              </div>
              <div className="grow">
                <h3 style={{ fontSize: 14.5 }}>{t("Скин Ely.by")}</h3>
                <p className="tiny">{t("Текущая текстура аккаунта")} {elyAccount.name}</p>
              </div>
              {skin?.model && <Badge tone="accent">{skin.model === 'slim' ? 'Slim' : 'Classic'}</Badge>}
            </div>

            <div className="skin-status">
              {skinBusy ? (
                <>
                  <Spinner size={14} /> {t("Загрузка текстуры…")}
                </>
              ) : skinError ? (
                <>
                  <Icon name="alert" size={15} /> {skinError}
                </>
              ) : skin?.url ? (
                <>
                  <Icon name="check" size={15} /> {t("Скин синхронизируется через authlib-injector")}
                </>
              ) : (
                <>
                  <Icon name="info" size={15} /> {t("У аккаунта пока нет скина")}
                </>
              )}
            </div>

            <div className="row" style={{ marginTop: 12 }}>
              <Button
                variant="primary"
                icon="external"
                onClick={() => api.app.openExternal('https://ely.by/skins')}
              >
                {t("Сменить на Ely.by")}
              </Button>
              <Button
                variant="ghost"
                icon="refresh"
                loading={skinBusy}
                onClick={() => setSkinNonce((n) => n + 1)}
              >
                {t("Обновить")}
              </Button>
            </div>

            <p className="tiny skin-note">
              {t("Ely.by меняет скин только на сайте — официальный API отдаёт текстуры лишь для\n              чтения. После сохранения нажмите «Обновить»: игра подхватит скин при следующем\n              запуске.")}
            </p>
          </div>
        </Card>
      )}

      {skinAccount && (
        <Card className="skin-card" style={{ marginBottom: 18 }}>
          <div className="skin-preview-wrap">
            <SkinPreview url={customImages?.skin ?? null} slim={skinAccount.skinModel === 'slim'} width={150} />
          </div>
          <div className="skin-info grow">
            <div className="settings-card-head">
              <div className="settings-icon">
                <Icon name="user" size={18} />
              </div>
              <div className="grow">
                <h3 style={{ fontSize: 14.5 }}>{t('Свой скин и плащ')}</h3>
                <p className="tiny">{tf`Офлайн-аккаунт: ${skinAccount.name}`}</p>
              </div>
              {skinAccount.skinModel && <Badge tone="accent">{skinAccount.skinModel === 'slim' ? t('Slim') : t('Classic')}</Badge>}
            </div>
            <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
              <Button size="sm" variant="primary" icon="plus" onClick={() => uploadSkin('classic')}>
                {t('Скин Classic')}
              </Button>
              <Button size="sm" variant="soft" icon="plus" onClick={() => uploadSkin('slim')}>
                {t('Скин Slim')}
              </Button>
              <Button size="sm" variant="ghost" icon="x" onClick={removeSkin} disabled={!customImages?.skin}>
                {t('Убрать скин')}
              </Button>
              <Button size="sm" variant="soft" icon="plus" onClick={uploadCape}>
                {t('Загрузить плащ')}
              </Button>
              <Button size="sm" variant="ghost" icon="x" onClick={removeCape} disabled={!customImages?.cape}>
                {t('Убрать плащ')}
              </Button>
            </div>
            {customImages?.cape && (
              <img
                src={customImages.cape}
                alt={t('Плащ')}
                style={{ marginTop: 10, width: 64, height: 32, imageRendering: 'pixelated', border: '1px solid rgba(127,127,127,.25)' }}
              />
            )}
            <p className="tiny skin-note">
              {t('Текстура хранится локально и добавляется в сборку как ресурс-пак. Плащ может требовать OptiFine.')}
            </p>
          </div>
        </Card>
      )}

      <div className="account-auth-grid">
        <Card className="ely-card">
          <div className="settings-card-head">
            <div className="settings-icon ely-icon">
              <Icon name="user" size={18} />
            </div>
            <div className="grow">
              <h3 style={{ fontSize: 14.5 }}>{t("Вход через Microsoft")}</h3>
              <p className="tiny">{t("Для оригинального Minecraft Java — код подтверждения в браузере")}</p>
            </div>
            <Badge tone="accent">Microsoft</Badge>
          </div>

          {msCode && (
            <div style={{ margin: '12px 0', padding: 12, borderRadius: 10, background: 'rgba(127,127,127,0.08)' }}>
              <div className="tiny">{t("Откройте страницу Microsoft и введите код (он уже в буфере обмена):")}</div>
              <div
                style={{
                  fontFamily: 'monospace',
                  fontSize: 22,
                  letterSpacing: 3,
                  fontWeight: 700,
                  margin: '8px 0',
                }}
              >
                {msCode.userCode}
              </div>
              <div className="row">
                <Button
                  size="sm"
                  variant="primary"
                  icon="external"
                  onClick={() => api.app.openExternal(msCode.verificationUri)}
                >
                  {t("Открыть страницу")}
                </Button>
                <Button size="sm" variant="ghost" onClick={msCancel}>
                  {t("Отмена")}
                </Button>
              </div>
            </div>
          )}

          <div className="ely-actions">
            <Button
              variant="primary"
              icon="user"
              loading={msBusy}
              disabled={msBusy}
              onClick={msLogin}
            >
              {t("Войти через Microsoft")}
            </Button>
          </div>

          <div className="tiny ely-note">
            {t("Лаунчер откроет страницу подтверждения и скопирует код. Пароль Microsoft не запрашивается и\n            не сохраняется; токен обновляется автоматически.")}
          </div>
        </Card>

        <Card className="ely-card">
          <div className="settings-card-head">
            <div className="settings-icon ely-icon">
              <Icon name="shield" size={18} />
            </div>
            <div className="grow">
              <h3 style={{ fontSize: 14.5 }}>{t("Вход через Ely.by")}</h3>
              <p className="tiny">{t("Логин или почта, пароль и код 2FA при необходимости")}</p>
            </div>
            <Badge tone="accent">Ely.by</Badge>
          </div>

          <div className="ely-form">
            <label className="ely-field">
              <span>{t("Логин или почта")}</span>
              <input
                className="input"
                value={login}
                placeholder={t("nickname или mail@example.com")}
                autoComplete="username"
                spellCheck={false}
                onChange={(e) => setLogin(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void elyLogin()}
              />
            </label>

            <label className="ely-field">
              <span>{t("Пароль")}</span>
              <div className="ely-pass">
                <input
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  placeholder={t("Пароль Ely.by")}
                  autoComplete="current-password"
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void elyLogin()}
                />
                <button
                  type="button"
                  className="ely-pass-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? t('Скрыть') : t('Показать')}
                </button>
              </div>
            </label>

            {needTotp && (
              <label className="ely-field">
                <span>{t("Код двухфакторной защиты")}</span>
                <input
                  className="input"
                  value={totp}
                  placeholder={t("6 цифр из приложения")}
                  inputMode="numeric"
                  maxLength={8}
                  onChange={(e) => setTotp(e.target.value.replace(/\s/g, ''))}
                  onKeyDown={(e) => e.key === 'Enter' && void elyLogin()}
                />
              </label>
            )}

            <div className="ely-actions">
              <Button
                variant="primary"
                icon="user"
                loading={elyBusy}
                disabled={!login.trim() || !password}
                onClick={elyLogin}
              >
                {t("Войти")}
              </Button>
              <Button
                variant="ghost"
                icon="external"
                onClick={() => api.app.openExternal('https://account.ely.by/register')}
              >
                {t("Создать аккаунт")}
              </Button>
            </div>
          </div>

          <div className="tiny ely-note">
            {t("Пароль используется только для получения сессии и не сохраняется. При запуске лаунчер\n            продлевает токен Ely.by автоматически.")}
          </div>
        </Card>

        <Card className="add-account">
          <div className="settings-card-head">
            <div className="settings-icon">
              <Icon name="plus" size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: 14.5 }}>{t("Новый офлайн-аккаунт")}</h3>
              <p className="tiny">{t("3–16 символов: латиница, цифры и «_»")}</p>
            </div>
          </div>
          <div className="add-account-row">
            <input
              className="input"
              value={name}
              placeholder={t("Ваш никнейм")}
              maxLength={16}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add()}
            />
            <Button variant="primary" icon="plus" loading={adding} disabled={!name.trim()} onClick={add}>
              {t("Добавить")}
            </Button>
          </div>
          <div className="tiny">
            {t("Подходит для одиночной игры и серверов без проверки Mojang. UUID вычисляется локально.")}
          </div>
        </Card>
      </div>
    </div>
  )
}
