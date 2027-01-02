import { stacks } from '#shared/constants/deck.js';
import { playerFields, stateFields } from '#shared/constants/state.js';
import { LIMITS } from '#shared/constants/tuning.js';
import { runUi } from '#shared/core.js';
import { runLifecycle } from '#shared/publicApi.js';
const parties = new Map();

/**
 * Вытеснение по памяти. Партия, к которой обращались не дольше `LIMITS.partiesOpen` назад, считается
 * **открытой вкладкой** — её не трогаем: экран партии шлёт «я здесь» (`party/touch`), а действия и
 * просмотр вида обновляют отметку сами. Сначала уходят старые «закрытые»; и только если и «открытых»
 * больше жёсткого предела, режутся самые давние — иначе память росла бы без границы.
 */
const trimParties = () => {
  if (parties.size <= LIMITS.parties) return;
  const now = Date.now();
  for (const [id, entry] of parties) {
    if (parties.size <= LIMITS.parties) return;
    if (now - entry.seen > LIMITS.partiesOpen) parties.delete(id);
  }
  while (parties.size > LIMITS.partiesHard) {
    const oldest = parties.keys().next().value;
    parties.delete(oldest);
  }
};

/** Перенести запись в конец очереди вытеснения: порядок Map — «когда обращались последний раз». */
const place = (id, entry) => {
  parties.delete(id);
  parties.set(id, entry);
};

/**
 * Партия закончена: экран итогов (gameEnd). Итоговое состояние **остаётся в памяти**: экран итогов
 * переживает перезагрузку вкладки, а после исчезновения партии F5 показывал «Партия не найдена».
 * Действия на нём отклонить некому — это делает `runAction` (`shared/publicApi.js`), поэтому здесь
 * достаточно не забывать состояние и дать его вытеснить общему лимиту `LIMITS.parties`.
 * Рядом с состоянием лежат метки часов партии (`placementStartedAt`/`playStartedAt`): движок идёт по
 * сиду, а клиентские часы должны пережить перезагрузку, даже если `sessionStorage` их не сберёг.
 */
export const save = state => {
  const id = String(state.id);
  const previous = parties.get(id);
  const now = Date.now();
  place(id, {
    state: structuredClone(state),
    seen: now,
    placementStartedAt: previous?.placementStartedAt || now,
    playStartedAt:
      previous?.playStartedAt ||
      (state.hook && String(state.hook) !== 'gameStart' ? now : 0),
    logContext: previous?.logContext ?? null,
  });
  trimParties();
};

export const load = id => {
  const key = String(id);
  const entry = parties.get(key);
  if (!entry) return null;
  entry.seen = Date.now();
  place(key, entry);
  return structuredClone(entry.state);
};

export const timing = id => {
  const entry = parties.get(String(id));
  return entry
    ? { placementStartedAt: entry.placementStartedAt, playStartedAt: entry.playStartedAt }
    : null;
};

export const gameLogContext = id => parties.get(String(id))?.logContext ?? null;

export const setGameLogContext = (id, context) => {
  const entry = parties.get(String(id));
  if (!entry) return;
  entry.logContext = context ?? null;
};

/** «Вкладка открыта»: отметка о том, что экран партии жив, — такую партию лимит не вытеснит. */
export const touch = id => {
  const key = String(id);
  const entry = parties.get(key);
  if (!entry) return false;
  entry.seen = Date.now();
  place(key, entry);
  return true;
};

export const remove = id => parties.delete(String(id));

const stack = name => stacks.find(s => s.name === name);

const findYou = (state, playerId) => {
  const you = state.players.find(p => String(p.id) === String(playerId));
  if (!you) throw new Error(`party.view: нет игрока "${playerId}"`);
  return you;
};

/** Роль обращающегося (you) относительно другого игрока. В state не пишем — она разная у каждого клиента. */
const role = (you, player) => {
  if (String(player.id) === String(you.id)) return 'self';
  if (you.team != null && player.team != null && String(you.team) === String(player.team)) {
    return 'team';
  }
  return 'enemy';
};

