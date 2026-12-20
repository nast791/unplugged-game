import { assistantImportance, cardById, heroIds } from './pool.js';
import { rules } from '#shared/constants/rules.js';
import { effectiveAttackRange, fighterStatuses, hasStatus } from '#shared/constants/statuses.js';
import { nodeExtraTerrains } from '#shared/helpers/placement.js';
import { remainingActions } from '#shared/helpers/turn.js';
import {
  resourceOf,
  resourceProgress,
  resourceReady,
  resourceSpec,
  resourceSteps,
} from './resources.js';
import { fragileMechanic, mechanicLossWeight } from './axes.js';
import { BODY_KEY, gene } from './policy.js';
import { lethalRiskOf } from './counting.js';
import {
  appliedStatusOf,
  defenseRiskOf,
  handPressureOf,
  healOf,
  threatenedStatusOf,
} from './prices.js';
import { threatOf, capabilitiesOf } from './capabilities.js';
import { heroes } from '../../server/content/index.js';
import { cellDistances } from './actionFeatures.js';

/**
 * Оценка позиции для поиска: маленькая линейная модель на признаках состояния.
 *
 * Это первый шаг «экспертной итерации»: признаки считаются по открытым данным (здоровье, бойцы, рука,
 * колода, ресурс героя, ход партии), веса подбираются на трассах поиска (`bot/learn/train.js`), а поиск берёт
 * оценку вместо ручной формулы (`SEARCH_EVAL=net`). Модель нарочно крошечная: её видно целиком, она
 * считается за микросекунды и не тянет за собой библиотек — сеть нужна как оценка листа, а не как игрок.
 *
 * **Герой — часть признака (§18).** Первая версия модели не знала, кто играет, и общие признаки работали
 * прокси архетипа: в весах `fighters` и `resources` вышли с обратным знаком (у одних героев помощники —
 * сила, у других — расход). Поэтому к базовым признакам добавлены три блока: кто мой герой
 * (`hero:<id>`), кто герой соперника (`rival:<id>`) и как **мой** герой меняет смысл ключевых признаков
 * (`<признак>@<id>` — взаимодействие). Индикатор героя внутри партии постоянен, поэтому он не двигает
 * ранжирование листьев, но снимает с базовых весов чужую работу; взаимодействия ранжирование меняют.
 *
 * **Ресурс героя — из пака (§19).** Прежние `resources` и `items` считали копии предметов по хардкоду
 * состояний, поэтому у Снежной королевы признак не видел пул осколков «во льду» и умножался на `count`
 * копии (12). Теперь три признака читают **порог из правил героя** (`bot/play/resources.js`): готовность к
 * порогу, сам порог и карты-топливо в руке.
 *
 * **Покой, чужая рука, помощники и заморозка (§20).** Четыре признака по инвентарю условий всех шести
 * паков: не двигался ли мой герой (`movedThisTurn` — условие «Погребального звона», «Суда молчит»,
 * «Слепая ярость»), запас чужой руки (её размер, а не разница), здоровье помощников отдельно от героя
 * (у Ифрита духи — двигатель, у Анубиса Амат — расход) и заморозка (`SET_STATUS` Снежной королевы).
 * **Механики карт, которых не было в признаках (m02640).** Аудит всех паков показал, из чего вообще
 * состоят свойства: битва (`COMBAT`), окна выбора (`PICKED`), предметы-состояния (`ITEMS`), группы бойцов,
 * сброс и раскрытая колода, остаток действий. Под это добавлены признаки `combatOpen`/`combatLead`,
 * `reach`/`adjacentFoes`/`room`, `freeTerrain`, `assistants`/`lostAssistants`/`reviveReady`,
 * `handBonus`/`handTagged`, `rivalLimit`, `actionsLeft`.
 *
 * **Ступени ресурса (m03187).** У Снежной королевы осколки включаются ступенями 2/3/4/5/6: лист читал только
 * верхний порог умения и не видел, что до следующей ступени один осколок. Признаки
 * `resourceStep` (расстояние до ближайшей непройденной ступени) и `resourceShare` (доля верхней) считаются
 * по порогам **карт** пака (`bot/play/resources.js: resourceSteps`).
 *
 * **Карты эффектов в сбросе и руке (m04079).** «Зал суда» Анубиса бьёт в лицо ровно по числу эффектов
 * в сбросе, а рука — запас таких ударов: `discardEffects` и `handEffects`.
 *
 * Признаков стало 133: 49 базовых, 12 индикаторов, 72 взаимодействия с героем. Последние шесть (§75):
 * `tempTerrain`/`foeTempTerrain` — временная стихия (до конца хода), `statusShort`/`statusLong` — статусы
 * по сроку снятия, `keyBodies`/`foeKeyBodies` — живые важные помощники (Амат, вороны, Тото). Ещё два
 * (`tempTerrainKept`/`foeTempTerrainKept`) — срок добавки: гаснет в конце этого хода или переживёт его.
 *
 * **Возврат после гибели — не признак, а вычисляемая часть `heroHp` (§87).** Признаки `livesLeft`,
 * `deathArea` и `junction` из листа убраны: они трижды выучились в минус, потому что «возврат доступен»
 * коррелирует со смертью (§80). Цена жетона собирается: `lifeOptionOf` = запас из правил пака × (1 +
 * вероятность летального удара у соперника), и складывается с живым hp в `heroHp`.
 *
 * **Угрозы соперника — цены, а не признаки (§88–§89).** `swarmGap`, `statusDamage`, `chipLoss`,
 * `handOverflowRisk` и `handRisk` сняты: их веса переворачивались между прогонами (§84 → §86 → §87), а
 * `chipLoss` был тождественно нулевым. Рой, статусы (будущие и **уже наложенные**), лечение и давление на
 * руку считаются в действиях (`bot/play/prices.js`), и знак у них зафиксирован ценой, а не обучением.
 *
 * **Матрица матчапов (§20).** Для каждой пары «мой герой против этого соперника» из этой же модели
 * считается проекция (`bot/play/matchups.js`): внутри пары индикаторы постоянны, поэтому оценка сводится к
 * коэффициентам базовых признаков плюс константа. Артефакт — `bot/play/matchups.json` и его зеркало для
 * бандла, `pairScore` играет теми же числами (проверяет `tests/unit/bot/matchups.test.js`).
 */
const clamp = value => Math.max(-1, Math.min(1, value));

/**
 * **Температура листа**: сырая сумма модели перед сжатием делится на неё, `tanh(raw / scale)`.
 *
 * Зачем это нужно (§72). Обучение возвращает **логиты**, и `tanh(2·logit)` (прежняя формула) сжимал их
 * слишком рано: на трассах поиска средняя |сумма| вышла 5,97, у 77% позиций она больше 3, а при |x| = 3
 * производная `tanh` уже 1%, при 5 — 0,02%. То есть в трёх четвертях позиций **два разных листа получали
 * одно и то же число**, и поиск не мог их ранжировать: `+2 hp` героя меняли оценку на 0,005. Порядок от
 * деления не меняется — меняется только разрешение, поэтому это безопасная правка сама по себе.
 *
 * Число берётся из артефакта (`scale` в `bot/play/value-weights.js`): `bot/learn/train.js` кладёт туда
 * 90-й процентиль |суммы|, делённый на 1,5, — то есть 90% позиций попадают в `tanh(±1,5)`. Переобучение
 * перекалибрует температуру само. `LEAF_SCALE` ниже — значение для артефактов, записанных до §72: оно
 * подобрано по их средней |сумме| 5,97, чтобы средняя позиция давала лист около `tanh(1)`, а не упиралась
 * в единицу.
 */
