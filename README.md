<div align="center">

<img src="build/icon.png" alt="Relax Launcher" width="96" />

# Relax Launcher

**Быстрый, лёгкий и красивый лаунчер Minecraft для Windows и Linux (Debian/Ubuntu).**  
Vanilla, Fabric и Forge, Modrinth, Ely.by, автоподбор Java и FPS Boost — всё в одном окне.

[![Сайт](https://img.shields.io/badge/Сайт-relaxlr.github.io-5eead4?style=for-the-badge)](https://relaxlr.github.io/)
[![Версия](https://img.shields.io/github/v/release/veer47194-design/relax-launcher?style=for-the-badge&logo=github&color=7c5cff&label=release)](https://github.com/veer47194-design/relax-launcher/releases/latest)
[![Windows](https://img.shields.io/badge/Windows-10%2F11-0078D6?style=for-the-badge&logo=windows&logoColor=white)](https://www.microsoft.com/windows)
[![Лицензия](https://img.shields.io/badge/license-MIT-34d399?style=for-the-badge)](LICENSE)
[![Скачивания](https://img.shields.io/github/downloads/veer47194-design/relax-launcher/total?style=for-the-badge&logo=download&color=38bdf8)](https://github.com/veer47194-design/relax-launcher/releases)

</div>

> Ниже — возможности лаунчера, а затем **гайд по сборке из исходников**. Если нужен просто готовый лаунчер, переходи к разделу [«Скачать»](#скачать).

![Главный экран лаунчера](docs/screenshot.png)

<details>
<summary>Приветственный экран при запуске</summary>

![Приветствие в Relax Launcher](docs/welcome.png)

</details>

## Скачать

Последняя версия всегда лежит в [релизах](https://github.com/veer47194-design/relax-launcher/releases/latest).

|Файл|Что это|
|---|---|
|[Relax-Launcher-Setup-0.1.9.exe](https://github.com/veer47194-design/relax-launcher/releases/download/v0.1.9/Relax-Launcher-Setup-0.1.9.exe)|Установщик NSIS: выбор папки, ярлыки на рабочем столе и в меню «Пуск»|
|[Relax-Launcher-Portable-0.1.9.exe](https://github.com/veer47194-design/relax-launcher/releases/download/v0.1.9/Relax-Launcher-Portable-0.1.9.exe)|Portable-версия: просто скопируйте и запустите без установки|
|[Relax-Launcher-linux-0.1.9.deb](https://github.com/veer47194-design/relax-launcher/releases/download/v0.1.9/Relax-Launcher-linux-0.1.9.deb)|Debian/Ubuntu: `sudo apt install ./Relax-Launcher-linux-0.1.9.deb`. Зависимости GTK/NSS/звука подтянутся через apt автоматически|

> Установщик **не подписан цифровой подписью**. Windows может показать SmartScreen: нажмите «Подробнее» → «Выполнить в любом случае». Это нормально для локальной сборки. На Linux автообновление через лаунчер не запускается — баннер ведёт на страницу релиза, где лежит свежий `.deb`.

## Возможности

### Игра

- **Все версии Minecraft** — манифест Mojang, релизы и снапшоты; установленные версии можно проверить или удалить.
- **Vanilla / Fabric / Forge / NeoForge** — Fabric из Fabric Meta, Forge и NeoForge через официальные installer'ы и BootstrapLauncher. Quilt пока не поддерживается.
- **Java без головной боли** — рантаймы Mojang скачиваются автоматически, системные JDK находятся сами, свою Java можно указать вручную.
- **Тонкая настройка запуска** — память, `-Xms/-Xmx`, пресеты GC (G1GC / Aikar / ZGC), свои JVM-флаги, размер окна и настоящий полноэкранный режим.
- **Диагностика крашей** — причина из crash-report, время, топ подозреваемых модов и подсказки. Кнопка «Анализ краша» и копирование диагноза.
- **Forge без `ResolutionException`** — файлы вида `[1.20.1] Mod.jar` переименовываются при установке и перед запуском: такие имена создают конфликтующие Java-модули и роняют игру.

### Контент

- **Modrinth** — моды, готовые сборки, ресурс-паки и шейдеры; поиск, сортировки, фильтры по версии MC и загрузчику.
- **«Скачано» в каталоге** — установленные моды, сборки, паки и шейдеры помечаются зелёным бейджем и удаляются прямо из карточки; для сборки рядом есть кнопка «Открыть».
- **Установка с зависимостями** — обязательные зависимости подтягиваются рекурсивно, `.jar` можно включать и выключать одним кликом.
- **`.mrpack`** — импорт сборок с диска или перетаскиванием в окно; `overrides/` и `client-overrides/` распаковываются, поддерживается Vanilla/Fabric/Forge.
- **FPS Boost** — Sodium, Lithium, FerriteCore, Krypton и ещё десяток оптимизаций, которые можно поставить одним нажатием.
- **Иконки модов** — читаются прямо из JAR (`fabric.mod.json`, `mods.toml`, `pack.png`), а не скачиваются из сети.
- **Экспорт сборки в `.zip`** — моды, конфиги, ресурс-паки, шейдеры и `options.txt`; по желанию сохраняются миры. В архиве лежит `relax-pack.json` с метаданными.

### Аккаунты и скины

- **Офлайн-профили** с корректным UUID (`MD5("OfflinePlayer:<ник>")`).
- **Ely.by** — вход с логином/почтой и паролем, 2FA, обновление токена при каждом запуске, `authlib-injector` и реальный accessToken в игре. Пароль не сохраняется — только токен.
- **Скин Ely.by** — превью текущей текстуры с учётом модели Classic/Slim и быстрый переход на сайт для смены. Голова из реального скина теперь показывается и в сайдбаре, и в карточке аккаунта.

### Интерфейс

- 12 тем, 12 пресетов акцента и свой цвет с гармоничным вторым оттенком.
- 6 фонов, свои обои с настройкой прозрачности, плотность, размер текста, 4 шрифта, режим «меньше анимаций».
- Стартовый экран «Добро пожаловать в Relax Launcher», плавные переходы и своя иконка в панели задач.
- Галерея скриншотов с просмотрщиком, история загрузок с паузой и отменой, живая консоль.
- Анимации построены на `opacity`/`transform`, длинные списки используют `content-visibility` — интерфейс не лагает на больших сборках. Режим «меньше анимаций» отключает эффекты полностью.
- **Меньше «Не отвечает»** — вывод игры читается с учётом backpressure, а строки в консоль отправляются пачками: поток логов мод больше не блокирует ни Java, ни интерфейс.
- **Автообновление** — тихая проверка GitHub Releases при запуске, баннер с версией и кнопка «Обновить»: она сама скачает установщик с прогрессом и запустит его. Проверку можно отключить в настройках.
- **Разделы загружаются по требованию** — тяжёлые страницы вынесены в отдельные чанки, поэтому лаунчер открывается быстрее.

## Гайд по исходникам

Здесь начинается инструкция для тех, кто хочет собрать Relax Launcher из исходников. Если вам просто нужна готовая программа — скачайте установщик в разделе [«Скачать»](#скачать), следующий шаг не обязателен.

### Что понадобится

- **Windows 10/11 (x64)** — лаунчер собирается и работает только под 64-битный Windows.
- **Node.js 20+ и npm** — сборка main/preload идёт через esbuild, renderer — через Vite. Проверьте версии: `node -v` и `npm -v`.
- **Git** — чтобы клонировать репозиторий (можно также скачать исходники ZIP-архивом на странице репозитория).
- **Интернет** — для установки зависимостей, а затем для загрузки версий Minecraft, модов и Java при первом запуске.
- **Свободное место** — несколько гигабайт: зависимости сборки, рантайм Java и файлы игры.

### Установка и запуск

```bash
git clone https://github.com/veer47194-design/relax-launcher.git
cd relax-launcher
npm install
npm run build     # esbuild (main + preload) и Vite (renderer)
npm start         # запустить приложение
```

Для разработки с горячей перезагрузкой интерфейса и автопересборкой main:

```bash
npm run dev
```

Проверка типов:

```bash
npm run typecheck
```

Сборка установщика и portable-версии:

```bash
npm run dist:win
# результат — в папке release/
```

Пакет `.deb` для Debian/Ubuntu собирается на Linux (на Windows нужен Docker/WSL):

```bash
npm run dist:linux
# результат — release/Relax-Launcher-linux-<version>.deb
```

В репозитории `.deb` собирается автоматически в GitHub Actions: workflow `.github/workflows/linux-deb.yml` запускается на `ubuntu-latest` и загружает готовый пакет в последний релиз.

Для Debian пакет оптимизирован: из Electron удалены лишние локали (оставлены `en` и `ru`), архив упакован в xz, а список зависимостей явно содержит нужные библиотеки — `apt install` подтянет их сам. Устаревший `libappindicator1` в зависимости не входит.

> **npm 12+**: если после `npm install` Electron не запускается, разрешите скрипты зависимостей:  
> `npm install-scripts approve electron esbuild` или вручную `node node_modules/electron/install.js`.

## Горячие клавиши

|Клавиши|Действие|
|---|---|
|`Ctrl+1…9`, `Ctrl+0`|Главная, Сборки, Версии, Моды, Сборки Modrinth, Ресурс-паки, Шейдеры, Аккаунты, Скриншоты, Загрузки|
|`Ctrl+,`|Настройки|
|`←` / `→`|Предыдущий / следующий скриншот в просмотрщике|
|`F2` в игре|Сделать скриншот — он появится в галерее|

## Где хранятся данные

- Конфиг: `%APPDATA%\Relax Launcher\config.json`
- Свои обои: `%APPDATA%\Relax Launcher\backgrounds`
- Игра, версии, библиотеки, ресурсы, Java, логи: `%APPDATA%\Relax Launcher\data` (путь меняется в настройках)
- Каждая сборка: `data\instances\<id>` (моды — в `mods`, скриншоты — в `screenshots`)

## Структура проекта

```
src/
  main/        основной процесс Electron
    mojang.ts        манифест, версии, библиотеки, ресурсы, natives
    fabric.ts        Fabric Meta и профили загрузчика
    forge.ts         Forge promotions, установщик и version JSON
    ely.ts           авторизация Ely.by, токен, authlib-injector, скины
    java.ts          поиск и загрузка Java
    launch.ts        аргументы запуска, JVM-флаги, процесс игры
    modrinth.ts / mods.ts / modpack.ts   контент Modrinth
    zip.ts           чтение и запись ZIP
    instanceExport.ts  экспорт сборки в .zip
    screenshots.ts   галерея снимков
    update.ts        проверка и загрузка обновлений с GitHub Releases
    crash.ts         разбор краш-репортов
    ipc.ts           IPC-хендлеры
  preload/     мост contextBridge (window.relax)
  renderer/    React-интерфейс
  shared/      общие типы и контракт API
scripts/       сборка и dev-запуск (esbuild + Vite)
build/         иконки для установщика
```

## Заметки

- Поддерживаются сборки Vanilla, Fabric, Forge и NeoForge; Quilt пока нет. Для NeoForge версия подбирается из Maven-метаданных проекта.
- Экспорт использует собственный ZIP-writer с методом `store`: JAR и PNG уже сжаты, перепаковка не нужна. Ограничение — 4 ГБ и 65535 файлов (без ZIP64).
- Официальный API Ely.by умеет только **читать** скины — смена выполняется на сайте, а лаунчер подхватывает текстуру через authlib-injector.
- Офлайн-аккаунты запускаются с `--accessToken 0` и `--userType legacy`; для Ely.by — реальный токен, `--userType mojang` и authlib-injector.
- Для старых версий Forge (1.12.2 и ниже) нужна Java 8 — лаунчер попробует скачать подходящий рантайм Mojang.
- Обновления проверяются через GitHub Releases: результат «есть обновление» кешируется на 6 часов, «нет обновления» — на 30 минут. Кнопка «Обновить» скачивает установщик во временную папку и сразу запускает его; лаунчер закрывается только после успешного старта установщика. Если API GitHub отдаёт 403 из-за лимита запросов, версия определяется по странице `/releases/latest` — баннер обновления появляется и в этом случае.
- Повреждённый `config.json` больше не затирается: лаунчер сохраняет копию `.bad-<дата>` и показывает предупреждение. Недоступная папка данных автоматически заменяется на стандартную.
- Загруженные библиотеки и ресурсы проверяются по SHA-1 (с маркером, чтобы не хешировать гигабайты при каждом запуске), а ZIP-экспорт пишется во временный файл и не портит старый архив при ошибке.

## Лицензия

[MIT](LICENSE) © 2026 Relax