const canSee = (visibility, rel) => {
  const roles = visibility ?? [];
  if (!roles.length) return false;
  return roles.includes(rel);
};

/**
 * Карты боя пер-рольные: своя карта видна владельцу, после вскрытия — всем.
 * Пауза выбора эффекта: владельцу — целиком (кандидаты, отметки), остальным — только кто выбирает
 * и что за эффект: по этому клиент понимает, кому передать управление (hotseat), но чужой руки не видит.
 */
const projectCombat = (combat, playerId) => {
  if (!combat) return null;

  const {
    attackCard,
    defenseCard,
    attackValue,
    defenseValue,
    choice: combatChoice,
    ...rest
  } = combat;
  const revealed = ['reveal', 'resolve', 'close'].includes(combat.stage);
  const isAttacker = String(combat.attackerPlayerId) === String(playerId);
  const isDefender = String(combat.defenderPlayerId) === String(playerId);

  const out = { ...rest };
  if ((revealed || isAttacker) && attackCard !== undefined) {
    out.attackCard = attackCard;
  }
  if ((revealed || isDefender) && defenseCard !== undefined) {
    out.defenseCard = defenseCard;
  }
  if (revealed || isAttacker) out.attackValue = attackValue;
  if (revealed || isDefender) out.defenseValue = defenseValue;
  if (combatChoice) {
    out.choice =
      String(combatChoice.playerId) === String(playerId)
        ? structuredClone(combatChoice)
        : {
            playerId: String(combatChoice.playerId),
            effect: combatChoice.effect,
            optional: combatChoice.optional === true,
          };
  }
  return out;
};

/** Черновик перемещения видит только владелец, пока действие не закрыто кнопкой. */
const projectMovement = (movement, you) => {
  if (!movement) return null;
  if (String(movement.playerId) === String(you.id)) {
    return structuredClone(movement);
  }
  return null;
};

/** Выбор цели: чужим видно только, что выбор идёт. */
const projectTargeting = (targeting, you) => {
  if (!targeting) return null;

  const playerId = String(targeting.playerId);
  const base = {
    playerId,
    source: targeting.source ?? null,
    required: targeting.required === true,
  };
  if (playerId !== String(you.id)) return base;
  return {
    ...base,
    kind: targeting.kind ?? 'fighters',
    count: Number(targeting.count) || 1,
    // у окна на несколько целей есть признак «набор собран»; у окна на одну цель это видно по picked
    ...(Number(targeting.count) > 1 ? { complete: targeting.complete === true } : {}),
    picked: targeting.picked ?? null,
    candidates: structuredClone(targeting.candidates ?? []),
  };
};

/**
 * Отложенное окно выбора (`defer: 'actionEnd'`) — только его владельцу и только признаком «партия ждёт
 * моего ответа». Кандидатов у него ещё нет: они пересчитываются в момент открытия (`promotePendingTargeting`).
 * Признак нужен клиенту, чтобы не показывать поражение игроку, чей боец ушёл с поля, но по окну может
 * вернуться («Девять жизней» Евы). Чужие отложенные окна наружу не идут: до открытия это ещё не случилось.
 */
const projectPendingTargeting = (pending, you) =>
  (pending ?? [])
    .filter(entry => String(entry?.playerId) === String(you.id))
    .map(entry => ({
      playerId: String(entry.playerId),
      source: entry.source ?? null,
      required: entry.required === true,
    }));

const projectState = (state, you) => {
  const out = {};
  for (const [key, visibility] of Object.entries(stateFields)) {
    if (!canSee(visibility, 'self')) continue;
    if (key === 'combat') {
      out.combat = projectCombat(state.combat, you.id);
    } else if (key === 'movement') {
      out.movement = projectMovement(state.movement, you);
    } else if (key === 'targeting') {
      out.targeting = projectTargeting(state.targeting, you);
    } else if (key === 'pendingTargeting') {
      out.pendingTargeting = projectPendingTargeting(state.pendingTargeting, you);
    } else if (key === 'settings') {
      const settings = structuredClone(state.settings ?? {});
      delete settings.seed;
      out.settings = settings;
    } else {
      out[key] = structuredClone(state[key]);
    }
  }
  return out;
};

