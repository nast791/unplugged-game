import { SET_CARDS } from '#shared/actions/cards.js';
import { SET_COMBAT } from '#shared/actions/combat.js';
import { SET_MOVEMENT } from '#shared/actions/movement.js';
import { SET_TARGETING } from '#shared/actions/targeting.js';
import { effectBrings, openEffect, pickedLabelsOf, runEffectMoment } from '#shared/cards/run.js';
import { HINTS } from '#shared/constants/hints.js';
import { findPlayer, playerGender, playerLabel } from '#shared/helpers/base.js';
import { cardKey, hasFighterForCard, isAttackCard, isEffectCard } from '#shared/helpers/cards.js';
import { attackCandidates, attackRejection } from '#shared/helpers/combat.js';
import { addStat, noteCardPlayed } from '#shared/helpers/stats.js';
import { windowComplete, windowCount, windowPicked, windowReady } from '#shared/helpers/targeting.js';
import {
  endGameIfFinished,
  handCardIds,
  handCards,
  hasAction,
  hasActions,
  isActivePlayer,
  isTargetingMine,
  openAction,
  remainingActions,
  targetingCandidates,
} from '#shared/helpers/turn.js';
import { runSkillMoment } from '#shared/skills/run.js';

/**
 * Предлагается ли карта эффектом: **розыгрыш должен хоть что-нибудь изменить** (`effectBrings`).
 * Свойство, которое сейчас не срабатывает («Плач по Амат», пока Амат жива) или собирает пустое окно
 * («Ожог» без бойца в шаге), действием не предлагается — карта остаётся топливом: её
 * сбрасывают ради усиления. Негатив считается изменением: добор из пустой колоды отнимает здоровье,
 * и карта играется.
 */
const offersAsEffect = (partyState, playerId, card) => effectBrings(partyState, playerId, card);

const hiddenControls = () => ({
  ok: { visible: false, enabled: false, label: null },
  back: { visible: false, enabled: false, label: null },
});

/** Окно вариантов свойства, открытое этому игроку: клик по варианту только отмечает выбор. */
const optionWindowOf = (partyState, playerId) =>
  isTargetingMine(partyState, playerId) && partyState.targeting?.kind === 'options'
    ? partyState.targeting
    : null;

/** Окно выбора, от которого можно отказаться («вы можете»): общая кнопка его закрывает. */
const optionalWindowOf = (partyState, playerId) =>
  isTargetingMine(partyState, playerId) && partyState.targeting?.required !== true
    ? partyState.targeting
    : null;

/**
 * Отказ от необязательного окна (способность или свойство вида «вы можете»): окно закрывается,
 * шаг разыгранной эффектной карты помечается отказом, слот освобождается.
 */
export const declineTargetingWindow = (partyState, playerId) => {
  let state = SET_TARGETING(partyState, { op: 'close', playerId });

  if (state.effect) {
    for (const step of state.effect.steps ?? []) {
      if (step.status === 'waiting') step.status = 'declined';
    }
    state.effect = null;
  }

  return endGameIfFinished(state);
};

/** Карты руки, которыми сейчас можно объявить атаку. */
const playableAttackCardIds = (partyState, playerId) =>
  handCards(partyState, playerId)
    .filter(isAttackCard)
    .filter(card => attackCandidates(partyState, playerId, card).length > 0)
    .map(cardKey);

/**
 * Эффектные карты, которые можно разыграть как действие: их правила в моменте `effect` уже написаны,
 * привязанный боец на поле — и **розыгрыш что-то изменит**. Карта, у которой не происходит ничего,
 * действием не предлагается: она стоит действия и не делает ничего.
 */
const playableEffectCardIds = (partyState, playerId) =>
  handCards(partyState, playerId)
    .filter(isEffectCard)
    .filter(card => card.rules?.some(rule => rule.moment === 'effect'))
    .filter(card => hasFighterForCard(partyState, playerId, card))
    .filter(card => offersAsEffect(partyState, playerId, card))
    .map(cardKey);

