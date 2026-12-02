import { t, tf } from '../i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MrSearchHit } from '../../shared/types'
import { api, errText, fmtNumber } from '../api'
import { useApp } from '../context'
import {
  Badge,
  Button,
  Card,
  ConfirmButton,
  EmptyState,
  Icon,
  PageHeader,
  RemoteIcon,
  SearchInput,
  Select,
  SpinnerBlock,
  cx,
} from '../ui'

export default function Modpacks() {
  const { state, toast, refresh, selectInstance, go } = useApp()
  const [source, setSource] = useState<'modrinth' | 'curseforge'>('modrinth')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'downloads' | 'newest' | 'updated'>('downloads')
  const [loader, setLoader] = useState<'' | 'fabric' | 'forge' | 'neoforge' | 'quilt'>('')
  const [hits, setHits] = useState<MrSearchHit[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [installing, setInstalling] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const requestRef = useRef(0)

  const load = useCallback(
    async (offset: number, reset: boolean) => {
      const request = ++requestRef.current
      setLoading(true)
      try {
        const result =
          source === 'curseforge'
            ? await api.curseforge.search({
                query,
                kind: 'modpack',
                loader: loader || undefined,
                offset,
                limit: 24,
              })
            : await api.modrinth.search({
                query,
                type: 'modpack',
                loader: loader || undefined,
                offset,
                limit: 24,
                sort: query.trim() ? 'relevance' : sort,
              })
        if (request !== requestRef.current) return
        setHits((prev) => (reset ? result.hits : [...prev, ...result.hits]))
        setTotal(result.total_hits)
      } catch (e) {
        if (request === requestRef.current) toast(errText(e), 'err')
      } finally {
        if (request === requestRef.current) setLoading(false)
      }
    },
    [query, sort, source, loader, toast],
  )

  useEffect(() => {
    const timer = setTimeout(() => void load(0, true), query.trim() ? 420 : 0)
    return () => clearTimeout(timer)
  }, [load, query])

  const install = async (hit: MrSearchHit) => {
    setInstalling(hit.project_id)
    try {
      const result =
        source === 'curseforge'
          ? await api.curseforge.installModpack(hit.project_id)
          : await api.modpacks.install(hit.project_id)
      const instance = 'instance' in result ? result.instance : result
      await refresh()
      selectInstance(instance.id)
      toast(tf`Сборка «${instance.name}» установлена`, 'ok')
      go('instances')
    } catch (e) {
      toast(errText(e), 'err')
    } finally {
      setInstalling(null)
    }
  }

  const installedFor = (hit: MrSearchHit) =>
    state.instances.find((i) => i.modpack?.projectId === hit.project_id)

  const open = (instanceId: string) => {
    selectInstance(instanceId)
    go('instances')
  }

  const remove = async (hit: MrSearchHit, instanceId: string, name: string) => {
    if (removing) return
    setRemoving(hit.project_id)
    try {
      await api.instances.remove(instanceId)
      await refresh()
      toast(tf`Сборка «${name}» удалена`, 'ok')
    } catch (e) {
      toast(errText(e), 'err')
    } finally {
      setRemoving(null)
    }
  }

  const importFile = async () => {
    const file = await api.app.pickFile([{ name: t('Сборки Modrinth'), extensions: ['mrpack'] }])
    if (!file) return
    setImporting(true)
    try {
      const result = await api.modpacks.installFile(file)
      await refresh()
      selectInstance(result.instance.id)
      toast(tf`Сборка «${result.instance.name}» импортирована`, 'ok')
      go('instances')
    } catch (e) {
      toast(errText(e), 'err')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div>
      <PageHeader
        title={t("Сборки Modrinth")}
        subtitle={t("Готовые модпаки: скачиваются целиком и появляются как отдельная сборка")}
        actions={
          <Button variant="soft" icon="download" loading={importing} onClick={importFile}>
            {t("Импорт .mrpack")}
          </Button>
        }
      />

      <div className="info-banner" style={{ marginBottom: 16 }}>
        <Icon name="package" size={17} />
        <div className="grow">
          {t("Сборка устанавливается со всеми модами и настройками. Поддерживаются Fabric, Forge,\n          NeoForge, Quilt и Vanilla.")}
        </div>
        <span className="banner-hint">{t("Перетащите .mrpack в окно")}</span>
      </div>

      <div className="project-toolbar">
        <SearchInput value={query} onChange={setQuery} placeholder={t("Найти сборку: Better MC, Cobblemon…")} />
        <div style={{ width: 160 }}>
          <Select
            value={source}
            onChange={(e) => {
              setSource(e.target.value as 'modrinth' | 'curseforge')
              setHits([])
            }}
          >
            <option value="modrinth">Modrinth</option>
            <option value="curseforge">CurseForge</option>
          </Select>
        </div>
        <div style={{ width: 180 }}>
          <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="downloads">{t("По популярности")}</option>
            <option value="newest">{t("Новые")}</option>
            <option value="updated">{t("Обновлённые")}</option>
          </Select>
        </div>
        <div style={{ width: 180 }}>
          <Select
            value={loader}
            onChange={(e) => setLoader(e.target.value as '' | 'fabric' | 'forge' | 'neoforge' | 'quilt')}
          >
            <option value="">{t("Все загрузчики")}</option>
            <option value="fabric">Fabric</option>
            <option value="forge">Forge</option>
            <option value="neoforge">NeoForge</option>
            <option value="quilt">Quilt</option>
          </Select>
        </div>
        <span className="tiny">{total > 0 ? tf`${fmtNumber(total)} сборок` : ''}</span>
      </div>

      {loading && hits.length === 0 ? (
        <SpinnerBlock text={t("Поиск сборок в Modrinth…")} />
      ) : hits.length === 0 ? (
        <EmptyState
          icon="package"
          title={t("Сборки не найдены")}
          text={t("Попробуйте изменить запрос или выбрать другой загрузчик.")}
        />
      ) : (
        <>
          <div className="project-grid">
            {hits.map((hit) => {
              const local = installedFor(hit)
              return (
                <Card
                  key={hit.project_id}
                  className={cx('project-card card-hover', local ? 'installed' : undefined)}
                >
                  <div className="project-top">
                    <RemoteIcon src={hit.icon_url} fallback={hit.title} size={56} radius={14} />
                    <div className="grow">
                      <div className="project-title" style={{ fontSize: 15 }}>
                        {hit.title}
                      </div>
                      <div className="project-author">{t("от")} {hit.author}</div>
                      <div className="row" style={{ gap: 5, marginTop: 7, flexWrap: 'wrap' }}>
                        {(hit.display_categories ?? hit.categories).slice(0, 3).map((c) => (
                          <Badge key={c}>{c}</Badge>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="project-desc" style={{ minHeight: 50, WebkitLineClamp: 3 }}>
                    {hit.description}
                  </div>
                  <div className="project-foot">
                    <span className="project-stats">
                      <Icon name="download" size={13} /> {fmtNumber(hit.downloads)}
                    </span>
                    {local ? (
                      <>
                        <Badge tone="green">{t("Скачано")}</Badge>
                        <div className="project-actions">
                          <Button size="sm" variant="soft" icon="arrowRight" onClick={() => open(local.id)}>
                            {t("Открыть")}
                          </Button>
                          <ConfirmButton
                            size="sm"
                            confirmText={t("Удалить?")}
                            onConfirm={() => void remove(hit, local.id, local.name)}
                          >
                            {t("Удалить")}
                          </ConfirmButton>
                        </div>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="primary"
                        icon="download"
                        loading={installing === hit.project_id}
                        onClick={() => install(hit)}
                      >
                        {t("Установить")}
                      </Button>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>
          {hits.length < total && (
            <div className="load-more">
              <Button variant="soft" loading={loading} onClick={() => load(hits.length, false)}>
                {t("Показать ещё")}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