export const LEAF_SCALE = 6;

/** Температура артефакта: своя из обучения, иначе общая (`LEAF_SCALE`). */
export const scaleOf = weights => {
  const scale = Number(weights?.scale);
  return Number.isFinite(scale) && scale > 0 ? scale : LEAF_SCALE;
};

const sum = (list, pick) => list.reduce((total, entry) => total + pick(entry), 0);

const hpSum = player =>
  sum(player?.fighters ?? [], fighter => Math.max(0, Number(fighter.currentHp) || 0));

/**
 * Здоровье героя **на поле** — без запаса возврата: жетон жизни это не «ещё hp», а **опция** вернуться
 * после гибели, и её цену считает `lifeOptionOf` (форма зависит от того, добивает ли его рука).
 */
const heroHpOf = player =>
  sum(
    (player?.fighters ?? []).filter(fighter => fighter.type === 'hero'),
    fighter => Math.max(0, Number(fighter.currentHp) || 0),
  );

const alive = player =>
  (player?.fighters ?? []).filter(fighter => (Number(fighter.currentHp) || 0) > 0).length;

/** Помощники отдельно от героя: у Ифрита духи — двигатель, у Анубиса Амат — расход. */
const assistantsHp = player =>
  sum(
    (player?.fighters ?? []).filter(fighter => fighter.type === 'assistant'),
    fighter => Math.max(0, Number(fighter.currentHp) || 0),
  );

/**
 * Мой герой ещё не двигался в этом ходу (`movedThisTurn` снимает начало хода). Флаг читают карты
 * («Погребальный звон» — 6, «Слепая ярость» — 5), поэтому оценка обязана его видеть. Считается только своя
 * сторона: в чужой ход флаг у обоих снят, и разница ничего не значила бы.
 */
export const stillHero = player => {
  const heroes = (player?.fighters ?? []).filter(fighter => fighter.type === 'hero');
  return heroes.length > 0 && heroes.every(fighter => !fighter.movedThisTurn) ? 1 : 0;
};

/** Замороженные бойцы: статус запрещает шаг, телепорт и обмен (`SET_STATUS`, реестр статусов). */
const frozenCount = player =>
  (player?.fighters ?? []).filter(fighter => hasStatus(fighter, 'frozen')).length;

/** Ослеплённые бойцы: статус режет дальность атаки и значение выложенных карт (`SET_STATUS`). */
const blindedCount = player =>
  (player?.fighters ?? []).filter(fighter => hasStatus(fighter, 'blinded')).length;

const cards = (player, zone) => (player?.[zone]?.cards ?? []).length;

/**
 * Стихии, которые читает пак героя: `terrainAffinity` (родная земля) плюс любой `terrain` в правилах
 * его карт и умения (лава Ифрита, песок Анубиса). Считается из контента, а не списком — новая карта
 * «от стихии» попадает в признак без правки бота.
 */
const terrainsOfHero = (() => {
  const cache = new Map();
  const collect = (value, out) => {
    if (Array.isArray(value)) {
      for (const entry of value) collect(entry, out);
      return out;
    }
    if (value == null || typeof value !== 'object') return out;
    if (value.terrain != null) {
      for (const terrain of Array.isArray(value.terrain) ? value.terrain : [value.terrain]) {
        out.add(String(terrain));
      }
    }
    for (const entry of Object.values(value)) collect(entry, out);
    return out;
  };
  return heroId => {
    const key = String(heroId ?? '');
    if (!cache.has(key)) {
      const pack = heroes[key] ?? null;
      const terrains = collect([pack?.cards, pack?.skill], new Set(pack?.terrainAffinity ?? []));
      cache.set(key, terrains);
    }
    return cache.get(key);
  };
})();

/** Родные стихии героя: родная земля пака плюс всё, что читают его карты. */
const affinityOf = player => terrainsOfHero(player?.heroId);

/** Стихии клетки: `node.terrain` — строка или список (`.docs/terrain.md`). */
const cellTerrainList = (state, cellId) => {
  const node = (state.map?.nodes ?? []).find(entry => String(entry.id) === String(cellId));
  if (node == null) return [];
  return Array.isArray(node.terrain) ? node.terrain : [node.terrain];
};

/** Бойцы игрока на его родной стихии: там срабатывают карты «от стихии» (лава Ифрита, песок Анубиса). */
const onOwnTerrain = (state, player) => {
  const affinity = affinityOf(player);
  return (player?.fighters ?? []).filter(fighter => {
    if ((Number(fighter.currentHp) || 0) <= 0 || fighter.currentPosition == null) return false;
    return cellTerrainList(state, fighter.currentPosition).some(terrain => affinity.has(terrain));
  }).length;
};

/** Чужие бойцы на МОЕЙ стихии: чужая фигура в моей зоне — потеря контроля над полем. */
const onMyTerrain = (state, me, others) => {
  const affinity = affinityOf(me);
  return sum(
    others,
    player =>
      (player?.fighters ?? []).filter(fighter => {
        if ((Number(fighter.currentHp) || 0) <= 0 || fighter.currentPosition == null) return false;
        return cellTerrainList(state, fighter.currentPosition).some(terrain =>
          affinity.has(terrain),
        );
      }).length,
  );
};

/** Живые бойцы игрока, о которых что-то известно полю: снятые с доски сюда не попадают. */
const liveFighters = player =>
  (player?.fighters ?? []).filter(
    fighter => (Number(fighter.currentHp) || 0) > 0 && fighter.currentPosition != null,
  );

const heroFighter = player => liveFighters(player).find(fighter => fighter.type === 'hero') ?? null;

const foeFighters = others => others.flatMap(player => liveFighters(player));

const occupiedCellIds = state =>
  new Set(
    (state.players ?? []).flatMap(player =>
      liveFighters(player).map(fighter => String(fighter.currentPosition)),
    ),
  );

/** Ближайший чужой боец к моему герою: шаги по линиям поля, дальше шести не различаем. */
const nearestFoeDistance = (state, me, others) => {
  const hero = heroFighter(me);
  if (hero == null) return 6;
  const distances = cellDistances(state, hero.currentPosition);
  return foeFighters(others).reduce(
    (best, foe) => Math.min(best, distances.get(String(foe.currentPosition)) ?? 6),
    6,
  );
};

/** Чужие бойцы **в пределах моей дальности атаки**: «достаю» против «не достаю». */
const foesInReach = (state, me, others) => {
  const hero = heroFighter(me);
  if (hero == null) return 0;
  const range = effectiveAttackRange(hero);
  const distances = cellDistances(state, hero.currentPosition);
  return foeFighters(others).filter(
    foe => (distances.get(String(foe.currentPosition)) ?? 6) <= range,
  ).length;
};