/** Играбельные карты руки: атака и эффект. */
const playableCardIds = (partyState, playerId) => [
  ...playableAttackCardIds(partyState, playerId),
  ...playableEffectCardIds(partyState, playerId),
];

/** Окно выбора цели открыто этим игроком и его обязательно закрыть (эффект уже разыгранной карты). */
const requiredTargetingOf = (partyState, playerId) =>
  isTargetingMine(partyState, playerId) && partyState.targeting.required === true;

/** Способность игрока, если окно выбора открыто именно ею (а не картой). */
const skillWindowOf = (partyState, playerId) => {
  const targeting = partyState.targeting;
  const skill = findPlayer(partyState, playerId)?.skill;
  if (!targeting || !skill) return null;
  if (String(targeting.playerId) !== String(playerId)) return null;
  if (String(targeting.source) !== String(skill.id)) return null;
  return skill;
};

/** Колода объявила перемещение — окно способности начала хода считается пропущенным. */
const closeSkillWindow = (partyState, playerId) =>
  skillWindowOf(partyState, playerId)
    ? SET_TARGETING(partyState, { op: 'close', playerId })
    : partyState;

/** Подпись общей кнопки: у окна способности она называет то, что игрок завершает, у свойства — эффект. */
const declineLabel = (partyState, playerId) =>
  skillWindowOf(partyState, playerId) ? 'Завершить умение' : 'Закончить эффект';

/** Пока разыгранная карта ждёт цель или анимацию, объявлять новое действие нельзя — эффект уже оплачен. */
const requireNoPendingEffect = (partyState, playerId) => {
  if (partyState.effect?.awaitingReveal === true) {
    throw new Error('PICK: сначала доиграйте разыгранную карту');
  }
  if (partyState.effect?.awaitingResult === true) {
    throw new Error('PICK: сначала дочитайте результат эффекта');
  }
  if (requiredTargetingOf(partyState, playerId)) {
    throw new Error('PICK: сначала выберите цель разыгранной карты');
  }
};

/**
 * Умение в работе — карты руки закрыты (решение владельца, m00194): пока окно способности открыто,
 * действие принадлежит ей, и клик по карте его не подменяет. Ни одно окно способности руки не
 * спрашивает (бойцов, клетки и варианты), поэтому здесь исключений нет.
 */
const requireNoSkillWindow = (partyState, playerId) => {
  if (skillWindowOf(partyState, playerId)) {
    throw new Error('PICK: сначала завершите умение героя');
  }
};

/** Клик по колоде = объявленное перемещение: −1 действие по завершении, добор 1 или истощение. */
const startMovement = (partyState, playerId) => {
  requireNoPendingEffect(partyState, playerId);

  const state = openAction(closeSkillWindow(partyState, playerId), {
    playerId,
    kind: 'movement',
  });
  addStat(findPlayer(state, playerId), 'maneuvers', 1);
  SET_MOVEMENT(state, { op: 'open', playerId });

  // пустая колода сама бьёт своих бойцов истощением — это правило действия SET_CARDS
  SET_CARDS(state, { playerId, op: 'draw', count: 1, maneuver: true });
  // истощение могло добить героя: партия заканчивается сразу, а не в конце хода мёртвого
  return endGameIfFinished(state);
};

/** Клик по карте атаки = объявление боя: карта в закрытую, единица действия — по завершении боя. */
const startAttack = (partyState, playerId, cardId) => {
  requireNoPendingEffect(partyState, playerId);
  requireNoSkillWindow(partyState, playerId);

  const reason = attackRejection(partyState, playerId, cardId);
  if (reason) throw new Error(`PICK: ${reason}`);

  const state = openAction(partyState, { playerId, kind: 'attack' });
  return SET_COMBAT(state, { op: 'open', playerId, cardId });
};

/**
 * Клик по эффектной карте = действие: −1 действие, карта открыто уходит в сброс и в слот `state.effect`,
 * её правила идут шаг за шагом (момент `effect`), а очередь шагов видна всем — как очередь эффектов боя.
 * Если правило открыло обязательное окно выбора, слот живёт до отметки цели, иначе эффект закончен сразу.
 * С `reveal: true` (клиент с анимацией) правила ждут действия `UI_EFFECT_REVEAL` после показа карты.
 */
