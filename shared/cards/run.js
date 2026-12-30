import { SET_COMBAT } from '#shared/actions/combat.js';
import { actions } from '#shared/actions/index.js';
import { combatMomentsAt } from '#shared/constants/moments.js';
import { runConditions } from '#shared/facts/run.js';
import { findPlayer, playerLabel, zoneCards } from '#shared/helpers/base.js';
import { cardKey, cardOptionText } from '#shared/helpers/cards.js';
import { damagedSince, healedSince, healthSnapshot, hurtSince } from '#shared/helpers/damage.js';
import { forkState } from '#shared/helpers/fork.js';
import {
  closeTargetingWindow,
  pickAutoCandidates,
  windowPicked,
} from '#shared/helpers/targeting.js';
import { hasMissing, resolveVars } from '#shared/helpers/vars.js';
import { ruleMatches, runRules } from '#shared/rules/run.js';

/** Запас шагов: эффектов в бою мало, но защищаемся от зацикливания. */
const MAX_COMBAT_STEPS = 64;

const isTargetingStep = step => ['cells', 'fighters', 'options'].includes(step?.kind);

/**
 * Изменит ли розыгрыш карты хоть что-нибудь: состояние на форке сравнивается со входным. Эффект
 * «ничего не произошло» — это ветка, которая не сошлась или собрала пустое окно (`SET_TARGETING` без
 * кандидатов), либо действие, которое не нашло цели. Негатив считается: добор из пустой колоды
 * отнимает здоровье, и карта остаётся играбельной.
 *
 * Сравниваем значения, а не ссылки: движок правит вложенные объекты на месте, а на форке появляются
 * новые обёртки, поэтому ссылки разошлись бы и без правок.
 */
export const effectBrings = (partyState, playerId, card) => {
  // окно выбора или черновик перемещения уже открыт: в этот момент эффект не предлагается вовсе
  if (partyState?.targeting || partyState?.movement) return false;

  // Копируем только то, что движок вообще правит (`forkState`), и сравниваем эти ветки: `JSON.stringify`
  // всего состояния тянул бы за собой карты и поле, которых правки не касаются.
  const before = JSON.stringify(forkState(partyState));
  const draft = forkState(partyState);
  const owner = String(playerId);
  const source = cardKey(card);

  for (const rule of card?.rules ?? []) {
    if (rule.moment !== 'effect') continue;
    const matched = runConditions(draft, rule, { playerId });
    if (!matched.ok) continue;

    for (const step of rule.then ?? []) {
      const { action: actionName, ...params } = step;
      const action = actions[actionName];
      if (typeof action !== 'function') {
        throw new Error(`rules: действие "${actionName}" не найдено`);
      }

      const resolved = resolveVars(params, matched.vars, { remembered: draft._remember });
      if (hasMissing(resolved)) continue;
      // окно, которое нечем собрать, розыгрыш не открывает — свойства тут просто нет
      if (isTargetingStep(resolved) && resolved.candidates?.length === 0) continue;
      if (draft.targeting && isTargetingStep(resolved)) continue;

      action(draft, { ...resolved, playerId: owner, source, playedCard: card });
    }

    if (JSON.stringify(forkState(draft)) !== before) return true;
  }

  return false;
};

const cardOf = (combat, side) => (side === 'defender' ? combat.defenseCard : combat.attackCard);

/** Отпечаток правимых движком ветвей: по нему видно, изменил ли шаг хоть что-нибудь. */
const fingerprint = partyState => JSON.stringify(forkState(partyState));

/**
 * Итог шага: правило, которое ничего не изменило, — «не сработало». Так свойство, чьё действие
 * не нашло цели (пустое перемещение, некому нанести урон), не выдаёт себя за сработавшее.
 */
const stepStatus = (state, before) => {
  if (waitingForPlayer(state)) return 'waiting';
  return fingerprint(state) === before ? 'skipped' : 'applied';
};

/**
 * Правило, за которое отвечает шаг: шагов столько же, сколько правил карты в этом моменте,
 * и идут они в том же порядке — индекс шага среди шагов той же стороны и момента даёт правило.
 */
/** Правила, за которые отвечает шаг: ветки одного свойства (`step.rules`) или одно правило по порядку. */
const rulesOfStep = (combat, step) => {
  const rules = (cardOf(combat, step.side)?.rules ?? []).filter(
    rule => rule.moment === step.moment,
  );

  if (Array.isArray(step.rules) && step.rules.length > 0) {
    return step.rules.map(index => rules[index]).filter(Boolean);
  }

  const index = (combat.effects ?? [])
    .filter(entry => entry.side === step.side && entry.moment === step.moment)
    .findIndex(entry => entry === step);

  return index < 0 ? [] : [rules[index]].filter(Boolean);
};