/** Чужие бойцы вплотную к моему герою: ближняя угроза. */
const foesAdjacent = (state, me, others) => {
  const hero = heroFighter(me);
  if (hero == null) return 0;
  const distances = cellDistances(state, hero.currentPosition);
  return foeFighters(others).filter(foe => (distances.get(String(foe.currentPosition)) ?? 6) === 1)
    .length;
};

/** Свободные клетки рядом с моим героем: теснота запирает шаг и окна перемещения. */
const roomAround = (state, me) => {
  const hero = heroFighter(me);
  if (hero == null) return 0;
  const node = (state.map?.nodes ?? []).find(
    entry => String(entry.id) === String(hero.currentPosition),
  );
  const occupied = occupiedCellIds(state);
  return (node?.neighbors ?? []).filter(cellId => !occupied.has(String(cellId))).length;
};

/**
 * Свободные клетки рядом с **чужим** героем — зеркальный признак `room` (`.docs/bot-strategies.md` п. 8).
 * Сквозь чужих бойцов пройти нельзя, поэтому каждое тело рядом с героем — это минус выход: у чужого героя
 * теснота работает **на меня**. Берётся самый зажатый из чужих героев (минимум свободных клеток).
 */
const foeRoomAround = (state, others) => {
  const occupied = occupiedCellIds(state);
  const heroes = foeFighters(others).filter(fighter => fighter.type === 'hero');
  if (heroes.length === 0) return 0;

  return Math.min(
    ...heroes.map(hero => {
      const node = (state.map?.nodes ?? []).find(
        entry => String(entry.id) === String(hero.currentPosition),
      );
      return (node?.neighbors ?? []).filter(cellId => !occupied.has(String(cellId))).length;
    }),
  );
};

/** Свободные клетки родной стихии: есть ли куда встать картой «от стихии» и телепортом. */
const freeAffinityCells = (state, me) => {
  const affinity = affinityOf(me);
  if (affinity.size === 0) return 0;
  const occupied = occupiedCellIds(state);
  let count = 0;
  for (const node of state.map?.nodes ?? []) {
    if (occupied.has(String(node.id))) continue;
    const terrains = Array.isArray(node.terrain) ? node.terrain : [node.terrain];
    if (terrains.some(terrain => affinity.has(String(terrain)))) count += 1;
  }
  return count;
};

/**
 * Бойцы на **временной** стихии своей земли (`.docs/bot-strategies.md`, п. «срок статуса и временной
 * стихии»). Временную стихию ставит карта (`SET_CELL_TERRAIN`) и снимает конец хода ставившего
 * (`shared/actions/terrain.js`), поэтому стоять на ней — выгода на один ход, а не позиция. Лист видел
 * стихию только как «своя земля» (`terrainStand`) и не различал, постоянная она или до конца хода.
 *
 * Срок считается по владельцу добавки (`extraTerrainBy`): её снимает конец хода того, кто поставил.
 * Значит добавка, поставленная **в этот же ход**, гаснет на ближайшем конце хода (`now`), а поставленная
 * не сейчас — переживёт его и достанется моему следующему ходу (`kept`). Это разные вещи: лава под
 * ударом нужна в свой ход (Ифрит), а лёд, который дожил до моего хода, — уже позиция (Снежная).
 */
const onTemporaryTerrain = (state, player) => {
  const out = { now: 0, kept: 0 };
  const affinity = affinityOf(player);
  if (affinity.size === 0) return out;
  const nodes = state.map?.nodes ?? [];
  const turnId = state.turn?.playerId == null ? null : String(state.turn.playerId);

  for (const fighter of player?.fighters ?? []) {
    if ((Number(fighter.currentHp) || 0) <= 0 || fighter.currentPosition == null) continue;
    const node = nodes.find(entry => String(entry.id) === String(fighter.currentPosition));
    if (!nodeExtraTerrains(node).some(terrain => affinity.has(String(terrain)))) continue;
    const owner = node?.extraTerrainBy;
    // добавку без владельца снимает любой конец хода — для листа она тоже «до конца этого хода»
    if (owner == null || (turnId != null && String(owner) === turnId)) out.now += 1;
    else out.kept += 1;
  }

  return out;
};

/**
 * Статусы по **сроку** (`shared/constants/statuses.js: STATUS_UNTIL`): `turnEnd` снимается на ближайшем
 * конце хода (статус «на один ход»), `ownerTurnEnd` живёт до конца хода владельца бойца, а
 * `ownerNextTurnEnd` — до конца его следующего хода. Один и тот же статус стоит по-разному, поэтому
 * «заморожен» разделён на две доли, а не считается одной кучей.
 */
const statusesByClock = player => {
  let short = 0;
  let long = 0;
  for (const fighter of player?.fighters ?? []) {
    if ((Number(fighter.currentHp) || 0) <= 0) continue;
    for (const status of fighterStatuses(fighter)) {
      if (status.until === 'ownerTurnEnd' || status.until === 'ownerNextTurnEnd') long += 1;
      else short += 1;
    }
  }
  return { short, long };
};

/**
 * **Живые важные помощники** (`.docs/bot-strategies.md`, слепая зона 8): на них держится механика пака
 * (Амат у Анубиса, вороны Снежной королевы, Тото у Дороти), а лист различал помощников только по hp.
 * Важность — `pool.js: assistantImportance` по правилам пака плюс порог `BODY_KEY` из политики: тот же,
 * что у защиты картой и у добивания, чтобы бот и лист считали «важным» одно и то же.
 */
const keyBodies = player => {
  const heroId = player?.heroId;
  return (player?.fighters ?? []).filter(
    fighter =>
      String(fighter.type) === 'assistant' &&
      (Number(fighter.currentHp) || 0) > 0 &&
      assistantImportance(heroId, fighter.group) >= BODY_KEY,
  ).length;
};

/**
 * **Возврат берётся из правил пака, а не из регрессии**: `REVIVE_FIGHTER { hp }` в умении или предмете
 * героя — единственный источник числа (Ева: 9 hp). Цена опции считается в `lifeOptionOf`: запас ×
 * (1 + вероятность летального удара), поэтому выученного веса у жетона нет (§80: признак «жетон есть»
 * выучивался в −0,144, потому что видел не броню, а уже случившуюся смерть).
 */
const reviveHpCache = new Map();
const reviveHpOf = heroId => {
  const key = String(heroId ?? '');
  if (reviveHpCache.has(key)) return reviveHpCache.get(key);
  const pack = heroes[key] ?? {};
  const rules = [
    ...(pack.skill?.rules ?? []),
    ...(pack.items ?? []).flatMap(item => item.rules ?? []),
  ];
  let hp = 0;
  for (const rule of rules) {
    for (const action of rule?.then ?? []) {
      if (action?.action === 'REVIVE_FIGHTER' && Number(action.hp) > 0) {
        hp = Number(action.hp);
        break;
      }
    }
    if (hp > 0) break;
  }
  reviveHpCache.set(key, hp);
  return hp;
};