const startEffectCard = (partyState, playerId, cardId, reveal = false) => {
  requireNoPendingEffect(partyState, playerId);
  requireNoSkillWindow(partyState, playerId);

  const card = handCards(partyState, playerId).find(entry => cardKey(entry) === String(cardId));
  if (!card) throw new Error(`PICK: карты "${cardId}" нет в руке`);
  if (!isEffectCard(card)) throw new Error(`PICK: карта "${cardId}" не эффект`);
  if (!hasFighterForCard(partyState, playerId, card)) {
    throw new Error(`PICK: карта "${cardId}" привязана к бойцу, которого нет на поле`);
  }
  if (!card.rules?.some(rule => rule.moment === 'effect')) {
    throw new Error(`PICK: у карты "${cardId}" не описан розыгрыш`);
  }

  let state = openAction(partyState, { playerId, kind: 'effect' });
  noteCardPlayed(findPlayer(state, playerId), card);
  SET_CARDS(state, {
    playerId,
    op: 'move',
    from: 'hand',
    to: 'discard',
    cardIds: [cardId],
  });

  openEffect(state, { playerId, card });
  // карта была показана клиенту: выбор вариантов после неё тоже показываем всем с паузой на чтение
  state.effect.presented = reveal === true;
  state.effectReveal = {
    seq: (Number(state.effectReveal?.seq) || 0) + 1,
    playerId: String(playerId),
    card,
    awaiting: reveal === true,
  };
  // Эффект в браузере сначала показывает карту: правила идут отдельным действием после анимации.
  if (reveal === true) {
    state.effect.awaitingReveal = true;
    return state;
  }
  state = runEffectMoment(state, 'effect');
  if (!state.targeting && !state.movement) state.effect = null;

  return state;
};

/** Кандидаты выбора цели: бойцы — для подсветки бойцов, клетки — для подсветки клеток. */
const targetingCells = (partyState, playerId) =>
  isTargetingMine(partyState, playerId) && partyState.targeting.kind === 'cells'
    ? (partyState.targeting.candidates ?? []).map(entry => String(entry.cellId))
    : [];

const targetingFighters = (partyState, playerId) =>
  partyState.targeting?.kind === 'cells' ? [] : targetingCandidates(partyState, playerId);

/** Кого окно клеток двигает/ставит: его фишку доска подсвечивает рядом с клетками. */
const targetingMover = (partyState, playerId) =>
  isTargetingMine(partyState, playerId) && partyState.targeting.kind === 'cells'
    ? (partyState.targeting.moverFighterId ?? null)
    : null;

/** Отмеченные цели окна: клиент обводит их рамкой активности — видно, что именно применит общая кнопка. */
const pickedFighters = (partyState, playerId) =>
  isTargetingMine(partyState, playerId) &&
  partyState.targeting.kind !== 'cells' &&
  partyState.targeting.kind !== 'options'
    ? windowPicked(partyState.targeting)
    : [];

/**
 * Цель отмечена: правила момента `picked` берём у того, чей это выбор — способности или разыгранной карты,
 * дальше окно закрывает движок, а слот разыгранной карты освобождается.
 */
const pickTarget = (partyState, playerId, pick) => {
  const state = SET_TARGETING(partyState, {
    op: 'pick',
    playerId,
    ...pick,
  });

  // окно вариантов свойства клик только отмечает: применяет выбор общая кнопка (`ok.onPress`)
  if (state.targeting?.kind === 'options') return state;
  // окно-переключатель (способности Ифрита и Анубиса) клик только отмечает или снимает: применяет кнопка
  if (state.targeting?.toggle === true) return state;
  // окно на несколько целей собирается по отметке за клик: правила `picked` разыгрывает та же кнопка
  if (windowCount(state.targeting) > 1) return state;

  return closePickedWindow(state, playerId);
};

