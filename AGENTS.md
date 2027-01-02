# UnPlugged — карта проекта

Кэш для быстрого входа: где что лежит и куда идти. Содержание — в `.docs/`, код — `app/`, `shared/`,
`server/`, `bot/`. Файл уходит в каждый запрос, поэтому здесь только маршруты и порядок работы, а не
пересказ правил.

**Одна фича — одно место.** Описание живёт в одном файле; там, где о ней нужно вспомнить, стоит ссылка, а
не второй абзац того же текста. Расхождение кода и документации — ошибка в документации, но правится она
в своём единственном месте.

## 1. Что это

Браузерная настольная игра в духе Unmatched: hotseat за одним экраном, логика целиком в движке,
клиент только рисует и шлёт клики. Стиль доски примитивный: кружки, линии, сектора, текстуры.
Стек: Nuxt 4 (Vue 3 SFC), Tailwind 4, TresJS/three, vitest 4, pnpm; Node 24, Windows (PowerShell 5.1).
Документация проекта — `.docs/`, вход и правила ведения — `.docs/README.md`.

**Игрок и профиль:** хотсит — это один человек за все человеческие места, сколько людей физически сидит
за компьютером — не важно. Пока один демо-профиль на сервере, авторизация и реальный бэкенд — позже;
устройство — `.docs/achievements.md`.

## 2. Как работаем

1. **Уточнили.** Непонятное в задаче — вопрос, а не догадка. Если задача совпадает со скилом
   (`.docs/skills/`), первый ответ начинается словами «читаю `.docs/skills/<name>/SKILL.md`».
2. **План.** Файлы, что меняется, чем проверяется — до первой правки; код после явного «делай».
3. **Сделали.** Минимальный дифф: не трогаем «заодно», не переформатируем нетронутые файлы, не заводим
   второй экземпляр правила или доки.
4. **Проверили и рассказали.** Что изменено (пути), что запущено (команды), что не проверено и почему.
   Коммит и пуш — только по прямой команде владельца.

## 3. Куда смотреть

| Что нужно | Файл |
| --- | --- |
| Индекс документации, правила ведения доков | `.docs/README.md` |
| Что умеет движок: хуки, фазы, факты, действия, бой, окна | `.docs/engine.md` |
| Поток движка по файлам (как читать `shared/`) | `.docs/rules/internal-logic.mdc` |
| Архитектура, слои, папки, что где лежит | `.docs/rules/architecture.mdc` |
| Стиль кода, Vue/Tailwind, именование | `.docs/rules/code-style.mdc` |
| Чек-лист полного аудита | `.docs/rules/audit.mdc` |
| Клиент: компоненты, пресеты, вёрстка | `.docs/ui.md` |
| Доска: 3D-сцена, геометрия, текстуры, камера | `.docs/board.md` |
| Подсветки клеток и фишек: триггеры, цвета, свечение, где живёт код | `.docs/highlights.md` |
| Экран партии: раскладка, шапка, меню, битва | `.docs/game-screen.md` |
| Карты и окна выбора | `.docs/cards-ui.md` |
| Земли, старты, генератор поля | `.docs/terrain.md` |
| Контент и IP: имена карт, колода, права | `.docs/content-ip.md` |
| Герой: правила пака, карты, алгоритм | `.docs/hero-algorithm.md` |
| Статусы бойца: реестр, как ставить из карты, что закрывают, как показаны | `.docs/statuses.md` |
| Баланс героев и замеры | `.docs/hero-balance.md` |
| Контентные партии: карты, новые герои, обучение без сброса | `.docs/content-plan.md` |
| Возможности карт по типам | `.docs/card-capabilities.md` |
| Механики игры: эффекты, условия, кто из героев что использует | `.docs/mechanics.md` |
| Монетизация, запас героев | `.docs/monetization.md`, `.docs/hero-reserve.md` |
| Достижения, профиль, статистика игрока | `.docs/achievements.md` |
| Оси героев для бота | `.docs/hero-bot-axes.md` |
| Гены бота: схема, решения, волны, наборы героев и тел | `.docs/bot-genes/README.md` |
| Журнал работ по героям: замечания, правки бота, замеры | `.docs/hero-bot-work.md` |
| Стратегии живых игроков: что из них умеет бот, что нет и почём | `.docs/bot-strategies.md` |
| Справочники по референсам | `.docs/reference-heroes.md`, `.docs/reference-stats.md`, `.docs/reference-skills.md` |
| Словарь терминов | `.docs/glossary.md` |
| Лор: мир, законы, действующие лица, сюжет | `.docs/lore/world.md`, `.docs/lore/chapter-1-characters.md`, `.docs/lore/chapter-1-plot.md` |
| План интерфейса и экранов | `.docs/ui-plan.md` |
| Стиль иллюстраций и промты | `.docs/illustrations.md` |
| Грабли: что уже ломалось | `.docs/pitfalls.md` |
| Открытые задачи | `.docs/tasks.md` |
| Что и чем проверяем | `.docs/testing.md` |
| Ветки, коммиты, готовность, проверки | `.docs/workflow.md` |
| Ревью диффа: что считать дефектом | `.docs/review-rules.md`, `.docs/review-ignore.txt` |
| Первый день в проекте | `.docs/onboarding.md` |
| Где читать внешнюю документацию | `.docs/sources.md` |
| Почему решено так, а не иначе (ADR) | `.docs/decisions/README.md` |
| Пошаговые процедуры под типовую задачу | `.docs/skills/README.md` |
| Карточки запросов (bugfix, feature, refactor, review, audit) | `.docs/prompts/README.md` |