/** Сколько здоровья вернёт активный жетон жизни героя: `count` жетонов × hp возврата из правил пака. */
export const lifeReserveOf = player =>
  (player == null ? 0 : lifeTokens(player) * reviveHpOf(player.heroId));

/** Активные жетоны жизни героя: у Евы один, стартует активным, после возврата гаснет навсегда. */
const lifeTokens = player =>
  (player?.items ?? []).filter(
    item => String(item.group ?? item.id) === 'life' && String(item.state) === 'active',
  ).length;

/**
 * **Жетон возврата — опция, а не «ещё hp»** (Ева, «Девять жизней»). Пока жетон жив, смертельный удар
 * возвращает героя с `reviveHpOf` hp из правил пака, и цена этой опции **собирается**, а не выучивается:
 *
 * ```
 * lifeOption = запас × (1 + lethalRisk),   запас = жетоны × reviveHp
 * ```
 *
 * - **единица — hp модели**: опция складывается с живым здоровьем в признаке `heroHp` (там же деление
 *   на 8), поэтому жетон стоит цену тех hp, которые вернёт, а не свободную константу — правило проекта
 *   «цену, которую задаёт пак, обучению не отдаём» (`reviveHp` читается из `REVIVE_FIGHTER { hp }`);
 * - **`lethalRisk`** — вероятность, что в его руке есть карта, которой хватает на мой остаток hp
 *   (`counting.js: lethalRiskOf`): у смерти жетон дороже сам собой, без формулы от моего здоровья.
 *   Дальность и остаток действий не входят — это цена **стоячей** опции, она не сгорает в конце хода.
 *
 * Гейт `BOT_GENE_LIFEOPT` переключает **форму**: по умолчанию цена плоская (запас по цене hp, мир A),
 * `BOT_GENE_LIFEOPT=1` добавляет множитель вероятности. Так решено после §87: замер четырёх рук не
 * показал разницы за шумом (±17,9 п.п.), поэтому боевой остаётся более простая форма.
 */
export const lifeOptionOf = (state, player) => {
  const reserve = lifeReserveOf(player);
  if (reserve <= 0) return 0;
  const risk =
    Number(gene('lifeopt', 0)) > 0 ? 1 + lethalRiskOf(state, player?.id ?? '') : 1;

  return reserve * risk;
};

/** Здоровье героя вместе с опцией возврата — то, чем `heroHp` входит в признаки (÷8 в `featuresOf`). */
const liveHeroHp = (state, player) => heroHpOf(player) + lifeOptionOf(state, player);

/**
 * **Герой ещё может вернуться после гибели**: правила его пака умеют `REVIVE_FIGHTER` (Ева, «Девять
 * жизней»), и жетон возврата не потрачен. Это выключатель для политики (клетка-стык дороже,
 * `bot/play/decide.js: junctionCellBonus`), а не запас: цену опции считает `lifeOptionOf`.
 */
export const canReturn = player => reviveHpOf(player?.heroId) > 0 && lifeTokens(player) > 0;

/**
 * **Область возврата** (Ева, «Девять жизней»): вернуться после гибели можно только в клетку **той же
 * области**, где герой погиб (`CELLS { areaOfCell: '$death' }`). Значит место смерти — это выбор клетки
 * для возврата, и умирать стоит там, где область большая и где есть свободные клетки вне чужой дальности.
 *
 * В признаки листа **не входит**: как признак он дважды выучился в минус (позиции с возвратом — это
 * позиции у смерти, §86). Функция оставлена для политики: премия клетки-стыка (`junctionCellBonus`) со
 * временем будет считаться **приростом** этого числа, как `guardValue` считает прирост пути.
 */
export const deathAreaOf = (state, player) => {
  if (!canReturn(player)) return 0;
  const hero = (player?.fighters ?? []).find(fighter => String(fighter.type) === 'hero');
  if (hero?.currentPosition == null) return 0;
  const area = new Set(cellTerrainList(state, hero.currentPosition));
  if (area.size === 0) return 0;

  // Клетки области собираются одним проходом по карте, а угроза проверяется картой расстояний (кэш по
  // клетке): на вызов — ни одного BFS, а все дальности чужих бойцов уже посчитаны для других признаков
  const areaCells = [];
  const occupied = occupiedCellIds(state);
  for (const node of state.map?.nodes ?? []) {
    const cellId = String(node.id);
    if (occupied.has(cellId)) continue;
    const terrains = Array.isArray(node.terrain) ? node.terrain : [node.terrain];
    if (terrains.some(terrain => area.has(String(terrain)))) areaCells.push(cellId);
  }
  if (areaCells.length === 0) return 0;

  const foes = [];
  for (const owner of state.players ?? []) {
    if (String(owner.id) === String(player?.id)) continue;
    for (const foe of liveFighters(owner)) {
      foes.push({ cell: foe.currentPosition, range: effectiveAttackRange(foe) });
    }
  }

  let safe = 0;
  for (const cellId of areaCells) {
    const threatened = foes.some(
      foe => (cellDistances(state, foe.cell).get(cellId) ?? 99) <= foe.range,
    );
    if (!threatened) safe += 1;
  }

  return Math.min(1, safe / 6);
};

/**
 * **Ослепление как средство** (`SET_STATUS { status: 'blinded' }` — режет дальность атаки до 1):
 * считается потерянное преимущество дальности у бойцов игрока. Дальник с дальностью 3, которому
 * оставили 1, — это уже другая фигура, и оценивать его надо по тому, что он потерял.
 */
const blindedEdge = player => {
  let edge = 0;
  for (const fighter of player?.fighters ?? []) {
    if ((Number(fighter.currentHp) || 0) <= 0) continue;
    if (!hasStatus(fighter, 'blinded')) continue;
    edge += Math.min(2, Math.max(0, (Number(fighter.attackRange) || 1) - 1));
  }
  return edge;
};

/** Открытый бой: моё значение против чужого (`state.combat` живёт до закрытия боя). */
const combatFeatures = (state, viewerId) => {
  const combat = state.combat ?? null;
  if (combat == null) return { open: 0, lead: 0 };
  const key = String(viewerId);
  const mineAttacks = String(combat.attackerPlayerId) === key;
  const mineDefends = String(combat.defenderPlayerId) === key;
  // бой двух других игроков на четвёртом столе — не моя битва, в признаки не идёт
  if (!mineAttacks && !mineDefends) return { open: 0, lead: 0 };
  const mine = Number(mineAttacks ? combat.attackValue : combat.defenseValue) || 0;
  const theirs = Number(mineAttacks ? combat.defenseValue : combat.attackValue) || 0;
  return { open: 1, lead: (mine - theirs) / 10 };
};

/** Сумма усилений карт в руке: топливо удара и защиты, которого не видно по числу карт. */
const handBonus = player => sum(player?.hand?.cards ?? [], card => Number(card.bonus) || 0);

/** Карты с метками в руке: у Анубиса это весы, у Снежной королевы — осколки. */
const handTagged = player =>
  (player?.hand?.cards ?? []).filter(card => (card.tags ?? []).length > 0).length;

const assistantsAlive = player =>
  liveFighters(player).filter(fighter => fighter.type === 'assistant').length;