/**
 * Индексы правил шага в полном списке `card.rules`: по ним видно, какое правило открыло паузу.
 * `step.rules` — ветки одного свойства, они считаются по правилам своего момента.
 */
const ruleIndexesOf = (combat, step) => {
  const rules = cardOf(combat, step.side)?.rules ?? [];
  const indexes = rules
    .map((rule, index) => (rule.moment === step.moment ? index : -1))
    .filter(index => index >= 0);

  if (Array.isArray(step.rules) && step.rules.length > 0) {
    return step.rules.map(index => indexes[index]).filter(index => index != null);
  }

  const ordinal = (combat.effects ?? [])
    .filter(entry => entry.side === step.side && entry.moment === step.moment)
    .findIndex(entry => entry === step);

  return ordinal < 0 ? [] : [indexes[ordinal]].filter(index => index != null);
};

/**
 * Правила `picked`, которые доигрывают именно этот шаг: они идут подряд сразу после правила,
 * открывшего окно. Свои `picked` есть у разных свойств одной карты, и прогон всех `picked` подряд
 * отправлял выбор карты в чужое правило.
 */
const pickedRulesOf = (card, indexes = []) => {
  const rules = card?.rules ?? [];
  if (indexes.length === 0) return [];

  // у сгруппированного свойства открывателей несколько (весы: помилование и наказание), поэтому
  // `picked` ищем после КАЖДОГО из них: иначе свойство одного открывателя не доигрывалось бы
  const out = [];
  const seen = new Set();
  for (const from of [...indexes].sort((left, right) => left - right)) {
    for (let index = from + 1; index < rules.length; index += 1) {
      if (rules[index].moment !== 'picked') break;
      if (seen.has(index)) continue;
      seen.add(index);
      out.push(rules[index]);
    }
  }
  return out;
};

/** Правила `picked`, которые доигрывает шаг. Если открывателя в очереди нет (шаг-пауза без своего
 * правила), берём все `picked` карты — иначе ответ игрока никуда не уходил бы. */
const pickedRulesForStep = (combat, step, card) => {
  const indexes = ruleIndexesOf(combat, step);
  if (indexes.length === 0) return (card?.rules ?? []).filter(rule => rule.moment === 'picked');
  return pickedRulesOf(card, indexes);
};