/**
 * Закрыть окно, чья отметка уже разыграна: правила `picked`, закрытие окна, освобождение слота карты.
 *
 * Правило `picked` может открыть **следующее** окно того же свойства (двухшаговый выбор: боец, потом
 * клетка). Тогда закрывать нечего: окно уже заменено новым, и `picked` старого не должен его снести —
 * сравниваем ссылку на окно, которое закрывали, а не просто наличие `targeting`.
 */
const closePickedWindow = (partyState, playerId) => {
  const window = partyState.targeting ?? null;
  const source = window?.source ?? null;
  const skill = findPlayer(partyState, playerId)?.skill;
  const bySkill = source != null && skill != null && String(source) === String(skill.id);

  let state = bySkill
    ? runSkillMoment(partyState, playerId, 'picked')
    : runEffectMoment(partyState, 'picked');

  if (state.effect?.awaitingResult === true) return state;
  if (state.targeting === window) state = SET_TARGETING(state, { op: 'close', playerId });
  if (!state.targeting && !state.movement) state.effect = null;

  return state;
};

/** Окно вариантов свойства, отмеченное игроком: отметку подтверждает общая кнопка. */
const pickedOptionOf = (partyState, playerId) => {
  const window = optionWindowOf(partyState, playerId);
  return window && windowReady(window) ? window : null;
};

/** Вариант разыгранной эффектной карты, готовый к подтверждению: его выбор показываем всем. */
const effectOptionWindowOf = (partyState, playerId) => {
  const window = pickedOptionOf(partyState, playerId);
  if (!window || !partyState.effect) return null;
  return String(window.source ?? '') === String(partyState.effect.source ?? '') ? window : null;
};

/**
 * Окно цели (бойцы и клетки), чей выбор готов: общая кнопка разыгрывает правила `picked`.
 * У окна на несколько целей выбор готов, когда набран весь набор, — а у необязательного раньше срока.
 */
const pickedTargetWindow = (partyState, playerId) => {
  if (!isTargetingMine(partyState, playerId)) return null;
  const window = partyState.targeting;
  if (window.kind === 'options') return null;
  return windowReady(window) ? window : null;
};

/**
 * Окно выбора, которое игрок отвечает **не в свой ход** (решение владельца, «Девять жизней» Евы):
 * гибель в чужую атаку открывает окно возврата, когда бой и действие уже закончились, а ход ещё
 * у противника. Такое окно держит фазу активной и здесь — иначе оно висело бы без фазы (`waiting`),
 * и клик по клетке отклонялся бы. Объявить действие в чужой ход фаза всё равно не даёт: у такого
 * игрока нет ни колоды, ни руки, ни кнопки отказа, а клик принимается только по окну.
 */
const answersForeignWindow = (partyState, playerId) =>
  !isActivePlayer(partyState, playerId) && isTargetingMine(partyState, playerId);

/** Клики, которыми отвечают на окно выбора: боец, клетка, вариант свойства. */
const WINDOW_PICK_KINDS = ['fighter', 'cell', 'option'];