const lostCount = player => (player?.lost ?? []).length;

/** Карты эффектов в зоне: «Зал суда» бьёт по числу эффектов в сбросе, а рука — запас таких ударов. */
const effectCards = (player, zoneName) =>
  (player?.[zoneName]?.cards ?? []).filter(card => card?.type === 'effect').length;

/** Ресурс героя на игрока: готовность к порогу, включённый порог, ступени и топливо в руке (`bot/play/resources.js`). */
const resourcesOf = player => {
  const resource = resourceOf(player);
  const steps = resourceSteps(resource);
  // «Хрупкая» механика (пелена Анубиса) — не запас, а выключатель: собирать там нечего, поэтому в
  // признаках ресурса он ноль в обоих состояниях, а потеря считается отдельным членом (`mechanicLoss`).
  // Иначе модель учит «ресурс упал — стало лучше» и потеря пелены читалась как плюс (§72).
  const switchOnly =
    fragileMechanic(player?.heroId) && resourceSpec(player?.heroId)?.kind === 'item';
  return {
    progress: switchOnly ? 0 : resourceProgress(resource),
    on: switchOnly ? 0 : resourceReady(resource),
    gap: steps.gap,
    share: steps.share,
    fuel: resource.fuel,
  };
};

/**
 * **Механика пака, выключенная навсегда** (`bot/play/axes.js: fragileMechanic`): у Анубиса пелена либо цела,
 * либо погасла до конца партии, и это не «ресурс убыл», а потерянный двигатель пака (весы на пяти картах).
 *
 * Член считается **вне выученных весов**: знак на этой оси задаёт пак, а не регрессия, у которой он уже
 * переворачивался от прогона к прогону (§72). Отрицательный — моя механика потеряна, положительный — чужая.
 */
export const mechanicLoss = (state, viewerId) => {
  const players = state?.players ?? [];
  const key = String(viewerId);
  const lostOf = player => {
    const weight = mechanicLossWeight(player?.heroId);
    if (weight <= 0 || resourceSpec(player?.heroId)?.kind !== 'item') return 0;
    return resourceReady(resourceOf(player)) ? 0 : weight;
  };
  const mine = players.find(player => String(player.id) === key) ?? null;
  const others = players.filter(player => String(player.id) !== key);

  return -lostOf(mine) + sum(others, lostOf);
};

/** Сколько стоит карта сверх лимита: она уйдёт в сброс в конце хода, то есть потеряется. */
const HAND_OVER_PENALTY = 0.15;

/**
 * Перебор руки — отдельный член оценки, а не признак: лимит урезают карты соперника (Снежная королева —
 * до 5), а выученный вес признака `handLimit` равен нулю, потому что обучение такого не видело. Свои
 * лишние карты — минус, чужие — плюс: их перебор нам выгоден. Без этого лист `net` не различал
 * «сыграть карту» и «сбросить её».
 */
export const handOverflowLoss = (state, viewerId) => {
  const players = state?.players ?? [];
  const key = String(viewerId);
  const overOf = player =>
    Math.max(
      0,
      (player?.hand?.cards ?? []).length - (Number(player?.handLimit) || rules.maxHandSize),
    );
  const mine = players.find(player => String(player.id) === key) ?? null;
  const others = players.filter(player => String(player.id) !== key);
  return (sum(others, overOf) - overOf(mine)) * HAND_OVER_PENALTY;
};

/**
 * Признаки позиции **глазами `viewerId`**: всё в разнице «наше минус их», поэтому знак модели читается
 * как «насколько мне лучше». Порядок признаков фиксирован: он же порядок весов в `bot/play/value-weights.js`.
 */
export const baseFeatureNames = [
  'heroHp', // здоровье главного героя — оно решает партию
  'teamHp', // здоровье команды целиком
  'fighters', // живые бойцы: у кого больше тел, тот держит темп
  'hand', // карты в руке: топливо на удар и защиту
  'deck', // запас колоды: истощение стоит 2 здоровья за карту
  'thinDeck', // штраф за тонкую колоду (нелинейность: 5 карт хуже, чем 10)
  'resource', // готовность ресурса героя к его порогу (0..1): собрано ли то, чем он играет
  'resourceOn', // порог достигнут: механика героя включена (катушки, осколки, пелена)
  'resourceStep', // шаг до СЛЕДУЮЩЕЙ ступени карт (0 — ступень близко, 1 — далеко): у Снежной их 2/3/4/5/6
  'resourceShare', // доля верхней ступени (0..1): ресурс сверх порога умения тоже виден
  'fuel', // карты-топливо в руке: чем ресурс можно двинуть прямо сейчас
  'stillness', // мой герой не двигался в этом ходу — покой это условие его карт (Анубис, Дороти)
  'rivalHand', // рука соперника: его топливо на удар и защиту (не разница, а его запас)
  'sidekickHp', // здоровье помощников отдельно от героя: у Ифрита духи — двигатель, у Анубиса расход
  'frozen', // замороженные бойцы: статус отнимает шаг и телепорт
  'blinded', // ослеплённые бойцы: статус режет дальность и значение карт (Ева)
  'handLimit', // перебор руки: карты сверх лимита уйдут в сброс
  'round', // ход партии: время работает против того, кто ведёт
  'terrainStand', // бойцы на родной стихии героя: там срабатывают карты «от стихии» (песок, лава)
  'terrainFoe', // чужие бойцы на МОЕЙ стихии со знаком минус: чужая фигура в моей зоне — потеря контроля
  'distance', // близость моего героя к ближайшему чужому бойцу (1 — вплотную, 0 — далеко)
  'discard', // сброс — второй запас карт: у Снежной королевы он и есть ресурс
  'discardEffects', // карты эффектов в сбросе: «Зал суда» Анубиса бьёт ровно по их числу
  'handEffects', // карты эффектов в руке: запас таких ударов ещё не сожжён
  'combatOpen', // идёт моя битва прямо сейчас (свойство карты ещё разыгрывается)
  'combatLead', // перевес значений в открытом бою: «Саван» и весы выигрывают или проигрывают
  'reach', // чужие бойцы в пределах МОЕЙ дальности атаки: достаю или не достаю
  'adjacentFoes', // чужие бойцы вплотную к моему герою: ближняя угроза
  'room', // свободные клетки рядом с героем: теснота запирает шаг и окна перемещения
  'foeRoom', // то же про ЧУЖОГО героя: тела вокруг запирают его выходы (`.docs/bot-strategies.md` п. 8)
  'freeTerrain', // свободные клетки родной стихии: есть куда встать картой «от стихии»
  'assistants', // живые помощники: у Ифрита духи — двигатель, у Анубиса Амат — расход
  'lostAssistants', // убитые бойцы в запасе: материал для воскрешения и счёт потерь
  'reviveReady', // у кого есть кого вернуть: воскрешение как ресурс, а не как факт окна
  'handBonus', // сумма усилений карт в руке: топливо удара и защиты, которого не видно по числу
  'handTagged', // карты с метками в руке: весы Анубиса, осколки Снежной королевы
  'rivalLimit', // лимит руки соперника: перебор считается по его лимиту, а не по семёрке
  'actionsLeft', // остаток действий в моём ходу: ход уже потрачен или ещё нет
  'tempTerrain', // мои бойцы на ВРЕМЕННОЙ стихии, которая гаснет в конце ЭТОГО хода
  'foeTempTerrain', // то же с их стороны (лавой Ифрита): выгода им на один ход, а не позиция
  'statusShort', // статусы со сроком `turnEnd`: живут до ближайшего конца хода
  'statusLong', // статусы со сроком `ownerTurnEnd`/`ownerNextTurnEnd`: живут до конца хода владельца бойца (или его следующего)
  'keyBodies', // мои живые важные помощники (Амат, вороны, Тото): на них держится механика пака
  'foeKeyBodies', // их важные помощники: снять такого — сломать механику их пака
  'blindEdge', // ослеплённые чужие бойцы с потерянной дальностью: снятое преимущество дальника
  // зачем руке быть широкой: максимум порогов `HAND { min }` по своим картам и запас над ним.
  // Без них лист учил «широкая рука плоха», и условия вроде «Грызёт за пятки» (+2 при руке ≥ 4)
  // спорили с оценкой: у героя свой вес руки появлялся заплаткой (`hand@герой`), а признак — общий
  'handNeed',
  'handSlack',
  // давление соперника на руку — **не признак**, а цена (`prices.js: handPressureOf`): вес `handRisk`
  // гулял по знаку между прогонами (−0,54 → +0,03 → −0,41 → −0,558), поэтому мера — карта, а не вес
  // угрозы соперника (рой, статусы) — **не признаки**, а вычисляемые цены (`outsideWorth`): вес этих
  // осей трижды переворачивался между прогонами (§84/§86/§87), поэтому мера — действие, а знак — цена
  // срок временной стихии (п. 4 списка «стратегии без гена»): `tempTerrain` — добавка, которая погаснет в
  // конце этого хода, а эти два — та, что переживёт его и достанется следующему ходу владельца
  'tempTerrainKept',
  'foeTempTerrainKept',
];