## 4. Карта кода

| Путь | Что там |
| --- | --- |
| `shared/publicApi.js` | вход движка для клиента, сервера и бота: `runAction` (проверки контракта) и ре-экспорт `runLifecycle`, `runPhase`, `runUi`, `runFact(s)` |
| `shared/core.js` | сам движок: реестр хуков, фазы, действия, форк состояния, UI-проекция |
| `shared/lifecycle/`, `shared/phases/` | хуки и фазы-брики |
| `shared/facts/` | факты для условий правил (`CELLS`, `FIGHTERS`, `run.js`) |
| `shared/actions/` | универсальные экшены |
| `shared/constants/` | хуки, моменты, правила, места, видимость полей; `ui.js` — константы интерфейса (пункты меню, вкладки карточки героя), `hints.js` — словарь текстов подсказок партии (один ключ на подсказку фазы, `.docs/engine.md`); **`tuning.js` — меняемые числа и тона: таймауты, правила партии, лимиты, длительности анимаций, фоны гексов по владельцам мест (`HEX_PLATE_COLOR`…`_4`)** (правило владельца, m01732: всё в одном месте, чтобы не искать по файлам; `rules.js` собирает `rules` из `RULES`, а `app/constants/animation.js` ре-экспортирует `ANIMATION_DURATIONS`). Земель здесь нет: движок знает `terrain` как строку, палитра — контент `server/content/terrains` |
| `shared/helpers/` | `placement.js`, `mapGenerator.js`, `random.js`, `combat.js`, `ui.js`, `color.js` (яркость цвета — подпись на плашке и контраст палитры), `plural.js` (русское согласование числа); `heroDifficulty.js` — балл сложности героя и шкала 1–5; `stats.js` + `results.js` — счётчики партии и сводка для окон итогов (`.docs/game-screen.md`), `fork.js` — форк состояния на ход |
| `shared/skills/` | способности героев и их моменты |
| `server/content/` | `heroes/{anubis,dorothy,eva,ifrit,snow-queen}` (у каждого `index.js`, `cards.js`, паспорт); общих карт нет — колоды собираются только своими; `terrains/index.js` — палитра земель (имя, цвет, плитка) и список для генератора `MAP_TERRAIN_IDS`, `terrains/images/*.webp` — текстуры по одной на землю; клиент берёт палитру с `/api/content/terrains`, картинки — с `/api/content/terrains/images/{файл}`; `statuses/index.js` — **вид** статусов бойца (название, текст, картинка плашки, цвет), клиент берёт его с `/api/content/statuses`, картинки — с `/api/content/statuses/images/{файл}`, а правила статусов — в `shared/constants/statuses.js`; `season/index.js` — текущий сезон (номер, название, описание), клиент берёт его с `/api/content/season`; `tips/index.js` — советы лобби (строки под меню), клиент берёт их с `/api/content/tips` |
| `server/` | `create.js` (сборка партии), `party.js` (state в памяти + `view`), `game-log.js` (журнал партии: записи из переходов состояния), `achievements.js` (статистика игрока и правила достижений — `.docs/achievements.md`), `real-games.js` (запись реальных партий для обучения), `api/` (Nitro) |
| `app/pages/`, `app/composables/` | страницы `lobby.vue` (лобби), `game.vue` (партия), `heroes.vue` (герои: сетка и карточка), `achievements.vue` (достижения), `error.vue`; композаблы — в доменных папках как у компонентов, общие интерфейсные — в `ui/`, запросы контента — в `api/`; полный список и правила в `.docs/rules/architecture.mdc` |
| `app/components/{atoms,board,cards,heroes,game,results,lobby,settings,profile,achievements,layout,modals}/` | атомы на `reka-ui` (префикс `A`) и доменные папки-слайсы как в FSD: доска, карты, герои, партия, итоги, лобби, настройки, профиль, достижения, каркас, общие окна; внутри папки компоненты лежат плоско, без `molecules/` и `organisms/`; каждый компонент импортируется явно; конвенции — `.docs/rules/code-style.mdc`, вёрстка — `.docs/ui.md` |
| `app/constants/` | клиентские константы: `cards.js`, `health.js`, `animation.js`, `tooltips.js`, `board.js` (доска и фигуры: `HIGHLIGHTS`, цвета по тону, геометрия 3D), `game-setup.js` (варианты и поля настройки стола); в композаблах констант нет |
| `app/ui/*.js`, `app/app.config.js` | пресеты на повторяющийся стилевой набор, склейка классов `cn` (`app/ui/cn.js`) — подробности в `.docs/rules/code-style.mdc` |
| `app/components/board/Board.vue` | доска страницы (`pages/game.vue` импортирует как `<GameBoard>`) на TresJS/three; данные — `useBoardSession`/`useBoardMap`, сцена — `useBoardScene`, камера — `useBoardCamera` — `.docs/board.md` |
| `app/composables/` | доменные папки как у компонентов: `game/`, `battle/`, `results/`, `heroes/`, `board/`, `lobby/`, `profile/`, `settings/`, `achievements/`; общие интерфейсные хелперы — в `ui/`, запросы контента — в `api/`; `app/utils/` нет, полный список — `.docs/rules/architecture.mdc` |
| `server/content/backgrounds/` | фоны экрана партии — **контент**: `index.js` (`id`, `title`, `file`, `tone`) и `images/*.webp` (1312×736). Клиент берёт список с `/api/content/backgrounds`, кадры — с `/api/content/backgrounds/images/{файл}`; в настройках — плитки по `url` с подписью `title` («Фон стола»), экран берёт `url`, а тон уходит в `screenTone`, по нему красятся цвета доски (`BOARD_TONE` в `app/constants/board.js`). Новый фон — файл в `images/` и запись в `index.js` |
| `public/fonts/*.woff2` | вариативные шрифты интерфейса (Manrope 200–800: кириллица, латиница и расширенные разрезы) — **файлы проекта, а не пакет**: `@font-face` с `unicode-range` в `app/assets/styles.css`, прелоад и кэш папки — `nuxt.config.ts`; пакетов `@fontsource-variable/*` в проекте нет |
| `app/svg/*.svg` | SVG интерфейса (импортируются как компоненты): `app/svg/brand/` — знак (пиксельная сетка 3×3) и логотип со словом в кривых, собирают `tests/support/bake-wordmark.py` (логотип) и `bake-brand.mjs` (знак и иконки); прошлый знак — `app/svg/brand/legacy/`. В `public/` остаются только те SVG/PNG, что браузер берёт по URL: `favicon*`, `icon-{192,512}.png` |
| `bot/` | `play/` (игра), `learn/` (обучение), `tools/` (замеры) — карта `bot/README.md` |
| `tests/support/` | проба плиток (`bake-tiles.mjs`), превью текстур (`pattern-preview.mjs`), тон фона для обводок поля (`image-tone.mjs`), **конвертер растров в WebP (`to-webp.mjs`)** — в репо только WebP, `.docs/illustrations.md`, сводки (`deck-stats.mjs`, `reference-stats.mjs`) и сложность героев (`hero-difficulty.mjs`), клиентский прогон стола (`hotseat-ui.js`: настоящая сессия и панели, клики по подсветке), браузерный обход партии (`hotseat-browser.mjs`: Chrome, клики по канве, скриншоты) |
| `.docs/`, `TODO`, `.refs/` | документация и задачи; `.refs/` — только для чтения глазами |