export default {
  name: 'choose',

  hints: {
    // выбор вариантов эффекта показан всем на паузе: имя того, кто выбирал, и его выбор
    effectChoice: {
      active: partyState => partyState.effect?.awaitingChoice === true,
      text: partyState => {
        const reveal = partyState.effect?.choiceReveal;
        return HINTS.choose.effectChoice({
          name: playerLabel(partyState, reveal?.playerId ?? partyState.effect?.playerId),
          gender: playerGender(partyState, reveal?.playerId ?? partyState.effect?.playerId),
          choices: reveal?.picked ?? [],
        });
      },
    },
    effectDamage: {
      active: partyState => partyState.effect?.awaitingResult === true,
      text: partyState => {
        const reveal = partyState.effect?.resultReveal;
        return HINTS.choose.effectDamage({
          name: reveal?.attacker ?? '',
          gender: playerGender(partyState, reveal?.playerId ?? partyState.effect?.playerId),
          targets: reveal?.targets ?? [],
        });
      },
    },
    skillWindow: {
      active: (partyState, playerId) => Boolean(skillWindowOf(partyState, playerId)),
      text: (partyState, playerId) => {
        const skill = skillWindowOf(partyState, playerId);
        const window = skill ? partyState.targeting : null;
        return HINTS.choose.skillWindow({
          text: skill?.text,
          toggle: window?.toggle === true,
          picked: windowPicked(window).length,
          required: window?.required === true,
        });
      },
    },
    pickTarget: {
      active: (partyState, playerId) => isTargetingMine(partyState, playerId),
      text: partyState =>
        HINTS.choose.pickTarget({
          cells: partyState.targeting?.kind === 'cells',
          count: windowCount(partyState.targeting),
          picked: windowPicked(partyState.targeting).length,
          // необязательное окно («можете …») говорит об этом словами: иначе «выберите» читается
          // как приказ, и игрок тратит карту или жизнь против своей воли
          required: partyState.targeting?.required === true,
        }),
    },
    chooseAction: {
      active: () => true,
      text: HINTS.choose.chooseAction,
    },
  },

  /**
   * Ход активен, пока есть действия и не идёт объявленное действие. Исключение — открытое окно выбора:
   * эффектная карта могла потратить последнее действие, но её окно (цель, вариант, перемещение) всё равно
   * нужно закрыть, поэтому такое окно держит фазу активной даже с нулём действий.
   */
  active: (partyState, playerId) =>
    !hasAction(partyState) &&
    (answersForeignWindow(partyState, playerId) ||
      (isActivePlayer(partyState, playerId) &&
        (hasActions(partyState) ||
          isTargetingMine(partyState, playerId) ||
          Boolean(partyState.effect)))),

  ui(partyState, playerId) {
    // своё окно в чужой ход: доступен только выбор цели — ни колоды, ни руки, ни объявления действий
    const foreign = answersForeignWindow(partyState, playerId);
    const held =
      partyState.effect?.awaitingChoice === true || partyState.effect?.awaitingResult === true;
    // умение в работе: действие принадлежит ему, карты руки ждут (решение владельца, m00194)
    const playable =
      held || foreign || skillWindowOf(partyState, playerId)
        ? []
        : playableCardIds(partyState, playerId);
    const targets = held ? [] : targetingFighters(partyState, playerId);
    const optional = held ? null : optionalWindowOf(partyState, playerId);
    const picked = !held && Boolean(pickedOptionOf(partyState, playerId));
    const pickedTargets = !held && Boolean(pickedTargetWindow(partyState, playerId));

    // кнопка нужна и там, где от окна можно отказаться, и там, где отметка ждёт подтверждения:
    // готовый выбор (у окна на несколько целей — весь набор) делает кнопку доступной
    const finishable = !held && (Boolean(optional) || picked || pickedTargets);

    return {
      deck: { clickable: !held && !foreign && remainingActions(partyState) > 0 },
      highlightedCellIds: held ? [] : targetingCells(partyState, playerId),
      highlightedFighterIds: targets,
      moverFighterId: held ? null : targetingMover(partyState, playerId),
      // отмеченные цели окна: доска обводит их рамкой активности, как выбранного бойца
      pickedFighterIds: held ? [] : pickedFighters(partyState, playerId),
      // окно цели с бойцами: клик по бойцу уходит в движок, остальное — выбор для хода
      pickFighters: targets.length > 0,
      pickComplete: !held && windowComplete(partyState.targeting),
      playableCardIds: playable,
      disabledCardIds: foreign
        ? []
        : handCardIds(partyState, playerId).filter(cardId => !playable.includes(cardId)),
      controls: finishable
        ? {
            ok: {
              visible: true,
              enabled: true,
              label: declineLabel(partyState, playerId),
            },
            back: { visible: false, enabled: false, label: null },
          }
        : hiddenControls(),
    };
  },

  ok: {
    label: 'Закончить эффект',
    enabled: (partyState, playerId) =>
      partyState.effect?.awaitingChoice !== true &&
      Boolean(
        optionalWindowOf(partyState, playerId) ||
        pickedOptionOf(partyState, playerId) ||
        pickedTargetWindow(partyState, playerId),
      ),
    /**
     * Общая кнопка окна: готовый выбор она подтверждает (правила `picked` применяют выбор),
     * окно без отметки — закрывает отказом (необязательное свойство или способность).
     */
    onPress: (partyState, action) => {
      const playerId = action.playerId;
      if (partyState.effect?.awaitingChoice === true) {
        throw new Error('UI_OK: выбор эффекта уже сделан — его показывают игрокам');
      }
      if (partyState.effect?.awaitingResult === true) {
        throw new Error('UI_OK: сначала дочитайте результат эффекта');
      }
      // показ карты клиенту: выбор варианта сначала показываем всем, правила применит UI_EFFECT_CHOICE
      const effectWindow = effectOptionWindowOf(partyState, playerId);
      if (effectWindow && partyState.effect?.presented === true) {
        const state = { ...partyState, effect: { ...partyState.effect } };
        state.effect.awaitingChoice = true;
        state.effect.choiceReveal = {
          seq: Number(partyState.effectReveal?.seq) || 0,
          playerId: String(playerId),
          cardTitle: String(state.effect.card?.title ?? ''),
          picked: pickedLabelsOf(effectWindow, state.effect.card),
          awaiting: true,
        };
        return state;
      }
      if (pickedOptionOf(partyState, playerId) || pickedTargetWindow(partyState, playerId)) {
        return endGameIfFinished(closePickedWindow(partyState, playerId));
      }
      if (optionWindowOf(partyState, playerId)?.required === true) {
        throw new Error('UI_OK: обязательное свойство карты закрывается только выбором варианта');
      }
      const window = isTargetingMine(partyState, playerId) ? partyState.targeting : null;
      if (window?.required === true) {
        throw new Error(
          windowCount(window) > 1
            ? 'UI_OK: обязательное окно выбора целей закрывается только полным набором целей'
            : 'UI_OK: обязательное окно выбора цели закрывается только выбором цели',
        );
      }
      return declineTargetingWindow(partyState, playerId);
    },
  },

  moves: {
    PICK: (partyState, action) => {
      if (partyState.effect?.awaitingChoice === true) {
        throw new Error('PICK: сначала дочитайте выбор эффекта');
      }
      if (partyState.effect?.awaitingResult === true) {
        throw new Error('PICK: сначала дочитайте результат эффекта');
      }
      if (
        answersForeignWindow(partyState, action.playerId) &&
        !WINDOW_PICK_KINDS.includes(action.kind)
      ) {
        throw new Error(
          `PICK: в чужой ход доступен только выбор цели открытого окна (пришло "${action.kind}")`,
        );
      }
      if (action.kind === 'deck') {
        return startMovement(partyState, action.playerId);
      }
      if (action.kind === 'card') {
        const card = handCards(partyState, action.playerId).find(
          entry => cardKey(entry) === String(action.id),
        );
        return card && isEffectCard(card)
          ? startEffectCard(partyState, action.playerId, action.id, action.reveal === true)
          : startAttack(partyState, action.playerId, action.id);
      }
      if (action.kind === 'fighter') {
        if (!isTargetingMine(partyState, action.playerId)) {
          throw new Error('PICK: сейчас выбирать некого');
        }
        return pickTarget(partyState, action.playerId, { fighterId: action.id });
      }
      if (action.kind === 'cell') {
        if (!isTargetingMine(partyState, action.playerId)) {
          throw new Error('PICK: сейчас выбирать некого');
        }
        return pickTarget(partyState, action.playerId, { cellId: action.id });
      }
      if (action.kind === 'option') {
        if (!isTargetingMine(partyState, action.playerId)) {
          throw new Error('PICK: сейчас выбирать некого');
        }
        return pickTarget(partyState, action.playerId, { optionId: action.id });
      }
      throw new Error(
        `PICK: в фазе объявления доступны колода, карта из руки, боец, клетка и вариант свойства (пришло "${action.kind}")`,
      );
    },
  },
};