/** Признаки, которые у разных архетипов значат разное: для каждого героя модель учит их вес отдельно. */
export const conditionedFeatures = [
  'fighters',
  'hand',
  'deck',
  'resource',
  'resourceStep',
  'stillness',
  'sidekickHp',
  'terrainStand',
  'distance',
  'reach',
  'handBonus',
  'assistants',
];

/**
 * Полный список признаков: базовые, потом блок героя. Индикаторы героя — «эмбеддинг» в линейной модели:
 * при одном активном герое на партию это ровно его собственные веса, а взаимодействия со своим героем
 * дают **вес признака на пару** — то, что читает матрица матчапов (`bot/play/matchups.js`).
 *
 * Взаимодействия с героем **соперника** (`<признак>@rival:<id>`) пробовали (§20) и убрали: на тех же
 * diff-признаках они коллинеарны блоку своего героя — точность 75,3% → 72,7%, сила 51% → 48%.
 */
export const featureNames = [
  ...baseFeatureNames,
  ...heroIds.map(heroId => `hero:${heroId}`),
  ...heroIds.map(heroId => `rival:${heroId}`),
  ...heroIds.flatMap(heroId => conditionedFeatures.map(name => `${name}@${heroId}`)),
];

/**
 * Зачем руке быть широкой: максимум порогов `HAND { min }` по **своим** картам (`of` нет или свой).
 * «Грызёт за пятки» требует руку ≥ 4, «Ведро воды» смотрит на чужую — она сюда не входит.
 * Порог карты — свойство контента, поэтому кэшируется по id: лист считается тысячи раз за партию.
 */
const handNeedCache = new Map();
const handNeedOfCard = cardId => {
  const key = String(cardId ?? '');
  if (handNeedCache.has(key)) return handNeedCache.get(key);
  let need = 0;
  for (const rule of cardById(key)?.rules ?? []) {
    for (const fact of [...(rule.when ?? []), ...(rule.any ?? []).flat()]) {
      if (String(fact?.fact) !== 'HAND') continue;
      const params = fact?.params ?? {};
      if (params.of != null || params.min == null) continue;
      need = Math.max(need, Number(params.min) || 0);
    }
  }
  handNeedCache.set(key, need);
  return need;
};

const handNeedOf = player => {
  if (player == null) return 0;
  let need = 0;
  for (const card of player.hand?.cards ?? []) {
    need = Math.max(need, handNeedOfCard(card?.id));
  }
  return need;
};

/** Запас руки над её надобностью: > 0 — хватает, < 0 — нет. Ноль, если картам ширина не нужна. */
const handSlackOf = player => {
  const need = handNeedOf(player);
  if (need <= 0) return 0;
  return Math.max(-1, Math.min(1, (cards(player, 'hand') - need) / 4));
};

const baseIndexOf = Object.fromEntries(baseFeatureNames.map((name, index) => [name, index]));

