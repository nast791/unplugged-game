/**
 * Реестр правил статусов: id, тон, что запрещает (`forbids`) и какие числа меняет (`attackRange`,
 * `cardValueDelta`). Вид статуса (название, текст, картинка) — в контенте `server/content/statuses`.
 *
 * Срок — не здесь: он у экземпляра (`fighter.statuses[id] = { until }`), потому что один `frozen`
 * бывает «до конца текущего хода» и «до конца своего».
 *
 * `fighterIds` — id, список, объект факта или `'$foe'` (разбирает `shared/actions/status.js`).
 * Запреты и числа читать только через `blockingStatus` / `effectiveAttackRange`.
 */
export const STATUSES = {
  frozen: {
    id: 'frozen',
    // тон нужен действию CLEAR_STATUSES: оно снимает только отрицательные статусы бойца, а
    // положительные (появятся позже) не трогает
    tone: 'negative',
    forbids: ['move', 'teleport'],
  },
  // «Ослепление» — статус без запретов: он не отнимает действие, а укорачивает руку. Дальник с ним
  // бьёт только соседнюю клетку, то есть играет как ближник, пока статус не снят. Плюс к этому все
  // значения его карт ниже на 1: ни ударить, ни защититься в полную силу он не может.
  blinded: {
    id: 'blinded',
    // тоже помеха: снимается CLEAR_STATUSES
    tone: 'negative',
    forbids: [],
    // потолок дальности атаки; сама дальность считается в `effectiveAttackRange`
    attackRange: 1,
    // поправка к значению выложенной карты бойца (атака, защита, гибрид): ниже 0 не опускается —
    // см. `cardValueWithStatus` в `shared/actions/combat.js`
    cardValueDelta: -1,
  },
};

/** id статусов: порядок реестра — порядок иконок у фишки (первый ближе к сердцу). */
export const STATUS_IDS = Object.keys(STATUSES);

/**
 * Тон статуса: `negative` — помеха бойцу, `positive` — бонус. Тон нужен, чтобы снимать «все
 * отрицательные» (`CLEAR_STATUSES`), не перечисляя их по именам: список закрытый, и новый статус
 * получает тон там же, где заводится.
 */
export const STATUS_TONES = ['negative', 'positive'];

/** id отрицательных статусов — их и только их снимает `CLEAR_STATUSES`. */
export const NEGATIVE_STATUS_IDS = STATUS_IDS.filter(id => STATUSES[id].tone === 'negative');

/** Что делать запрещено: `move` — шаг и принудительное перемещение, `teleport` — перенос без прохода. */
export const STATUS_FORBIDS = ['move', 'teleport'];

/**
 * Когда статус снимается сам (`until` в записи статуса). Список закрытый: движок умеет отпускать статус
 * только по этим условиям, всё остальное снимает правило карты действием `SET_STATUS { value: false }`.
 *
 * - `turnEnd` (по умолчанию) — на ближайшем конце хода, чей бы он ни был: это «до конца текущего хода»;
 * - `ownerTurnEnd` — в конце хода **владельца бойца**: это «до конца его хода». Если статус поставлен в
 *   чужой ход, он переживёт его и снимется только когда до владельца дойдёт очередь.
 * - `sourceTurnEnd` — в конце **следующего** хода того, кто наложил, то есть целый раунд: «Ослепление»
 *   Евы, положенное в её ход, переживает конец её хода и весь ход противника. Запись несёт `by` (кто
 *   наложил) и `atTurn` (номер хода на момент наложения): без них движок снял бы статус в тот же ход.
 * - `ownerNextTurnEnd` — в конце **следующего** хода владельца бойца: «до конца его следующего хода».
 *   Наложенный в ход владельца (например, защита «Оцепенения» на атакующего) переживает конец этого
 *   хода и весь ход противника, поэтому боец входит в свой следующий ход со статусом. Запись несёт
 *   `atTurn` — без него статус снялся бы в тот же ход.
 */
export const STATUS_UNTIL = ['turnEnd', 'ownerTurnEnd', 'ownerNextTurnEnd', 'sourceTurnEnd'];

/** Подпись срока для подсказки на доске: у статуса срока в реестре нет, он живёт на экземпляре. */
export const STATUS_UNTIL_TEXT = {
  turnEnd: 'до конца текущего хода',
  ownerTurnEnd: 'до конца хода этого бойца',
  ownerNextTurnEnd: 'до конца следующего хода этого бойца',
  sourceTurnEnd: 'до конца следующего хода наложившего',
};

/** Срок по умолчанию: ставится, если правило не назвало свой. */
export const STATUS_UNTIL_DEFAULT = 'turnEnd';

/** Статус по id: неизвестный — `null`, а не исключение (реестр читают и интерфейс, и правила). */
export const statusOf = id => STATUSES[String(id)] ?? null;

/**
 * Запись статуса на бойце: `{ until }` (плюс `by`/`atTurn` у `sourceTurnEnd`, `atTurn` у
 * `ownerNextTurnEnd`) из нового вида (`fighter.statuses`) или из старого прямого поля
 * (`fighter.frozen = true` — такие партии ещё могут быть в памяти и в `sessionStorage`).
 */
export const statusEntry = (fighter, id) => {
  const entry = fighter?.statuses?.[String(id)];
  if (entry != null) {
    return {
      until: String(entry.until ?? STATUS_UNTIL_DEFAULT),
      ...(entry.by == null ? {} : { by: String(entry.by) }),
      ...(entry.atTurn == null ? {} : { atTurn: Number(entry.atTurn) }),
    };
  }

  return fighter?.[String(id)] === true ? { until: STATUS_UNTIL_DEFAULT } : null;
};

