/**
 * Форк состояния на один ход.
 *
 * Кирпичи движка правят вложенные объекты на месте: `SET_HEALTH` вырезает убитого бойца из
 * `player.fighters`, `SET_ITEM` и табло осколков меняют `item.state`, фазы пишут `player._activePhase`.
 * Поэтому `runAction` считает ход на форке — входное состояние остаётся прежним, а «до» и «после»
 * перестают быть одним и тем же объектом (иначе сравнение состояний, откат хода и отладка молча
 * ломаются: числа «до» меняются вместе с состоянием).
 *
 * Форк обязан повторять состояние **один в один**: движок различает `null` и `[]` (`movement.fighters`:
 * `null` — ходят все, `[]` — не ходит никто), поэтому незаданные поля остаются собой, а не превращаются
 * в пустые списки. Проверяет `tests/unit/core/immutability.test.js` — и совпадение значений, и то, что
 * правки не утекают во вход.
 *
 * Копируются только ветки, которые движок действительно правит: глубокий `structuredClone` всего
 * состояния стоил бы 7,5× (замер: 200 партий дуэли — 3,1 с против 23,3 с), потому что копировал бы и
 * неизменное — карты вместе с их `rules` и карту поля. Сам форк бесплатен: A/B в одном процессе дал
 * 2762 мс против 2771 мс на 200 партий при том же счёте побед.
 */
const isObject = value => typeof value === 'object' && value !== null;

/**
 * Копия записи. `statuses` копируется отдельно: движок правит её **на месте** (`delete
 * fighter.statuses[id]` в `releaseStatuses` и `CLEAR_STATUSES`), а поверхностная копия бойца делит
 * объект с входным состоянием — и снятие статуса на форке опустошало бы исходник. Именно так
 * «Ослепление» пропадало раньше срока: форк удалял ключ, а сохранялось состояние, где объект остался
 * пустым (`statuses: {}`).
 */
const forkFighter = entry => {
  if (!isObject(entry)) return entry;
  const copy = { ...entry };
  if (isObject(entry.statuses)) copy.statuses = { ...entry.statuses };
  return copy;
};

/** Копия списка: элементы-объекты копируются, примитивы остаются собой, `null` остаётся `null`. */
const forkList = list => (Array.isArray(list) ? list.map(forkFighter) : list);

/** Копия записи (`origins`, `bonus`, `cancelled`). */
const forkMap = record => (isObject(record) ? { ...record } : record);

/** Зона карт: и массив, и `{ visibility, cards }`; сами карты переиспользуются — их не правят. */
const forkZone = zone => {
  if (Array.isArray(zone)) return [...zone];
  if (!isObject(zone)) return zone;
  return { ...zone, cards: Array.isArray(zone.cards) ? [...zone.cards] : zone.cards };
};

/** Игрок: правятся бойцы, павшие, предметы (состояние копии), счётчики, вклад карт и зоны карт. */
const forkPlayer = player => ({
  ...player,
  fighters: forkList(player.fighters),
  lost: forkList(player.lost),
  items: forkList(player.items),
  // счётчики партии дописываются на месте (`shared/helpers/stats.js`): без копии правки утекали бы
  // во входное состояние — ровно то, что стережёт `tests/unit/core/immutability.test.js`
  stats: forkMap(player.stats),
  cardStats: forkMap(player.cardStats),
  visitedTerrains: Array.isArray(player.visitedTerrains)
    ? [...player.visitedTerrains]
    : player.visitedTerrains,
  statusesApplied: forkMap(player.statusesApplied),
  statusesReceived: forkMap(player.statusesReceived),
  terrainsCreated: forkMap(player.terrainsCreated),
  killedFighterKeys: Array.isArray(player.killedFighterKeys)
    ? [...player.killedFighterKeys]
    : player.killedFighterKeys,
  hand: forkZone(player.hand),
  deck: forkZone(player.deck),
  discard: forkZone(player.discard),
  destroyed: forkZone(player.destroyed),
});

/** Бой: правится сам объект, очередь свойств и паузы выбора (бонус, сброс, замена защиты). */
const forkCombat = combat => {
  if (!isObject(combat)) return combat;
  return {
    ...combat,
    effects: forkList(combat.effects),
    choice: forkMap(combat.choice),
    cancelled: forkMap(combat.cancelled),
    recalled: forkMap(combat.recalled),
  };
};

/**
 * Окно перемещения: правится сам объект, список шагов, бюджет и истоки бойцов.
 * `fighters: null` значит «ходят все» — его нельзя превратить в пустой список.
 */
const forkMovement = movement => {
  if (!isObject(movement)) return movement;
  return {
    ...movement,
    fighters: forkList(movement.fighters),
    moves: forkList(movement.moves),
    origins: forkMap(movement.origins),
  };
};

export const forkState = state => ({
  ...state,
  turn: isObject(state.turn)
    ? {
        ...state.turn,
        bonus: forkMap(state.turn.bonus),
        actedRound: forkList(state.turn.actedRound),
      }
    : state.turn,
  players: Array.isArray(state.players) ? state.players.map(forkPlayer) : state.players,
  combat: forkCombat(state.combat),
  movement: forkMovement(state.movement),
  // отложенные окна выбора: правится очередь и кандидаты внутри каждого окна
  pendingTargeting: Array.isArray(state.pendingTargeting)
    ? state.pendingTargeting.map(entry =>
        isObject(entry) ? { ...entry, candidates: forkList(entry.candidates) } : entry,
      )
    : state.pendingTargeting,
  // где погиб последний боец: по этой клетке считается его область, пока он вне поля
  lastDeath: forkMap(state.lastDeath),
  targeting: isObject(state.targeting)
    ? {
        ...state.targeting,
        candidates: forkList(state.targeting.candidates),
        // у окна на несколько целей отметки лежат списком: движок дописывает его клик за кликом
        picked: forkList(state.targeting.picked),
      }
    : state.targeting,
  effect: isObject(state.effect)
    ? { ...state.effect, steps: forkList(state.effect.steps) }
    : state.effect,
  // идущее действие: маркер переписывается целиком (`openAction`/`finishAction`), но копия нужна —
  // движок правит его на форке, как всё остальное
  action: forkMap(state.action),
  reveal: forkList(state.reveal),
});

export default forkState;