const projectZone = (name, zone, rel) => {
  const vis = zone?.visibility ?? stack(name)?.visibility ?? playerFields[name] ?? [];
  const cards = zone?.cards ?? [];
  return {
    visibility: structuredClone(zone?.visibility ?? []),
    count: cards.length,
    cards: canSee(vis, rel) ? cards.map(c => ({ ...c })) : undefined,
  };
};

const projectPlayer = (player, state, you) => {
  const rel = role(you, player);
  /**
   * Позиции на расстановке прячем у всех, кроме смотрящего (правило игры): стороны расставляются
   * одновременно, и до конца расстановки никто не видит чужую. Флаг готовности (`placementReady`) при
   * этом открыт — по нему карточка снимает плашку «Расстановка», а «не на поле» решает не позиция,
   * а намерение места (`GameHeroList`: вне расстановки признак не работает вовсе).
   */
  const hidePos = state.hook === 'gameStart' && rel !== 'self';
  const movementOwnerId = state.movement?.playerId == null ? null : String(state.movement.playerId);
  const hideMoved = movementOwnerId != null && movementOwnerId !== String(you.id);
  const out = {};

  for (const [key, visibility] of Object.entries(playerFields)) {
    if (stack(key)) {
      out[key] = projectZone(key, player[key], rel);
      continue;
    }
    if (!canSee(visibility, rel)) continue;

    if (key === 'fighters') {
      /**
       * Позиции на расстановке чужим не отдаём: стороны расставляются одновременно, и подсмотреть чужую
       * расстановку нельзя. **Флаг готовности при этом открыт** (`placementReady`), поэтому карточка
       * соперника на экране обновляется в динамике, а лишнее прячет доска (`useBoardMap`: бойцов тех,
       * кто ещё расставляется, на поле не рисуем) — проекция остаётся честной, вид — по правилу.
       */
      out.fighters = (player.fighters ?? []).map(fighter => {
        if (hidePos) {
          return { ...fighter, currentPosition: null, startPosition: null };
        }
        if (hideMoved) {
          const origin = state.movement.origins?.[String(fighter.id)];
          if (origin != null) return { ...fighter, currentPosition: origin };
        }
        return { ...fighter };
      });
    } else if (key === 'lost') {
      // Павшие — публичная память карточки: их место не на поле (`currentPosition: null`), копии как у бойцов.
      out.lost = structuredClone(player.lost ?? []);
    } else if (key === 'items') {
      // Копии в «скрытых» состояниях наружу не отдаём: у Снежной королевы так спрятан пул осколков —
      // игрок и противник видят только собранные (`.docs/heroes/snow-queen/passport.md` §5).
      const items = (player.items ?? []).filter(item => {
        const state = (item.states ?? []).find(entry => String(entry?.id) === String(item.state));
        return state?.visibility !== 'hidden';
      });
      out.items = structuredClone(items);
    } else {
      out[key] = player[key];
    }
  }
  return out;
};

/** gameStart до enter: один раз прогнать lifecycle на клоне для согласованного view. */
const normalizeForView = state => {
  if (state.hook !== 'gameStart' || state._enteredHooks?.gameStart) {
    return state;
  }
  return runLifecycle(structuredClone(state));
};

/** View — playerId из запроса, роль считаем на лету из id + team. */
export const view = (state, playerId) => {
  const snapshot = normalizeForView(state);
  const you = findYou(snapshot, playerId);
  return {
    ...projectState(snapshot, you),
    you: String(playerId),
    // остаток действий — как в состоянии: идущее действие ещё не списано, компенсации не нужно
    // (`shared/helpers/turn.js`, жизненный цикл действия)
    ui: runUi(snapshot, playerId),
    players: (snapshot.players ?? []).map(p => projectPlayer(p, snapshot, you)),
  };
};