## 5. Команды

```powershell
pnpm dev                                     # Nuxt на localhost:3000 (/game — клиентская)
node node_modules\vitest\vitest.mjs run tests/unit/client/card-text.test.js --pool=threads
node node_modules\vitest\vitest.mjs run --pool=threads      # весь набор, только когда нужно
node bot/tools/run.js --seeds=200 --heroes=anubis,ifrit  # фаззинг пары (то же: pnpm test:bot)
node bot/tools/run.js --seeds=20 --policy=search         # живой бот на паре героев (метрики, не фаззинг)
node bot/tools/hotseat.js --games=500                    # фаззинг стола на 4 людей (то же: pnpm test:hotseat)
node bot/tools/hotseat.js --seed=18 --players=4          # разобрать одну находку по сиду (лог действий в отчёте)
node bot/tools/hotseat.js --mode=teams --games=200        # фаззинг командного стола 2×2
node bot/tools/team.js --matchup=anubis,dorothy:eva,ifrit --games=30 --workers=8  # командный замер 2×2 (по умолчанию search)
node bot/tools/team.js --all --games=30 --workers=12            # полная матрица составов 2×2
$env:UI_SEEDS='20'; node node_modules\vitest\vitest.mjs run tests/scenarios/hotseat-ui.test.js --pool=threads  # клиентский прогон того же стола: клики по подсветке, пустые экраны, кнопки-пустышки, падения панелей
node tests/support/hotseat-browser.mjs --steps=60 --seed=5 --headful  # живой Chrome: канва, карты, кнопки, скриншоты в .workbuddy/browser/<сид>
node node_modules\vitest\vitest.mjs run tests/unit/core/immutability.test.js --pool=threads
pnpm test:matrix -- --policy=search --workers=20   # матрица матчапов и метрики по героям (живой бот): 30 партий на пару = 600 партий
pnpm test:matrix -- --policy=net --policy-b=search --games=10 --workers=8  # две оценки листа (.docs/hero-balance.md §17)
$env:SEARCH_TIME='400'; node bot/tools/matrix.js --games=30 --workers=20 --policy=search  # замеры = винрейты героев и общий: 30 партий на пару × 20 воркеров, 600 партий
# `stats.js` — легаси A/B политик; для винрейтов героев не используем.
node bot/tools/think.js --time=1000 --samples=5          # проба хода с бюджетом времени (тот же код, что в браузере); --turn=0 — лист по глубине вместо «думать ход целиком»
node bot/learn/train.js --games=1500 --epochs=300 --workers=12 --chunk=60   # обучение оценки (.docs/hero-balance.md §18); реальные партии из .data/real-games подмешиваются
node bot/learn/evolve.js --hero=anubis --versus=all --games=100 --pop=4 --genes=8 --generations=3  # эволюционный цикл генов; чемпион — .data/evolution/
node bot/tools/offset-ab.js --games=1500 --policy=trade    # парный A/B смещения: один сбор, фиты на одних строках (§89)
node bot/tools/gates.js --games=30 --out=.workbuddy/gates/on.json   # перебор решений: меняет ли гейт BOT_GENE_* выбор листа (§89); сравнение — --compare=a.json,b.json
node bot/tools/axis-info.js --games=300    # признак против цены: добавляет к 133 признакам handRisk и цену давления, сравнивает точность (§90)
node bot/tools/search-probe.js --games=40 --states=160 --iterations=24 --perturb=budget   # доходит ли цена до сыгранного действия: детерминированный поиск, плечи «цены/без цен/placebo/контроль» (§94–§96)
node bot/tools/search-probe.js --balanced=1 --states=900 --iterations=24   # то же по парам: квота 30 состояний на пару «герой × враг» (§96.1)
node bot/tools/prep-ceiling.js --games=40   # потолок подготовки: в какой доле решений вариант вообще может появиться (§95.3)
node bot/tools/sq-stats.js --hero=snow-queen --games=30 --workers=12   # разрез побед героя: место, соперник, исход (§96.4)
node bot/tools/drag-check.js --games=1 --workers=12   # проверка затяжки: длина, доля первых убийств, пасы; второй запуск с BOT_GENE_PRICES=0 (§97.2)
# Ученик и Python-тренер удалены (m03565, .docs/hero-balance.md §64): команд `rank.js`, `trainer/*` и политики `qprior` больше нет;
# замеры идут живым ботом — `matrix.js` политикой `search` с выученным листом (.docs/hero-balance.md §62–§63).
node tests/support/bake-tiles.mjs            # проба плиток всех земель → PNG в temp
python tests/support/bake-wordmark.py       # логотип: знак-сетка + слово Onest в кривых → app/svg/brand/logo*.svg (шрифт — tests/support/fonts/Onest-700.ttf)
node tests/support/bake-brand.mjs            # знак-сетка → app/svg/brand/mark*.svg; иконки для URL → public/favicon*, icon-*.png (нужен sharp)
python tests/support/bake-logo.py            # прошлый знак (скруглённая U) → app/svg/brand/legacy (нужны fontTools, brotli, uharfbuzz)
node tests/support/pattern-preview.mjs       # превью текстур → PNG в системный temp
node tests/support/to-webp.mjs <файлы…>      # растр → WebP рядом с исходником (в репо только WebP, .docs/illustrations.md)
node tests/support/reference-stats.mjs       # сводка по колодам → .docs/reference-stats.md
node tests/support/deck-stats.mjs            # сводка по нашим колодам → .docs/hero-balance.md §8
node tests/support/hero-difficulty.mjs       # сложность героев: метрики пака, расчёт 1–5 и что стоит в index.js
node node_modules\prettier\bin\prettier.cjs --write <файлы…>
pnpm docs:check                               # документация: каждый файл есть в карте, frontmatter, живые ссылки
node node_modules\nuxt\bin\nuxt.mjs build    # ожидаем BUILD_EXIT=0
```

## 6. Проверки

- **Вёрстку и стили агент не проверяет вообще** (требование владельца): шаблоны, классы, цвета, размеры,
  отступы, шрифты, флаги отрисовки — это владелец смотрит глазами сама. Ни тестов, ни сборки после таких
  правок не гоняем: сборка `nuxt build` идёт 5–6 минут, и это время тратится зря. Сломанный шаблон тоже
  видно глазами — страница просто не отрисуется.
- **Тестов на дизайн и вёрстку не заводим, существующие удаляем** (требование владельца): тест не проверяет
  Tailwind-классы, цвета, размеры, отступы, `style`, иконки, расположение панелей и прочую отрисовку. Если
  такой тест уже есть — он удаляется, а не чинится. Тест проверяет механику, логику, данные и события.
- **Тексты интерфейса в тестах не зашиваем** (требование владельца): подписи, заголовки, описания достижений
  и прочая копия меняются — проверять её точные формулировки тестом не нужно. Текст карт и правил — часть
  контракта контента, для него отдельные тесты контента/правил.
- **Не гоняем тесты по 20 минут и не гоняем их после каждой правки.** Полный набор — только под системную
  правку (движок, генератор, контент-схемы, конфиг сборки, зависимости), которую владелец явно просил
  проверить.
- Логика — тесты затронутого файла, не весь набор.
- Системное (движок, генератор, контент-схемы, конфиг сборки, зависимости) — весь набор + фаззинг + сборка.
- Shell — PowerShell 5.1, только `node node_modules\...` вместо `pnpm exec`; повышение прав не запрашиваем.
- Документация — `pnpm docs:check`: каждый док упомянут в карте `AGENTS.md`, у правил и скилов
  есть frontmatter, относительные ссылки живые.
- **Текст файлов правим только инструментами правки** (`read`/`edit`/`write` или Node с `fs` в UTF-8).
  `Get-Content`/`Set-Content` в PowerShell 5.1 читают UTF-8 как ANSI и превращают кириллицу в мусор
  (`app/composables/board/useBoardMap.js` и `server/utils.js` уже пострадали; лечится обратным маппингом
  cp1251 → UTF-8, но лучше не доводить).

## 7. Скилы

| Задача | Скил |
| --- | --- |
| Новый герой целиком: пак, карты, паспорт, тесты | `.docs/skills/new-hero/SKILL.md` |
| Новая карта, правка текста и чисел; присланный блок карты («поправь» — правим все поля) | `.docs/skills/new-card/SKILL.md` |
| Правка движка: хук, фаза, действие, факт | `.docs/skills/engine-change/SKILL.md` |
| Новый компонент или экран | `.docs/skills/new-component/SKILL.md` |
| Замер бота и разбор его находок | `.docs/skills/bot-measure/SKILL.md` |
| Переучивание бота, победы по всем героям, профиль героя (что влияет, что нет), рекомендации по коридору | `.docs/skills/bot-balance/SKILL.md` |
| Аудит перед merge: что проверить целиком | `.docs/skills/audit/SKILL.md` |
| Ревью диффа по правилам проекта | `.docs/skills/code-review/SKILL.md` |
| Основной аватар-гекс героя из присланного PNG: кадр, WebP, имя, папка, отступ сверху | `.docs/skills/hex-avatar/SKILL.md` |
| Промт для кадра (фон, арт, аватар): один текст по-русски, без негатива; затем WebP и тон фона | `.docs/skills/illustration-prompt/SKILL.md` |

Скил — это порядок работы и чек-лист, а не второй экземпляр правил: правила кода в `.docs/rules/`, каждая
фича — в своём файле из таблицы выше. Каталог и формат — `.docs/skills/README.md`.
