import { t, tf } from '../i18n'
import { useEffect, useState } from 'react'
import type { Cosmetic } from '../../shared/types'
import { api, errText, cx } from '../api'
import { useApp } from '../context'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  PageHeader,
  Select,
} from '../ui'

const KIND_LABEL: Record<Cosmetic['kind'], string> = {
  weapon: t('Оружие'),
  wings: t('Крылья'),
  hat: t('Шляпки'),
  cape: t('Плащи'),
}

export default function Cosmetics() {
  const { state, instance, selectInstance, go, toast } = useApp()
  const [items, setItems] = useState<Cosmetic[]>([])
  const [current, setCurrent] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let alive = true
    if (!instance) {
      setItems([])
      setCurrent(null)
      return
    }
    setLoading(true)
    Promise.all([api.cosmetics.list(), api.cosmetics.current(instance.id)])
      .then(([list, active]) => {
        if (!alive) return
        setItems(list)
        setCurrent(active)
      })
      .catch((e) => toast(errText(e), 'err'))
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [instance?.id, toast])

  const apply = async (id: string, title: string) => {
    if (!instance) return
    setBusy(id)
    try {
      await api.cosmetics.apply(instance.id, id)
      setCurrent(id)
      toast(tf`«${title}» надето · перезапустите игру, чтобы увидеть`, 'ok')
    } catch (e) {
      toast(errText(e), 'err')
    } finally {
      setBusy(null)
    }
  }

  const clear = async () => {
    if (!instance) return
    setBusy('clear')
    try {
      await api.cosmetics.clear(instance.id)
      setCurrent(null)
      toast(t('Косметика снята — перезапустите игру'), 'ok')
    } catch (e) {
      toast(errText(e), 'err')
    } finally {
      setBusy(null)
    }
  }

  if (!instance) {
    return (
      <div>
        <PageHeader
          title={t("Косметика")}
          subtitle={t("Анимированные крылья, оружие, шляпы и плащи — только для вас")}
        />
        <EmptyState
          icon="sparkles"
          title={t("Сначала создайте сборку")}
          text={t("Косметика ставится отдельным ресурс-паком в конкретную сборку.")}
          action={
            <Button variant="primary" icon="plus" onClick={() => go('instances')}>
              {t("Перейти к сборкам")}
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title={t("Косметика")}
        subtitle={tf`${instance.name} · Minecraft ${instance.mcVersion} · только вы видите эффект`}
        actions={
          <div style={{ width: 230 }}>
            <Select value={instance.id} onChange={(e) => selectInstance(e.target.value)}>
              {state.instances.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      <div className="info-banner" style={{ marginBottom: 16 }}>
        <Icon name="sparkles" size={17} />
        <div className="grow">
          {t("Косметика ставится отдельным ресурс-паком только для этой сборки. Её видите только вы —\n          другие игроки видят обычные предметы и крылья. Анимация работает в игре; чтобы применить\n          выбор, перезапустите Minecraft.")}
        </div>
        {current && (
          <Button size="sm" variant="ghost" loading={busy === 'clear'} onClick={clear}>
            {t("Снять")}
          </Button>
        )}
      </div>

      {loading && items.length === 0 ? (
        <div className="spinner-block">{t("Загрузка косметики…")}</div>
      ) : (
        <div className="project-grid">
          {items.map((item) => {
            const active = current === item.id
            return (
              <Card key={item.id} className={cx('project-card card-hover', active && 'installed')}>
                <div className="project-top">
                  <span className="cosmetic-icon" aria-hidden>
                    {item.icon}
                  </span>
                  <div className="grow">
                    <div className="project-title">{item.title}</div>
                    <div className="row" style={{ gap: 5, marginTop: 6 }}>
                      <Badge tone="accent">{KIND_LABEL[item.kind]}</Badge>
                      <Badge tone="blue">3D</Badge>
                      <Badge>{item.frames} {t("кадров")}</Badge>
                      {active && <Badge tone="green">{t("Надето")}</Badge>}
                    </div>
                  </div>
                </div>
                <div className="project-desc">{item.description}</div>
                <div className="project-foot">
                  <span className="cosmetic-swatches">
                    <i style={{ background: item.colors[0] }} />
                    <i style={{ background: item.colors[1] }} />
                  </span>
                  <Button
                    size="sm"
                    variant={active ? 'ghost' : 'primary'}
                    loading={busy === item.id}
                    onClick={() => apply(item.id, item.title)}
                  >
                    {active ? t('Надеть снова') : t('Надеть')}
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}
      <div className="tiny" style={{ marginTop: 14 }}>
        {t("Ресурс-пак лежит в папке сборки resourcepacks и не заменяет ваши моды. Снятие удаляет только\n        пак Relax Launcher, остальные ресурс-паки не трогаются.")}
      </div>
    </div>
  )
}