export const featuresOf = (state, viewerId) => {
  const key = String(viewerId);
  const players = state.players ?? [];
  const mine = players.find(player => String(player.id) === key) ?? null;
  const others = players.filter(player => String(player.id) !== key);
  const diff = pick => (mine == null ? 0 : pick(mine)) - sum(others, pick);
  // ресурс считается один раз на игрока: за лист оценка зовётся тысячи раз, а сброс приходится обходить
  const mineResource = resourcesOf(mine);
  const otherResources = others.map(resourcesOf);
  const diffResource = pick => pick(mineResource) - sum(otherResources, pick);
  const limit = 7;
  const combat = combatFeatures(state, key);

  const base = [
    // здоровье героя вместе с опцией возврата: жетон — это запас hp × (1 + риск летального удара)
    diff(player => liveHeroHp(state, player)) / 8,
    diff(hpSum) / 24,
    diff(alive) / 2,
    diff(player => cards(player, 'hand')) / limit,
    diff(player => cards(player, 'deck')) / 25,
    // тонкая колода наказывается нелинейно: сперва «просто меньше», потом резко
    (sum(others, player => Math.max(0, 5 - cards(player, 'deck'))) -
      (mine == null ? 0 : Math.max(0, 5 - cards(mine, 'deck')))) /
      5,
    diffResource(entry => entry.progress),
    diffResource(entry => entry.on),
    diffResource(entry => entry.gap),
    diffResource(entry => entry.share),
    diffResource(entry => entry.fuel) / limit,
    stillHero(mine),
    sum(others, player => cards(player, 'hand')) / limit,
    diff(assistantsHp) / 12,
    diff(frozenCount) / 2,
    diff(blindedCount) / 2,
    (mine == null ? 0 : Math.max(0, cards(mine, 'hand') - Number(mine.handLimit ?? limit))) / limit,
    Number(state.turn?.index ?? 0) / 20,
    diff(player => onOwnTerrain(state, player)) / 2,
    -onMyTerrain(state, mine, others) / 2,
    (5 - nearestFoeDistance(state, mine, others)) / 5,
    diff(player => cards(player, 'discard')) / 25,
    diff(player => effectCards(player, 'discard')) / 5,
    diff(player => effectCards(player, 'hand')) / 3,
    combat.open,
    combat.lead,
    foesInReach(state, mine, others) / 3,
    foesAdjacent(state, mine, others) / 4,
    roomAround(state, mine) / 6,
    foeRoomAround(state, others) / 6,
    Math.min(1, freeAffinityCells(state, mine) / 4),
    diff(assistantsAlive) / 3,
    diff(lostCount) / 3,
    (mine != null && lostCount(mine) > 0 ? 1 : 0) -
      sum(others, player => (lostCount(player) > 0 ? 1 : 0)),
    diff(handBonus) / 10,
    diff(handTagged) / 5,
    diff(player => Number(player.handLimit ?? limit)) / limit,
    remainingActions(state) / Math.max(1, Number(state.turn?.actionsTotal ?? 1)),
    // сроки: временная стихия и статусы считаются отдельно от постоянных — они «на ход», а не позиция
    diff(player => onTemporaryTerrain(state, player).now) / 2,
    -sum(others, player => onTemporaryTerrain(state, player).now) / 2,
    diff(player => statusesByClock(player).short) / 2,
    diff(player => statusesByClock(player).long) / 2,
    diff(keyBodies) / 2,
    -sum(others, player => keyBodies(player)) / 2,
    // ослепление: чужие бойцы с потерянной дальностью — моё преимущество, своё — потеря
    sum(others, player => blindedEdge(player)) / 2 - blindedEdge(mine) / 2,
    // рука: сколько ей нужно и хватает ли; давление соперника на руку — цена в `outsideWorth`
    handNeedOf(mine) / 5,
    handSlackOf(mine),
    // угрозы соперника — цены в `outsideWorth` (`swarmPriceOf`, `statusPriceOf`, `prices.js`), а не
    // признаки: у выученных весов этих осей знак переворачивался между прогонами (§84/§86/§87)
    // временная стихия со сроком: та, что переживёт конец этого хода, — уже позиция, а не «на один ход»
    diff(player => onTemporaryTerrain(state, player).kept) / 2,
    -sum(others, player => onTemporaryTerrain(state, player).kept) / 2,
  ];

  const myHero = String(mine?.heroId ?? '');
  const rivals = new Set(others.map(player => String(player.heroId)));

  return [
    ...base,
    ...heroIds.map(heroId => (heroId === myHero ? 1 : 0)),
    ...heroIds.map(heroId => (rivals.has(heroId) ? 1 : 0)),
    // взаимодействия: тот же базовый признак, но только для своего героя — у остальных ноль
    ...heroIds.flatMap(heroId =>
      conditionedFeatures.map(name => (heroId === myHero ? base[baseIndexOf[name]] : 0)),
    ),
  ];
};

/** Ручные веса базовых признаков: работают до обучения, чтобы оценка не была нулевой. */
const baseDefaults = {
  heroHp: 8,
  teamHp: 1,
  fighters: 2,
  hand: 0.6,
  deck: 0.5,
  thinDeck: 1.5,
  resource: 1.2,
  resourceOn: 1.5,
  fuel: 0.4,
  stillness: 0.5,
  rivalHand: -0.5,
  sidekickHp: 1,
  frozen: -0.5,
  blinded: -0.5,
  handLimit: -0.5,
  round: 0,
  terrainStand: 0.6,
  terrainFoe: -0.4,
  distance: 0.2,
  discard: 0.3,
  // рука: пока лист не обучен, «нужна широкая» — плюс, «рука шире нужного» — осторожно; давление на
  // руку — цена (`prices.js`), поэтому веса у него нет
  handNeed: 0.5,
  handSlack: 0.3,
};

/**
 * Веса «по умолчанию»: базовые — грубая ручная настройка, блок героя — нули (у него нет разумного
 * априори: он весь смысл берёт из обучения).
 */
export const defaultWeights = Object.fromEntries(
  featureNames.map(name => [name, baseDefaults[name] ?? 0]),
);

/**
 * Цена одного действия в **сырых** единицах листа. Умолчание взято тем же, что базовый вес
 * `mechanicLoss` (`axes.js`), чтобы ручные цены жили в одной шкале; ни hp-вес, ни признак в него не входят,
 * поэтому от ретрейна цена не переворачивается.
 *
 * Гейт `BOT_GENE_ACTIONRAW` меняет шкалу **всех** цен сразу. Это кривая чувствительности (§89.6): по
 * переворотам решений видно, весит ли цена вообще и где она насыщается, но «правильна» ли 1,2 этим
 * счётом не проверяется — больше переворотов не значит лучше.
 */
const ACTION_RAW = (() => {
  const value = Number(gene('actionraw', 1.2));
  return Number.isFinite(value) && value > 0 ? value : 1.2;
})();

/** Дешёвое тело («рой»): 1–2 hp — снимается любой площадкой, но каждое требует своего действия. */
const SWARM_HP = 2;

/**
 * **Рой как цена** (`swarmPriceOf`): сколько действий мне нужно **сверх одного**, чтобы снять его дешёвые
 * тела. Мера — действие, а не выученный вес:
 *
 * ```
 * need     = Σ ceil(hp_i / мой удар)        // удар — средний по картам атаки моего пака (досье)
 * capacity = 1 + площадь                    // тел за действие: удар и площадная карта
 * цена     = −ACTION_RAW × max(0, need − capacity)
 * ```
 *
 * У героя с площадной картой (`demands.area`, считается по фактам и картам пака) ёмкость выше, поэтому
 * рой дешевле — и это различие из пака, а не из регрессии. Знак фиксирован: это потеря, а не «что он умеет».
 */
export const swarmPriceOf = (state, player) => {
  const playerId = String(player?.id ?? '');
  const others = (state?.players ?? []).filter(entry => String(entry.id) !== playerId);
  const bodies = others.flatMap(owner =>
    (owner?.fighters ?? []).filter(
      fighter =>
        String(fighter.type) === 'assistant' &&
        (Number(fighter.currentHp) || 0) > 0 &&
        (Number(fighter.currentHp) || 0) <= SWARM_HP,
    ),
  );
  if (bodies.length === 0) return 0;

  const caps = capabilitiesOf(String(player?.heroId ?? ''));
  const strike = Math.max(1, Number(caps.attack) || 3);
  const area = Math.max(0, Number(caps.demands?.area) || 0);
  const need = bodies.reduce(
    (total, body) => total + Math.ceil((Number(body.currentHp) || 0) / strike),
    0,
  );
  const extra = Math.max(0, need - (1 + area));

  return extra > 0 ? -ACTION_RAW * extra : 0;
};

/**
 * **Статусы как цена** (`statusPriceOf`): сколько действий он у меня отнимает **в будущем**. Шанс —
 * вероятность, что карта этого статуса есть у него в руке (`counting.js: statusRiskOfKind`, из его
 * остатка); потеря — из реестра статусов и моего пака (`prices.js: statusLossOf`): запрет движения
 * (шаг и переносы), у дальника — шаг сближения, у любой боевой карты в руке — `cardValueDelta`.
 *
 * Формула «дальность выше 1 и шаг выше 2» (§88) считала функцию **героя**, а не правила статуса: у
 * Дороти она давала ноль и на заморозку, и на ослепление, хотя заморозка забирает у неё шаг. Теперь
 * потеря считается по `forbids`/`cardValueDelta` реестра, а не по двум числам паспорта.
 */