/*
 Фаза choose: объявление действия активным игроком.

 1. Активна, когда ход мой, есть действия и не идёт объявленное действие (перемещение или бой).
    Лимит руки здесь НЕ проверяется: перебор разбирает фаза handLimit в конце хода, иначе игрок с семью
    картами после добора терял бы возможность ходить. Открытый выбор цели объявить действие не мешает —
    так способность пропускается началом другого действия.
 2. Клик по колоде — объявление перемещения: −1 действие, открывается черновик перемещения
    (SET_MOVEMENT open), затем добор 1 карты; при пустой колоде вместо добора все свои бойцы на поле
    (герой и помощники) получают rules.exhaustionDamage, а перемещение всё равно доступно. Если истощение
    добило героя, партия завершается сразу (`endGameIfFinished`).
 3. Клик по карте attack|hybrid, которой хоть кто-то из своих бойцов достаёт врага, — объявление боя:
    −1 действие и SET_COMBAT open (карта уходит из руки в закрытую). Карты, которыми никто не достаёт,
    и карты других типов отдаются в ui как disabledCardIds.
 3a. Клик по эффектной карте (type effect, с правилами момента effect) — действие: −1 действие, карта
    уходит в сброс и в открытый слот state.effect, а её правила идут шаг за шагом — очередь шагов
    (state.effect.steps) устроена как очередь эффектов боя: pending → waiting → applied | skipped.
    Если правило открыло обязательное окно выбора (SET_TARGETING required), слот живёт до отметки цели
    в момент picked, иначе эффект заканчивается сразу. Пока такое окно открыто, другое действие объявить
    нельзя (эффект оплачен), а цель разбирается по source окна: правила способности или правила карты.
    У окна вариантов свойства (kind: 'options') клик по варианту только **отмечает** его: правила момента
    picked применяет общая кнопка (`UI_OK`) — один и тот же путь для всех окон свойства, и в бою тоже
    (shared/phases/defense.js §5a).
 4. Способность героя: правила скилла прогоняют входы хуков — turnStart (начало хода) и turnEnd (конец
    хода). Если правило открыло окно выбора цели, кандидаты подсвечены, а сверху висит текст способности
    (hint skillWindow). Обычное окно: клик по подсвеченному бойцу отмечает цель (SET_TARGETING pick),
    движок прогоняет момент picked и сам закрывает окно. Окно-переключатель (`SET_TARGETING toggle`,
    «Пламя преисподней» Ифрита, «Взвешивание сердца» Анубиса): клик только
    отмечает цель или снимает отметку, момент picked разыгрывает общая кнопка, а `auto` рядом с `toggle`
    применяет безальтернативный выбор сам. У необязательного окна без отметки кнопка пропускает
    способность, обязательное (Анубис с несколькими целями) закрывается только выбором. Списка вариантов окну не нужно: «Серебряные башмачки» Дороти
    подсвечивают Дороти и Тото, клик по любому меняет их местами, а выбор здесь симметричный.
 5. Способность необязательна и живёт до своего конца: клик по колоде закрывает её окно (правило
    с моментом turnStart больше не сработает, потому что вход в хук был один), а карты руки под окном
    **заблокированы** — умение в работе, действие принадлежит ему (решение владельца, m00194). Завершает
    способность общая кнопка: у окна способности она подписана «Завершить умение», у необязательного окна
    свойства — «Закончить эффект». Вопросов «да или нет» интерфейс не задаёт: подсказка сверху,
    подсвеченные цели и кнопка.
 6. Ход нельзя закрыть, пока в работе любой момент (перемещение, бой, выбор цели) — это держит turn.body,
    а окно способности конца хода держит turnEnd.body.
 7. Кнопки «закончить ход» в фазе нет: в хуке turn закончить ход можно только отходив действия,
    в turnEnd общая кнопка лишь отказывается от окна способности.
 */