/** Сколько каких карт лежит в сбросах: по нему видно, что именно ушло в сброс за шаг свойства. */
const discardSnapshot = partyState => {
  const snapshot = new Map();
  for (const player of partyState?.players ?? []) {
    const counts = new Map();
    for (const card of zoneCards(player.discard)) {
      const key = cardKey(card);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    snapshot.set(String(player.id), counts);
  }
  return snapshot;
};

const discardedSince = (partyState, snapshot) => {
  const list = [];
  for (const player of partyState?.players ?? []) {
    const counts = new Map(snapshot.get(String(player.id)) ?? []);
    for (const card of zoneCards(player.discard)) {
      const key = cardKey(card);
      const left = counts.get(key) ?? 0;
      if (left > 0) {
        counts.set(key, left - 1);
        continue;
      }
      list.push({
        playerId: String(player.id),
        key,
        title: String(card.title ?? ''),
        // снимок карты: окно битвы показывает у сброшенной карты тип, число и подсказку с текстом
        type: card.type ?? null,
        value: Number(card.value) || 0,
        bonus: Number(card.bonus) || 0,
        text: String(card.text ?? ''),
        // варианты свойства — такая же часть текста карты, как и `text`: без них подсказка
        // у сброшенной карты обрывается на «Выберите одно свойство:»
        options: (card.options ?? []).map(entry => ({ ...entry })),
      });
    }
  }
  return list;
};

/** Запись шага для окна битвы: кого ранило, кого подлечило и какая карта ушла в сброс — «Результат» по факту. */
const noteStepChanges = (step, state, health, discarded) => {
  const hurt = hurtSince(state, health);
  if (hurt.length > 0) step.hurt = [...(step.hurt ?? []), ...hurt];

  const healed = healedSince(state, health);
  if (healed.length > 0) step.heal = [...(step.heal ?? []), ...healed];

  const dropped = discardedSince(state, discarded);
  if (dropped.length > 0) step.discarded = [...(step.discarded ?? []), ...dropped];
};

/** Раскрытия, которые появились за шаг: их пишем в шаг, чтобы окно битвы показало карту результатом. */
const noteReveals = (step, state, before) => {
  const added = (state.reveal ?? []).filter(entry => !(before ?? []).includes(entry));
  if (added.length === 0) return;

  const shown = added.map(entry => ({
    playerId: String(entry.playerId),
    cards: (entry.cards ?? []).map(card => ({ ...card })),
  }));
  step.reveal = [...(step.reveal ?? []), ...shown];
};

/** Ключ шага в очереди: сторона + момент + карта + номер среди таких же (как у `runningEffectKey`). */
const effectKeyOf = (effects, entry) => {
  const base = `${entry.side}|${entry.moment}|${entry.cardId}`;
  const same = (effects ?? []).filter(
    item =>
      item.side === entry.side &&
      item.moment === entry.moment &&
      String(item.cardId) === String(entry.cardId),
  );
  return `${base}|${same.indexOf(entry)}`;
};

/** Шаг по ключу: замена защиты пересобирает очередь, и старый объект шага остаётся в стороне. */
const effectByKey = (effects, key) => {
  const seen = new Map();
  for (const entry of effects ?? []) {
    const base = `${entry.side}|${entry.moment}|${entry.cardId}`;
    const index = seen.get(base) ?? 0;
    seen.set(base, index + 1);
    if (`${base}|${index}` === key) return entry;
  }
  return null;
};

/**
 * Один шаг очереди: одно правило карты в его моменте.
 * Если эффекты этой стороны отменены картой противника («мгновенно»), шаг помечается `cancelled`
 * и не разыгрывается. Если правило открыло выбор игрока (окно вариантов, цели или черновик
 * перемещения), шаг остаётся в ожидании (`waiting`) — бой на паузе, дальше очередь не идёт.
 */
const runEffectStep = (partyState, step) => {
  const combat = partyState.combat;

  if (combat.cancelled?.[step.side] === true) {
    step.status = 'cancelled';
    return partyState;
  }

  const stepRules = rulesOfStep(combat, step);
  const matchedRules = stepRules.filter(rule =>
    ruleMatches(partyState, rule, { playerId: step.playerId }),
  );
  if (matchedRules.length === 0) {
    step.status = 'skipped';
    // свойство не сработало — в строке остаётся его текст, иначе «не сработало» осталось бы без
    // объяснения; у свойства с ветками это общий текст, потому что ни одна ветка не сошлась
    step.text = stepRules[0]?.text ?? step.text ?? null;
    return partyState;
  }

  const before = fingerprint(partyState);
  const health = healthSnapshot(partyState);
  const discarded = discardSnapshot(partyState);
  const revealBefore = partyState.reveal ?? null;
  const stepKey = effectKeyOf(combat.effects, step);
  const stepCard = cardOf(combat, step.side);
  const state = runRules(partyState, matchedRules, step.moment, {
    playerId: step.playerId,
    source: step.cardId,
    card: stepCard,
    autoPick: autoPickFor(stepCard, pickedRulesForStep(combat, step, stepCard)),
  });

  // «Амат разрывает» пересобирает очередь прямо в действии: изменения шага пишем в его новый объект,
  // иначе сброшенная защита оставалась в отсоединённом шаге и в результат не попадала
  const actual = effectByKey(state.combat?.effects, stepKey) ?? step;

  // в строке — текст этого свойства: у ветки своя фраза, у одиночного свойства своя
  actual.text = matchedRules[0].text ?? actual.text ?? null;

  actual.status = stepStatus(state, before);
  // урон шага: в окне битвы урон карт и урон свойств — разные слагаемые, и свойство показывает своё
  const damage = damagedSince(state, health);
  if (damage > 0) actual.damage = damage;
  noteStepChanges(actual, state, health, discarded);
  noteReveals(actual, state, revealBefore);
  // значения карт после шага: показ битвы меняет их в реальном времени, а не пишет сразу итог
  if (state.combat) {
    actual.attackValue = Number(state.combat.attackValue) || 0;
    actual.defenseValue = Number(state.combat.defenseValue) || 0;
  }
  return state;
};

/** Ждёт ли партия решения игрока: открыта пауза выбора эффекта, окно выбора или черновик перемещения. */
const waitingForPlayer = partyState =>
  Boolean(partyState.combat?.choice || partyState.targeting || partyState.movement);

/**
 * Окно без выбора карта закрывает сама: отмечаем кандидатов и разыгрываем момент `picked`.
 * Так свойство карты, у которого нет выбора, не спрашивает игрока о клике. Доигрываются только
 * правила `picked` этого свойства: у карты их бывает несколько, и чужое правило ждёт чужой отметки.
 */
/**
 * Автовыбор единственного кандидата: движок отмечает его сам и доигрывает правила `picked`. Окно
 * закрывается **только то, на которое ответили**: правило `picked` может открыть следующее окно того же
 * свойства (двухшаговый выбор «боец, потом клетка»), и оно должно остаться открытым.
 */
const autoPickFor =
  (card, pickedRules = []) =>
  (state, ownerId) => {
    const picked = pickAutoCandidates(state, ownerId);
    if (!picked) return state;
    const window = picked.targeting ?? null;

    const afterPicked = runRules(picked, pickedRules, 'picked', {
      playerId: ownerId,
      source: cardKey(card),
      card,
    });

    return afterPicked.targeting === window
      ? closeTargetingWindow(afterPicked, ownerId)
      : afterPicked;
  };

/** Подписи отмеченного в окне выбора: «Результат» показывает то, что игрок выбрал, а не номер правила. */
export const pickedLabelsOf = (window, card = null) => {
  const ids = windowPicked(window).map(String);
  if (ids.length === 0) return [];

  const candidates = window?.candidates ?? [];
  return ids
    .map(id => {
      const entry = candidates.find(item =>
        [item.optionId, item.fighterId, item.cellId, item.id].some(
          value => value != null && String(value) === id,
        ),
      );
      return String(entry?.title ?? entry?.name ?? cardOptionText(card, id) ?? '').trim();
    })
    .filter(Boolean);
};

/**
 * Снимок отмеченных карт: строки результата печатают вид карты (название, текст, тип, значение,
 * бонус), а не её ключ. Кандидаты окна руки уже несут полный вид карты (`zone`, `title`, `text`).
 */
const pickedCardsOf = window => {
  const ids = windowPicked(window).map(String);
  if (ids.length === 0) return [];

  const candidates = window?.candidates ?? [];
  return ids
    .map(id =>
      candidates.find(
        entry =>
          entry?.zone != null &&
          [entry.optionId, entry.cardId, entry.id].some(
            value => value != null && String(value) === id,
          ),
      ),
    )
    .filter(Boolean)
    .map(entry => ({ ...entry }));
};

/**
 * Сколько карт выбрано из своей колоды в руку: такой выбор сопернику не показываем — в шаг пишем
 * только количество, без названий и снимков карт. Выбор из сброса и сброс из руки остаются открытыми.
 */
const hiddenDeckPickCount = (window, chooserId) => {
  const ids = windowPicked(window).map(String);
  if (ids.length === 0) return 0;
  const candidates = window?.candidates ?? [];
  const picked = ids.map(id =>
    candidates.find(entry =>
      [entry.optionId, entry.cardId, entry.id].some(
        value => value != null && String(value) === id,
      ),
    ),
  );
  if (picked.some(entry => !entry)) return 0;
  const own = String(window?.playerId ?? chooserId ?? '');
  const ownDeck = picked.every(
    entry =>
      String(entry.zone ?? '') === 'deck' &&
      (entry.ownerId == null || String(entry.ownerId) === own),
  );
  return ownDeck ? picked.length : 0;
};

/** Шаг очереди, чьё окно открыло выбор карты: шаг помним номером, у одной карты пауз бывает несколько. */
const stepOfCard = (combat, pending) => {
  const list = combat?.effects ?? [];
  if (pending?.order != null) {
    const byOrder = list.find(
      entry =>
        Number(entry.order) === Number(pending.order) &&
        String(entry.cardId) === String(pending.cardId),
    );
    if (byOrder) return byOrder;
  }

  const sameCard = list.filter(entry => String(entry.cardId) === String(pending?.cardId));
  return sameCard[sameCard.length - 1] ?? null;
};

/**
 * Доиграть карту после выбора карты в паузе эффекта (`SET_COMBAT pick`): выбор закрывает само действие,
 * окна выбора к этому моменту уже нет, поэтому правила `picked` разыгрываются здесь — выбранные карты
 * видит факт `PICKED` (служебный `_picked` живёт только на время прогона, как `_death`).
 */
const runChoicePicked = partyState => {
  const combat = partyState.combat;
  const pending = combat?.choicePicked;
  if (!pending) return partyState;

  combat.choicePicked = null;
  const step = stepOfCard(combat, pending);
  if (!step) return partyState;

  const card = cardOf(combat, step.side);
  const health = healthSnapshot(partyState);
  const discarded = discardSnapshot(partyState);

  partyState._picked = [...(pending.cards ?? [])];
  try {
    const state = runRules(partyState, pickedRulesForStep(combat, step, card), 'picked', {
      playerId: step.playerId,
      source: step.cardId,
      card,
    });

    step.status = waitingForPlayer(state) ? 'waiting' : 'applied';
    const damage = damagedSince(state, health);
    if (damage > 0) step.damage = (Number(step.damage) || 0) + damage;
    noteStepChanges(step, state, health, discarded);
    if (state.combat) {
      step.attackValue = Number(state.combat.attackValue) || 0;
      step.defenseValue = Number(state.combat.defenseValue) || 0;
    }
    return state;
  } finally {
    delete partyState._picked;
  }
};

/**
 * Шаг очереди, который сейчас ждёт ответа игрока.
 *
 * Отвечать нужно **тому** шагу, чьё окно открыто: пауз в одном бою может быть несколько (своя карта
 * и чужая), и «первый ждущий» — не обязательно тот, кого спрашивают. Ответ уходил чужой карте, и её
 * правило в моменте `picked` пыталось, например, поменять число боя уже после расчёта —
 * `SET_COMBAT: шаг "reveal" недоступен на stage "close"`. Окно хранит ключ открывшей его карты
 * (`source`), у шага тот же ключ лежит в `cardId`.
 */
const waitingStep = partyState => {
  const waiting = (partyState.combat?.effects ?? []).filter(entry => entry.status === 'waiting');
  if (waiting.length === 0) return null;

  const source = partyState.targeting?.source ?? partyState.combat?.choice?.source ?? null;
  if (source == null) return waiting[0];
  return waiting.find(entry => String(entry.cardId) === String(source)) ?? waiting[0];
};

/** Карта боя, чей шаг сейчас ждёт решения игрока (её правила разбирают отметку варианта). */
export const waitingCombatCard = partyState => {
  const step = waitingStep(partyState);
  if (!step) return null;
  return cardOf(partyState.combat, step.side) ?? null;
};

/** Игрок отказался от необязательного свойства: шаг, ждавший решения, помечается `declined`. */
export const declineWaitingStep = partyState => {
  const step = waitingStep(partyState);
  if (step) step.status = 'declined';
  return partyState;
};

/**
 * Доиграть карту, чей шаг ждал отметки игрока (момент `picked`): например, выбран вариант эффекта.
 * Шаг помечается сработавшим — или остаётся в ожидании, если правило `picked` открыло свою паузу
 * (перемещение от эффекта), — и дальше очередь боя продолжается как обычно.
 */
export const runCombatPicked = partyState => {
  const combat = partyState.combat;
  const step = waitingStep(partyState);
  if (!step) return partyState;

  const card = cardOf(combat, step.side);
  const health = healthSnapshot(partyState);
  const discarded = discardSnapshot(partyState);
  const revealBefore = partyState.reveal ?? null;
  // окно, открытое шагом: его отметка — это и есть «Результат» свойства
  const answered = partyState.targeting ?? null;
  const hidden = hiddenDeckPickCount(answered, step.playerId);
  const labels = hidden > 0 ? [] : pickedLabelsOf(answered, card);
  const state = runRules(partyState, pickedRulesForStep(combat, step, card), 'picked', {
    playerId: step.playerId,
    source: step.cardId,
    card,
  });

  if (labels.length > 0) step.picked = [...(step.picked ?? []), ...labels];
  if (hidden > 0) {
    step.pickedHiddenCount = (Number(step.pickedHiddenCount) || 0) + hidden;
  } else {
    const pickedCards = pickedCardsOf(answered);
    if (pickedCards.length > 0) step.pickedCards = [...(step.pickedCards ?? []), ...pickedCards];
  }

  // выбор сделан — отметка больше не ждёт игрока: окно закрываем до проверки паузы, иначе шаг
  // навсегда останется «пауза: решает игрок» (окно `picked` уже не нужно, а пауза держит бой)
  const settled = state.targeting === answered ? closeTargetingWindow(state, step.playerId) : state;
  step.status = waitingForPlayer(settled) ? 'waiting' : 'applied';
  // шаг ждал решения игрока: урон свойства считается здесь, когда выбор сделан
  const damage = damagedSince(settled, health);
  if (damage > 0) step.damage = (Number(step.damage) || 0) + damage;
  noteStepChanges(step, settled, health, discarded);
  noteReveals(step, settled, revealBefore);
  if (settled.combat) {
    step.attackValue = Number(settled.combat.attackValue) || 0;
    step.defenseValue = Number(settled.combat.defenseValue) || 0;
  }
  return settled;
};

/**
 * Открыть слот разыгранной эффектной карты. Карта открыта всем (как карта атаки в бою),
 * а её правила становятся очередью шагов: по шагу на правило, в порядке текста карты.
 * Статусы те же, что у эффектов боя: pending → waiting (ждём решения) → applied | skipped.
 */
export const openEffect = (partyState, { playerId, card } = {}) => {
  partyState.effect = {
    playerId: String(playerId),
    // карта разыграна в этом ходу; цель могут выбрать позже, уже после передачи хода, — срок статуса
    // считается от розыгрыша, а не от клика (иначе «до конца следующего хода» съезжает на ход вперёд)
    openedTurn: Number(partyState.turn?.index) || 0,
    source: cardKey(card),
    card,
    picked: [],
    steps: (card?.rules ?? []).map((rule, index) => ({
      order: index + 1,
      moment: rule.moment,
      title: rule.title ?? null,
      status: 'pending',
    })),
  };
  return partyState;
};

const fighterNameOf = (partyState, fighterId) => {
  for (const player of partyState.players ?? []) {
    const found = [...(player.fighters ?? []), ...(player.lost ?? [])].find(
      fighter => String(fighter.id) === String(fighterId),
    );
    if (found) return String(found.name ?? found.id);
  }
  return String(fighterId);
};

const effectOwnerNameOf = (partyState, playerId) => {
  const player = findPlayer(partyState, playerId);
  const hero = [...(player?.fighters ?? []), ...(player?.lost ?? [])].find(
    fighter => fighter.type === 'hero',
  );
  return String(hero?.name ?? playerLabel(partyState, playerId));
};

/**
 * Прогон правил разыгранной эффектной карты в моменте — шаг за шагом, как очередь эффектов боя.
 * Правило, чьи условия не сошлись, помечается `skipped`; правило, открывшее выбор игрока, — `waiting`,
 * и дальше очередь не идёт, пока игрок не ответит. Слот живёт до конца эффекта. Если правило нанесло
 * урон в показанном всем эффекте, шаг останавливается на паузе: клиент показывает урон и присылает
 * `UI_EFFECT_RESULT`, после чего очередь продолжается.
 */
export const runEffectMoment = (partyState, moment) => {
  const effect = partyState.effect;
  if (!effect?.card) return partyState;

  let state = partyState;
  // шаг, который ждал решения игрока, доигран: выбор сделан, эффект сработал
  for (const step of state.effect.steps ?? []) {
    if (step.status === 'waiting') step.status = 'applied';
  }

  const rules = effect.card.rules ?? [];

  for (let index = 0; index < rules.length; index += 1) {
    const rule = rules[index];
    const step = state.effect?.steps?.[index];
    if (!step || step.status !== 'pending' || rule.moment !== moment) continue;

    if (!ruleMatches(state, rule, { playerId: state.effect.playerId })) {
      step.status = 'skipped';
      continue;
    }

    const health = healthSnapshot(state);
    const windowBefore = state.targeting ?? null;
    const before = fingerprint(state);

    state = runRules(state, [rule], moment, {
      playerId: state.effect.playerId,
      source: cardKey(state.effect.card),
      card: state.effect.card,
      autoPick: autoPickFor(state.effect.card, pickedRulesOf(state.effect.card, [index])),
    });

    const current = state.effect?.steps?.[index] ?? step;
    current.status = stepStatus(state, before);

    const hurt = hurtSince(state, health);
    if (hurt.length > 0) {
      current.hurt = [...(current.hurt ?? []), ...hurt];
      const damage = hurt.reduce((total, entry) => total + (Number(entry.amount) || 0), 0);
      if (damage > 0) current.damage = (Number(current.damage) || 0) + damage;

      if (state.effect?.presented === true) {
        const effectState = state.effect;
        const seq = (Number(effectState.resultSeq) || 0) + 1;
        state.effect = {
          ...effectState,
          resultSeq: seq,
          awaitingResult: true,
          resultReveal: {
            seq,
            playerId: String(effectState.playerId),
            cardTitle: String(effectState.card?.title ?? ''),
            moment,
            step: current.order,
            attacker: effectOwnerNameOf(state, effectState.playerId),
            targets: hurt.map(entry => ({
              name: fighterNameOf(state, entry.fighterId),
              amount: Number(entry.amount) || 0,
            })),
            closeWindow: Boolean(windowBefore) && state.targeting === windowBefore,
          },
        };
        break;
      }
    }

    if (current.status === 'waiting') break;
  }

  return state;
};

/**
 * Показанный всем урон эффекта прочитан: очередь шагов продолжается. Окно, которое ждало выбора,
 * закрываем только если правило его не заменило следующим.
 */
export const resumeEffectResult = partyState => {
  const effect = partyState?.effect;
  if (!effect || effect.awaitingResult !== true) return partyState;

  const reveal = effect.resultReveal ?? {};
  const moment = String(reveal.moment || 'effect');
  const closeWindow = reveal.closeWindow === true;
  const window = partyState.targeting ?? null;
  let state = { ...partyState, effect: { ...effect } };
  delete state.effect.awaitingResult;
  delete state.effect.resultReveal;

  state = runEffectMoment(state, moment);
  if (state.effect?.awaitingResult === true) return state;
  if (closeWindow && window && state.targeting === window) {
    state = closeTargetingWindow(state, window.playerId ?? state.effect?.playerId);
  }
  if (!state.targeting && !state.movement) state.effect = null;
  return state;
};

/**
 * Показанный всем выбор вариантов эффекта дочитан: применяем правила `picked` и закрываем окно.
 * Пауза держится на `effect.awaitingChoice`; её снимает `UI_EFFECT_CHOICE` после чтения. Правила
 * `picked` ещё видят отмеченное окно, поэтому окно закрываем после их прогона и только если оно
 * не заменено следующим выбором того же свойства.
 */
export const resumeEffectChoice = partyState => {
  const effect = partyState?.effect;
  if (!effect || effect.awaitingChoice !== true) return partyState;

  const window = partyState.targeting ?? null;
  const chooser = window?.playerId ?? effect.playerId ?? partyState.turn?.playerId;
  let state = { ...partyState, effect: { ...effect } };
  delete state.effect.awaitingChoice;
  delete state.effect.choiceReveal;

  state = runEffectMoment(state, 'picked');
  if (state.effect?.awaitingResult === true) return state;
  if (window && state.targeting === window && chooser != null) {
    state = closeTargetingWindow(state, chooser);
  }
  if (!state.targeting && !state.movement) state.effect = null;
  return state;
};

/**
 * Доиграть бой до выбора эффекта игрока или до конца.
 *
 * Шаги берём из очереди `combat.effects` (её строит SET_COMBAT на вскрытии): до расчёта чисел идут
 * «немедленно» и «во время боя», после расчёта — «после боя». Момент шага решает, на какой стадии боя
 * он разыгрывается, поэтому эффект «после боя» видит уже готовый итог боя (факт COMBAT).
 * Эффекты, которые ждут решения игрока, остаются со статусом waiting — их доигрывает тот, кто ответил
 * (`SET_COMBAT boost` или `skip`), а этот проход снова вызывается после ответа.
 */
/**
 * Готовит следующий шаг боя для клиентского показа (режим `revealMode`): оценивает условия,
 * молча помечает несработавшие шаги и останавливается на первом сработавшем, не применяя его.
 * Так эффект не запускается раньше строки в окне подсказок; применяет шаг отдельное действие
 * `UI_BATTLE_STEP` после того, как строка показана.
 */
const prepareCombatStep = partyState => {
  let state = partyState;

  for (let guard = 0; guard < MAX_COMBAT_STEPS; guard += 1) {
    const combat = state.combat;
    if (!combat || combat.awaitingReveal === true) return state;
    if (waitingForPlayer(state)) return state;
    if (combat.stage === 'defense') return state;

    const stageMoments = combatMomentsAt(combat.stage);
    const pending = (combat.effects ?? []).find(
      entry => entry.status === 'pending' && stageMoments.includes(entry.moment),
    );
    if (pending) {
      if (combat.cancelled?.[pending.side] === true) {
        pending.status = 'cancelled';
        continue;
      }
      const stepRules = rulesOfStep(combat, pending);
      const matched = stepRules.filter(rule =>
        ruleMatches(state, rule, { playerId: pending.playerId }),
      );
      if (matched.length === 0) {
        pending.status = 'skipped';
        pending.text = stepRules[0]?.text ?? pending.text ?? null;
        continue;
      }
      pending.text = matched[0]?.text ?? pending.text ?? null;
      combat.awaitingStep = {
        key: effectKeyOf(combat.effects, pending),
        order: pending.order,
        side: pending.side,
        moment: pending.moment,
        cardId: pending.cardId,
        text: pending.text,
      };
      return state;
    }

    if (combat.stage === 'reveal') {
      state = SET_COMBAT(state, { op: 'reveal' });
      continue;
    }
    if (combat.stage === 'resolve') {
      state = SET_COMBAT(state, { op: 'resolve' });
      continue;
    }
    return SET_COMBAT(state, { op: 'close' });
  }

  throw new Error(`cards: бой не завершился за ${MAX_COMBAT_STEPS} шагов`);
};

/** Применить подготовленный клиентом шаг и подготовить следующий (или открыть его окно). */
export const stepBattle = partyState => {
  let state = partyState;
  const combat = state.combat;
  if (!combat?.awaitingStep) return state;

  const step = effectByKey(combat.effects, combat.awaitingStep.key);
  combat.awaitingStep = null;
  if (!step || step.status !== 'pending') return prepareCombatStep(state);

  state = runEffectStep(state, step);
  if (waitingForPlayer(state)) return state;
  return prepareCombatStep(state);
};

export const advanceCombat = partyState => {
  let state = partyState;

  for (let step = 0; step < MAX_COMBAT_STEPS; step += 1) {
    const combat = state.combat;
    // выбор карты в паузе закрыт действием: доигрываем правило `picked` его карты, иначе свойство,
    // которое обещало сработать после выбора, молчит («Хрустальный барьер» не поднимал защиту до 4)
    if (combat?.choicePicked) {
      state = runChoicePicked(state);
      continue;
    }
    // пауза: выбор эффекта, окно выбора (вариант, цель, клетка) или черновик перемещения
    if (!combat || waitingForPlayer(state)) return state;
    // карты ещё не открыты клиентом (показ битвы ждёт переворота)
    if (combat.awaitingReveal === true) return state;
    // замена защиты («Амат разрывает»): бой вернулся на шаг выбора защиты — ждём клика защитника,
    // очередь продолжится после него
    if (combat.stage === 'defense') return state;
    // показ битвы по строкам: готовим следующий шаг, а применяет его клиент после строки
    if (combat.revealMode === true) return prepareCombatStep(state);

    const stageMoments = combatMomentsAt(combat.stage);
    const pending = (combat.effects ?? []).find(
      entry => entry.status === 'pending' && stageMoments.includes(entry.moment),
    );
    if (pending) {
      state = runEffectStep(state, pending);
      continue;
    }

    if (combat.stage === 'reveal') {
      state = SET_COMBAT(state, { op: 'reveal' });
      continue;
    }
    if (combat.stage === 'resolve') {
      state = SET_COMBAT(state, { op: 'resolve' });
      continue;
    }

    return SET_COMBAT(state, { op: 'close' });
  }

  throw new Error(`cards: бой не завершился за ${MAX_COMBAT_STEPS} шагов`);
};

/**
 * Довести слот эффекта до конца. Окно эффекта может закрыться **само**: шаги перемещения исчерпаны
 * (`closeExhaustedMovement` в `shared/actions/movement.js`), и тогда слот остаётся висеть с шагом
 * `waiting`, а очередь не доиграна. Пока слот висит, действие не может закончиться (жизненный цикл
 * действия, `shared/helpers/turn.js`), поэтому каждый шаг движка сначала доигрывает эффект, а слот
 * снимает, когда шагов больше нет.
 *
 * `picked`-шаг без открытого окна — тупик: окно уже не откроется, а слот будет держать действие и
 * предлагать следующий ход без действий. Такой хвост снимаем вместе со слотом.
 */
export const flushEffect = partyState => {
  let state = partyState;
  if (!state?.effect) return state;
  if (state.effect.awaitingReveal === true) return state;
  if (state.effect.awaitingResult === true) return state;
  if (state.combat || state.movement || state.targeting) return state;

  const openSteps = () =>
    (state.effect?.steps ?? []).some(
      step => step?.status === 'pending' || step?.status === 'waiting',
    );

  if (openSteps()) state = runEffectMoment(state, 'effect');
  if (!state.targeting && !state.movement) state.effect = null;
  return state;
};

export default advanceCombat;