/** Стоит ли на бойце статус — с учётом обоих видов записи. */
export const hasStatus = (fighter, id) => statusEntry(fighter, id) != null;

/** Действующие статусы бойца, в порядке реестра: запись реестра плюс `until` экземпляра. */
export const fighterStatuses = fighter =>
  STATUS_IDS.map(id => {
    const entry = statusEntry(fighter, id);
    const status = statusOf(id);

    return entry == null || status == null
      ? null
      : { ...status, until: entry.until, untilText: STATUS_UNTIL_TEXT[entry.until] ?? null };
  }).filter(Boolean);

/**
 * Поправка к значению карты от статусов бойца: сумма `cardValueDelta` по его статусам.
 * «Ослепление» отнимает 1 у любой выложенной карты (атака, защита, гибрид). Читается в
 * `shared/actions/combat.js` при объявлении атаки и выставлении защиты — то есть число карты
 * опускается один раз, до эффектов боя.
 */
export const statusCardValueDelta = fighter =>
  fighterStatuses(fighter).reduce((sum, status) => sum + (Number(status.cardValueDelta) || 0), 0);

/**
 * Какой статус бойца запрещает действие `kind`: `null` — не запрещено. Движок спрашивает это вместо
 * проверки конкретного поля, поэтому новый статус с запретом работает без правки механик, которые он
 * закрывает.
 */
export const blockingStatus = (fighter, kind) =>
  STATUS_IDS.find(
    id => hasStatus(fighter, id) && (STATUSES[id].forbids ?? []).includes(String(kind)),
  ) ?? null;

/**
 * Дальность атаки бойца с поправкой на статусы: `attackRange` в записи статуса — **потолок** дальности.
 * «Ослепление» сводит её к 1, поэтому дальник с ним бьёт только соседнюю клетку. Считается здесь, а не
 * на бойце: дальность читают подсветка цели (`shared/helpers/combat.js`), факты `FIGHTERS { reachableTo }`
 * и `COMBAT { range }`, запись итога боя (`shared/actions/combat.js`) и бот — все они обязаны видеть
 * одно и то же число, иначе подсветка предложит удар, который бой не примет.
 */
export const effectiveAttackRange = fighter => {
  let range = Math.max(1, Number(fighter?.attackRange) || 1);

  for (const id of STATUS_IDS) {
    const cap = Number(STATUSES[id].attackRange);
    if (!Number.isFinite(cap)) continue;
    if (!hasStatus(fighter, id)) continue;
    range = Math.min(range, Math.max(1, cap));
  }

  return range;
};

/**
 * Снять с бойца статусы, чей срок вышел на этом конце хода. Возвращает id снятых — по ним видно в логах и
 * тестах, что именно отпустили. Зовётся из `shared/lifecycle/turnEnd.js`, больше ниоткуда: срок статуса —
 * единственное место, где движок снимает статус сам.
 *
 * `turnIndex` — номер хода на этот момент: он нужен срокам `sourceTurnEnd` и `ownerNextTurnEnd`, чтобы не
 * снять статус в том же ходу, которым его наложили (`state.turn.index` растёт на входе в ход).
 * `sourceAliveIds` — id живых игроков: если наложивший выбыл, его следующего хода не будет, и статус
 * снимается сразу, а не висит до конца партии.
 */
export const releaseStatuses = (
  fighter,
  { playerId = null, ownerId = null, turnIndex = null, sourceAliveIds = null } = {},
) => {
  if (fighter == null) return [];
  const sameOwner = playerId != null && ownerId != null && String(playerId) === String(ownerId);
  const released = [];

  for (const id of STATUS_IDS) {
    const entry = statusEntry(fighter, id);
    if (entry == null) continue;
    if (entry.until === 'ownerTurnEnd' && !sameOwner) continue;
    if (entry.until === 'ownerNextTurnEnd') {
      const appliedTurn = Number(entry.atTurn);
      const ownerNextTurn =
        sameOwner &&
        turnIndex != null &&
        (!Number.isFinite(appliedTurn) || Number(turnIndex) > appliedTurn);
      if (!ownerNextTurn) continue;
    }
    if (entry.until === 'sourceTurnEnd') {
      const byApplier = playerId != null && entry.by != null && String(playerId) === entry.by;
      const nextTurn =
        turnIndex != null && Number.isFinite(Number(entry.atTurn))
          ? Number(turnIndex) > Number(entry.atTurn)
          : false;
      // наложивший выбыл: его следующего хода не будет, и статус не должен висеть до конца партии
      const sourceGone =
        sourceAliveIds != null && entry.by != null && !sourceAliveIds.has(String(entry.by));
      // временная диагностика (включается в консоли: `window.__DSH_STATUS_DEBUG = true`): видно, кто
      // именно снял статус и на каком ходу — по этому ловим «ослепление пропало раньше срока»
      if (globalThis.__DSH_STATUS_DEBUG) {
        console.debug('[status]', id, 'release?', {
          by: entry.by,
          atTurn: entry.atTurn,
          playerId,
          turnIndex,
          byApplier,
          nextTurn,
          sourceGone,
        });
      }
      if (!sourceGone && (!byApplier || !nextTurn)) continue;
    }
    released.push(id);

    if (fighter.statuses != null) {
      delete fighter.statuses[id];
      if (Object.keys(fighter.statuses).length === 0) delete fighter.statuses;
    }
    // старое прямое поле тоже убираем: статус не должен пережить собственное снятие
    delete fighter[id];
  }

  return released;
};