export const statusPriceOf = (state, player) => {
  const actions = threatenedStatusOf(state, player);
  return actions > 0 ? -ACTION_RAW * actions : 0;
};

/** **Применённые** статусы: сколько действий у меня уже отнято (`prices.js: appliedStatusOf`). */
export const appliedStatusPriceOf = (state, player) => {
  const actions = appliedStatusOf(player);
  return actions > 0 ? -ACTION_RAW * actions : 0;
};

/** **Лечение соперника**: сколько моих действий отменяет его лечение (`prices.js: healOf`). */
export const healPriceOf = (state, player) => {
  const actions = healOf(state, player);
  return actions > 0 ? -ACTION_RAW * actions : 0;
};

/** **Давление на руку**: сколько моих карт и здоровья он отнимает за ход (`prices.js: handPressureOf`). */
export const handPressurePriceOf = (state, player) => {
  const actions = handPressureOf(state, player);
  return actions > 0 ? -ACTION_RAW * actions : 0;
};

/** **Ответ на удар**: урон, который нечем закрыть защитой из руки (`prices.js: defenseRiskOf`). */
export const defensePriceOf = (state, player) => {
  const actions = defenseRiskOf(state, player);
  return actions > 0 ? -ACTION_RAW * actions : 0;
};

/**
 * **Члены вне выученных весов** — цена, которую задаёт не регрессия, а правила пака или подсчёт (правило
 * проекта: «цену, которую задаёт пак, обучению не отдаём», §72/§80).
 *
 * Одна функция на две оценки — `scoreOf` (полный вектор) и `pairScore` (проекция на пару, `matchups.js`):
 * член, добавленный только в одну из них, молча расходится с другой, и матрица матчапов врёт. Так и жил
 * `handOverflowLoss`: в `scoreOf` он был, в `pairScore` его не было, а тест этого не видел, потому что в
 * проверяемых позициях рука ни разу не перебрала лимит (исправлено в §87).
 *
 * - `mechanicLoss` — хрупкая механика пака погасла (пелена Анубиса), цена из `axes.js`;
 * - `handOverflowLoss` — карты сверх лимита уйдут в сброс; гейт `BOT_GENE_OVERFLOW`;
 * - `swarmPriceOf` — рой, который я не сниму за действие; гейт `BOT_GENE_SWARMPRICE`;
 * - `statusPriceOf` — действия, которые у меня отнимут его статусы; гейт `BOT_GENE_STATUSPRICE`;
 * - `appliedStatusPriceOf` — действия, которые статусы уже отняли; гейт `BOT_GENE_STATUSNOW` (§89);
 * - `healPriceOf` — отменённые им удары; гейт `BOT_GENE_HEALPRICE` (§89);
 * - `handPressurePriceOf` — карты и здоровье, которые я теряю за широкую руку; гейт `BOT_GENE_HANDPRICE`
 *   (§89, заменил признак `handRisk`);
 * - `defensePriceOf` — урон по герою, который не закрыть защитой из руки; гейт `BOT_GENE_DEFENSEPRICE`.
 *   В отличие от остальных, считается **только для смотрящего**: его рука известна, чужая закрыта.
 *
 * Все цены гасятся одним зонтиком `BOT_GENE_PRICES=0` (`priceOn`, §93.5): в замерах «цены выключены» —
 * одно имя, чтобы плечо не оказалось пустым молча.
 *
 * Цены `prices.js` приходят **потерей** (сколько действий, ≥ 0), поэтому входят со знаком минус: так
 * `diff` читается одинаково во всех членах — «у меня больше, чем у него».
 *
 * Жетон возврата здесь **не считается**: он входит в признак `heroHp` через `lifeOptionOf` (это
 * вычисляемая величина той же единицы, что hp, поэтому она живёт в признаке, а не отдельным членом).
 */
/** Цены: их общий список нужен и зонтику `BOT_GENE_PRICES=0`, и тесту «зонтик равен всем ценам». */
export const PRICE_GATES = [
  'swarmprice',
  'statusprice',
  'statusnow',
  'healprice',
  'handprice',
  'defenseprice',
];

/**
 * Включена ли цена: имя гена важнее зонтика только в одну сторону — `BOT_GENE_PRICES=0` гасит **все
 * пять** сразу (§93.5). Зонтик заведён после двух случаев, когда плечо замера оказывалось пустым, а
 * число выглядело правдоподобно: одно имя для «цен нет» исключает такую ошибку по построению.
 * `lookup` — та же функция гена, но её можно подменить в тесте: гены читаются из окружения при загрузке
 * модуля, поэтому другого способа проверить зонтик юнит-тестом нет.
 */
export const priceOn = (name, lookup = gene) =>
  Number(lookup('prices', 1)) > 0 && Number(lookup(name, 1)) > 0;

export const outsideWorth = (state, viewerId, { prices = null, placebo = 0, skip = [] } = {}) => {
  let total = mechanicLoss(state, viewerId);
  if (Number(gene('overflow', 1)) > 0) total += handOverflowLoss(state, viewerId);

  // `prices: false` — проба «цены выключены» без переменной окружения (для дампов: `gap` без цен на той
  // же позиции, §93.1). По умолчанию работает зонтик `BOT_GENE_PRICES` и свои гены
  const on = name => (prices === false ? false : priceOn(name)) && !skip.includes(name);

  const key = String(viewerId);
  const players = state?.players ?? [];
  const mine = players.find(player => String(player.id) === key) ?? null;
  const others = players.filter(player => String(player.id) !== key);
  const diff = pick => (mine == null ? 0 : pick(state, mine)) - sum(others, player => pick(state, player));
  if (on('swarmprice')) total += diff(swarmPriceOf);
  if (on('statusprice')) total += diff(statusPriceOf);
  if (on('statusnow')) total += diff(appliedStatusPriceOf);
  if (on('healprice')) total += diff(healPriceOf);
  if (on('handprice')) total += diff(handPressurePriceOf);
  // своя защита — только для смотрящего: чужая рука закрыта, её защита не оценивается
  if (on('defenseprice')) total += defensePriceOf(state, mine);

  // `placebo` — «пустышка» той же амплитуды, что цена (§95): нейтральное число, не несущее информации.
  // Прибавляется к той же сумме, что и цены, чтобы placebo жил в тех же единицах
  total += Number(placebo) || 0;

  return total;
};

/** Оценка позиции моделью: скалярное произведение признаков на веса, сжатое в те же `[-1, 1]`. */
export const scoreOf = (state, viewerId, weights = defaultWeights, options = {}) => {
  if (state.hook === 'gameEnd') return String(state.winner) === String(viewerId) ? 1 : -1;

  const features = featuresOf(state, viewerId);
  let total = 0;
  for (let index = 0; index < featureNames.length; index += 1) {
    total += (Number(weights?.[featureNames[index]]) || 0) * features[index];
  }
  total += outsideWorth(state, viewerId, options);

  return clamp(Math.tanh(total / scaleOf(weights)));
};
