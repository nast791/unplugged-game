import { nextTick } from 'vue';
import { runUi } from '#shared/core.js';
import { HINTS } from '#shared/constants/hints.js';
import { cardBonus, cardKey, isEffectCard } from '#shared/helpers/cards.js';
import {
  fighterClickIntent,
  fighterPickExpected,
  fighterSelectExpected,
} from '#shared/helpers/ui.js';
import { battleResultShown, battleResultSummary } from '~/composables/battle/useBattleGate.js';
import {
  battleRevealActive,
  battleRevealMounted,
} from '~/composables/battle/useBattleRevealGate.js';
import { useGameView } from '~/composables/game/useGameView.js';
import {
  effectRevealMounted,
  effectRevealShown,
  waitForEffectReveal,
} from '~/composables/game/useEffectReveal.js';
import { useProfile } from '~/composables/profile/useProfile.js';
import { playerLabel, useGameHelpers } from './useGameHelpers.js';

export const timeoutLosers = ({ placement = false, players = [], actorId = null } = {}) => {
  const humans = (players ?? []).filter(
    player => String(player?.control ?? 'human') === 'human' && player?.resigned !== true,
  );

  if (placement) {
    return humans.filter(player => player.placementReady !== true).map(player => String(player.id));
  }

  if (actorId == null) return [];
  return humans
    .filter(player => String(player.id) === String(actorId))
    .map(player => String(player.id));
};

export const placementActor = (players = []) => {
  const waiting = (players ?? [])
    .filter(
      player =>
        String(player?.control ?? 'human') === 'human' &&
        player?.resigned !== true &&
        player?.placementReady !== true,
    )
    .sort((left, right) => (Number(left?.order) || 0) - (Number(right?.order) || 0));
  return waiting.length ? String(waiting[0].id) : null;
};

export const handoverTarget = ({
  placement = false,
  seating = '',
  players = [],
  actingId = null,
  viewerId = null,
  battleResult = false,
} = {}) => {
  if (String(seating ?? '') !== 'local') return null;
  // Итог битвы на экране: следующий игрок садится только после «Закрыть» (m00001)
  if (battleResult === true) return null;

  const humans = (players ?? []).filter(player => String(player?.control ?? 'human') === 'human');
  if (humans.length < 2) return null;

  const target = placement ? placementActor(humans) : actingId;
  if (target == null) return null;
  if (!humans.some(player => String(player.id) === String(target))) return null;
  return String(target) === String(viewerId ?? '') ? null : String(target);
};

/**
 * Кто сейчас действует: открытое окно (защита, карта боя, выбор цели) важнее хода,
 * а конец хода с окном способности («Серебряные башмачки») ждёт клика хозяина хода.
 */
/** Нужен ли показ битвы перед эффектами: ответ защитника без открытых окон и со смонтированным показом. */
export const defenseRevealNeeded = ({
  mounted = false,
  combat = null,
  targeting = false,
  movement = false,
} = {}) =>
  mounted === true &&
  combat?.stage === 'defense' &&
  !targeting &&
  !movement &&
  !combat?.choice;

/** Пауза выбора эффекта: держим её, пока `awaitingChoice` есть хотя бы в одном из состояний. */
export const effectChoiceHeld = ({ hostState = null, view = null } = {}) =>
  hostState?.effect?.awaitingChoice === true || view?.effect?.awaitingChoice === true;

/** Пауза показа урона эффекта: держим её, пока `awaitingResult` есть в одном из состояний. */
export const effectResultHeld = ({ hostState = null, view = null } = {}) =>
  hostState?.effect?.awaitingResult === true || view?.effect?.awaitingResult === true;

export const actingPlayerOf = view => {
  if (!view) return null;
  if (view.phase === 'gameEnd') return null;
  if (view.combat?.choice?.playerId != null) return view.combat.choice.playerId;
  if (view.combat?.stage === 'defense') return view.combat.defenderPlayerId ?? null;
  if (view.targeting?.playerId != null) return view.targeting.playerId;
  return view.currentPlayer ?? null;
};

export const useGameSession = () => {
  const {
    view,
    hostState,
    gameId,
    playerId,
    sendAction,
    refresh,
    steps,
    selectedFighterId,
    movementReplay,
    stepStatusReveal,
  } = useGameView();

  const {
    you,
    currentPlayerId,
    currentPlayer,
    players,
    isMyTurn,
    turn,
    phase,
    actionsLeft,
    actionsTotal,
    actionsBonus,
    winner,
    isGameOver,
    me,
  } = useGameHelpers();

  const { nick } = useProfile();

  const pending = ref(false);
  const message = ref('');
  const selectedNumHeroId = ref(null);

  const isPlacement = computed(() => phase.value === 'gameStart');

  const combat = computed(() => view.value?.combat ?? null);
  const movement = computed(() => view.value?.movement ?? null);
  const targeting = computed(() => view.value?.targeting ?? null);
  const lastCombat = computed(() => view.value?.lastCombat ?? null);
  const lastSkill = computed(() => view.value?.lastSkill ?? null);
  const effectReveal = computed(() => view.value?.effectReveal ?? null);
  const discardReveal = computed(() => view.value?.discardReveal ?? null);
  // выбор вариантов эффекта показан всем на паузе: окна выбора и кнопки действия ждут чтения.
  // Считаем по обоим состояниям: после UI_EFFECT_CHOICE локальный hostState уже без паузы,
  // а view ещё какое-то время держит старое окно — иначе оно успевает открыться повторно.
  const effectChoiceAwaiting = computed(() =>
    effectChoiceHeld({ hostState: hostState.value, view: view.value }),
  );
  const effectResultAwaiting = computed(() =>
    effectResultHeld({ hostState: hostState.value, view: view.value }),
  );
  // итог битвы ещё не закрыт окном: ход держится за атакующим, пока не нажали «Закрыть»
  const awaitingBattleClose = computed(() => view.value?.awaitingBattleClose ?? null);

  const battleRoles = computed(() => {
    // Пока окно итога не закрыто, combat уже снят, но роли должны жить до «Закрыть».
    const current =
      combat.value ??
      (awaitingBattleClose.value ? (lastCombat.value ?? awaitingBattleClose.value) : null);
    const key = value => (value == null ? null : String(value));
    return {
      attackerPlayerId: key(current?.attackerPlayerId),
      defenderPlayerId: key(current?.defenderPlayerId),
      attackerFighterId: key(current?.attackerFighterId),
      defenderFighterId: key(current?.targetFighterId),
    };
  });

  const isBattleParticipant = id => {
    const roles = battleRoles.value;
    if (id == null) return false;
    return String(id) === roles.attackerPlayerId || String(id) === roles.defenderPlayerId;
  };

  const inBattle = computed(() => isBattleParticipant(you.value));

  const windowSource = computed(
    () => targeting.value?.source ?? combat.value?.choice?.source ?? movement.value?.source ?? null,
  );

  // Окно открыл сам герой (skill.id), а не карта: так доска отличает подсветку умения от подсветки фазы.
  const skillWindow = computed(() => {
    const source = windowSource.value;
    if (source == null) return false;
    const key = String(source);
    return (players.value ?? []).some(player => String(player?.skill?.id ?? '') === key);
  });

  const askingCard = computed(() => {
    const source = windowSource.value;
    if (source == null) return null;

    const key = String(source);
    const own = [
      combat.value?.attackCard,
      combat.value?.defenseCard,
      ...(me.value?.hand ?? []),
    ].find(card => card && cardKey(card) === key);
    if (own) return own;

    for (const player of players.value ?? []) {
      const found = (player.discard ?? []).find(card => cardKey(card) === key);
      if (found) return found;
    }
    return null;
  });

  const ui = computed(() => {
    const state = hostState.value;
    if (state && you.value) {
      return runUi(state, you.value, {
        selectedFighterId: selectedFighterId.value,
      });
    }
    return view.value?.ui ?? null;
  });

  // боец, которого окно эффекта двигает/ставит само (единственный в окне): его фишку и клетки
  // доска подсвечивает сразу, а закрытие окна (в том числе отказ от эффекта) снимает подсветку
  const moverFighterId = computed(() => {
    const id = ui.value?.moverFighterId;
    return id == null ? null : String(id);
  });

  // Фаза `handLimit`: рука сверх лимита держит ход, пока не сбросят лишние карты. Окно руки
  // открывается по этому признаку само и копит выбор до «Подтвердить»; рука на экране в это время
  // не кликается (`shared/phases/handLimit.js`).
  const handLimitPick = computed(() => String(ui.value?.phase ?? '') === 'handLimit');
  const handLimitDiscardCount = computed(() => Number(ui.value?.mustDiscard) || 0);

  const hint = computed(() => {
    if (battleResultShown().value) {
      return HINTS.client.battleResult({ summary: battleResultSummary().value });
    }
    if (optionHint.value) return optionHint.value;
    return ui.value?.hint || message.value || '';
  });
  const highlightedCellIds = computed(() => (ui.value?.highlightedCellIds ?? []).map(String));
  const highlightedFighterIds = computed(() => (ui.value?.highlightedFighterIds ?? []).map(String));
  const pickedFighterIds = computed(() => (ui.value?.pickedFighterIds ?? []).map(String));
  const pickComplete = computed(() => ui.value?.pickComplete === true);
  const framedFighterIds = computed(() => (ui.value?.framedFighterIds ?? []).map(String));
  const playableCardIds = computed(() => (ui.value?.playableCardIds ?? []).map(String));
  const disabledCardIds = computed(() => (ui.value?.disabledCardIds ?? []).map(String));
  const deckClickable = computed(() => ui.value?.deck?.clickable === true);
  const okControl = computed(
    () => ui.value?.controls?.ok ?? { visible: false, enabled: false, label: null },
  );
  const backControl = computed(
    () =>
      ui.value?.controls?.back ?? {
        visible: false,
        enabled: false,
        label: null,
      },
  );

  const myFighters = computed(() => me.value?.fighters ?? []);
  const myHand = computed(() => me.value?.hand ?? []);
  const myDiscardCount = computed(() =>
    Number(me.value?.discardCount ?? me.value?.discard?.length ?? 0),
  );
  const myHeroes = computed(() => myFighters.value.filter(fighter => fighter.type === 'hero'));
  const deckCount = computed(() => me.value?.deckCount ?? 0);
  const results = computed(() => ui.value?.results ?? null);
  const showPickNumHero = computed(() => Boolean(ui.value?.modals?.pickNumHero));

  const placementCells = computed(() =>
    (ui.value?.placementCells ?? []).map(cell => ({
      id: String(cell.id),
      occupied: cell.occupied === true,
    })),
  );

  const placementFighters = computed(() =>
    isPlacement.value ? myFighters.value.filter(fighter => fighter.currentPosition == null) : [],
  );

  const choices = computed(() =>
    effectRevealShown().value || effectChoiceAwaiting.value || effectResultAwaiting.value
      ? []
      : (ui.value?.choices ?? []).map(entry => ({
          ...entry,
          optionId: String(entry.optionId),
          title: entry.title ?? String(entry.optionId),
          disabled: entry.disabled === true,
        })),
  );

  const showTargetingOptions = computed(
    () =>
      !effectRevealShown().value &&
      !effectChoiceAwaiting.value &&
      !effectResultAwaiting.value &&
      targeting.value?.kind === 'options' &&
      String(targeting.value.playerId) === String(you.value),
  );

  const targetingChoices = computed(() =>
    showTargetingOptions.value
      ? (targeting.value.candidates ?? []).map(entry => ({
          ...entry,
          optionId: String(entry.optionId),
          title: entry.title ?? String(entry.optionId),
          disabled: entry.disabled === true,
        }))
      : [],
  );

  const isCardPlayable = card =>
    !handLimitPick.value && playableCardIds.value.includes(cardKey(card));
  const isCardDisabled = card => disabledCardIds.value.includes(cardKey(card));

  const choiceCount = computed(() => Number(targeting.value?.count) || 1);
  const choicePicked = computed(() => {
    if (effectChoiceAwaiting.value || effectResultAwaiting.value) return [];
    const ids = [targeting.value?.picked]
      .flatMap(value => (Array.isArray(value) ? value : [value]))
      .filter(value => value != null && value !== '')
      .map(String);
    return [...new Set(ids)];
  });
  const choiceComplete = computed(() => choicePicked.value.length >= choiceCount.value);

  // окно выбора карт: кандидат-карта несёт зону и владельца, поэтому клиент показывает окно
  // с настоящими картами, а не строку подписи. Карты берём из любой зоны: рука, колода, сброс
  const CARD_ZONES = ['hand', 'deck', 'discard'];

  const choiceEntries = computed(() => {
    const byId = new Map();

    for (const entry of [...choices.value, ...targetingChoices.value]) {
      const id = String(entry.optionId);
      byId.set(id, { ...(byId.get(id) ?? {}), ...entry, optionId: id });
    }

    return [...byId.values()];
  });

  const choiceCards = computed(() =>
    choiceEntries.value.filter(entry => CARD_ZONES.includes(String(entry.zone ?? ''))),
  );

  const choiceHand = computed(() => {
    const cards = choiceCards.value;
    if (!cards.length) return null;

    const ownerId = cards[0].ownerId == null ? '' : String(cards[0].ownerId);
    const owner = (players.value ?? []).find(player => String(player.id) === ownerId) ?? null;
    const hero = [...(owner?.fighters ?? []), ...(owner?.lost ?? [])].find(
      fighter => fighter.type === 'hero',
    );

    return {
      zone: String(cards[0].zone ?? 'hand'),
      playerId: ownerId,
      name: hero?.name || owner?.name || '',
      cards,
    };
  });

  const choiceRequired = computed(() => {
    if (showTargetingOptions.value) return targeting.value?.required === true;
    return combat.value?.choice ? combat.value.choice.optional !== true : false;
  });

  // окно вариантов само говорит подсказкой, что делать: выбрать вариант и нажать «Подтвердить»
  const optionHint = computed(() => {
    const open = showTargetingOptions.value || Boolean(combat.value?.choice);
    if (!open) return '';
    if (!choiceEntries.value.some(entry => !CARD_ZONES.includes(String(entry.zone ?? '')))) {
      return '';
    }

    return HINTS.defense.effectOption({
      required: choiceRequired.value,
      count: choiceCount.value,
      picked: choicePicked.value.length,
    });
  });

  const choiceConfirmEnabled = computed(
    () =>
      !pending.value &&
      !isGameOver.value &&
      ((choicePicked.value.length > 0 && choiceComplete.value) ||
        (okControl.value.visible === true && okControl.value.enabled === true)),
  );

  const myItems = computed(() => me.value?.items ?? []);

  const expectsFighterPick = computed(() => fighterPickExpected(ui.value));

  const pickCandidates = computed(() => {
    if (!expectsFighterPick.value) return [];
    const ids = new Set(highlightedFighterIds.value);

    return (players.value ?? [])
      .flatMap(entry =>
        (entry.fighters ?? []).map(fighter => ({
          ...fighter,
          playerName: playerLabel(entry),
        })),
      )
      .filter(fighter => ids.has(String(fighter.id)));
  });

  const revealedCards = computed(() =>
    (view.value?.reveal ?? []).flatMap(entry => {
      const owner = (players.value ?? []).find(
        player => String(player.id) === String(entry.playerId),
      );
      return (entry.cards ?? []).map(card => ({
        ...card,
        ownerId: entry.playerId,
        ownerName: playerLabel(owner) || String(entry.playerId),
      }));
    }),
  );

  const fighterLabel = id => {
    if (id == null) return '—';
    for (const entry of players.value ?? []) {
      const fighter = (entry.fighters ?? []).find(item => String(item.id) === String(id));
      if (!fighter) continue;
      const name = String(fighter.name || fighter.id);
      const owner = String(entry.name ?? '').trim();
      return owner && owner !== name ? `${name} (${owner})` : name;
    }
    return String(id);
  };

  const cardFighterLabel = card => {
    if (card?.fighter == null) return 'любой';
    const binding = String(card.fighter);
    if (binding === 'any') return 'любой';
    // чужая карта в окне битвы: своих ищем первыми, остальных — по всей партии, включая павших
    const pool = [
      ...myFighters.value,
      ...(players.value ?? []).flatMap(entry => [...(entry.fighters ?? []), ...(entry.lost ?? [])]),
    ];
    const fighter =
      pool.find(entry => String(entry.id) === binding) ??
      pool.find(entry => String(entry.group) === binding);
    return fighter ? fighter.name || fighter.id : binding;
  };

  const holderName = ownerId => {
    if (ownerId == null) return '';
    const holder = (players.value ?? []).find(player => String(player.id) === String(ownerId));
    if (!holder) return '';
    const seat = String(holder.name ?? '').trim();
    if (seat) return seat;
    if (String(holder.id) === String(you.value ?? '')) return String(nick.value ?? '');
    return playerLabel(holder);
  };

  const combatInfo = computed(() => {
    const current = combat.value;
    if (!current) return '';

    const parts = [];
    const attackCard = current.attackCard;
    if (attackCard) {
      parts.push(`карта битвы «${attackCard.title ?? attackCard.id}»`);
    }
    if (current.attackerFighterId) {
      parts.push(`атакует ${fighterLabel(current.attackerFighterId)}`);
    }
    if (current.targetFighterId) {
      parts.push(`цель ${fighterLabel(current.targetFighterId)}`);
    }
    const defenseCard = current.defenseCard;
    if (defenseCard) {
      parts.push(`защита «${defenseCard.title ?? defenseCard.id}»`);
    }
    if (!parts.length) return '';

    return `Битва (${current.stage}): ${parts.join(' · ')}`;
  });

  // выбор бойца ставит клик, а не движок: доска принимает клик и там, где движок ещё ничего не подсветил,
  // иначе окно эффекта со своим бойцом (своих рамкой не метят) становится мёртвым
  const fighterClickPhase = computed(
    () => ui.value?.pickFighters === true || fighterSelectExpected(ui.value),
  );

  const boardInteractive = computed(
    () =>
      !pending.value &&
      !isGameOver.value &&
      !battleResultShown().value &&
      !effectRevealShown().value &&
      (isPlacement.value ||
        fighterClickPhase.value ||
        highlightedCellIds.value.length > 0 ||
        highlightedFighterIds.value.length > 0),
  );

  const mapSummary = computed(() => {
    const map = view.value?.map;
    if (!map) return '—';
    const nodes = Array.isArray(map.nodes) ? map.nodes.length : 0;
    return `${map.name ?? map.id ?? 'map'} · ${nodes} узлов`;
  });

  const viewJson = computed(() => JSON.stringify(view.value, null, 2));

  const run = async fn => {
    message.value = '';
    pending.value = true;
    try {
      await fn();
    } catch (err) {
      message.value = err instanceof Error ? err.message : String(err);
    } finally {
      pending.value = false;
    }
  };

  // По умолчанию боец не активен: выбор появляется по клику и снимается сам, когда боец пропал.
  const keepSelectionValid = () => {
    const chosen = String(selectedFighterId.value ?? '');
    // выбранного движком бойца эффекта его владелец может и не иметь (переносят чужого)
    if (chosen === String(moverFighterId.value ?? '')) return;
    if (!myFighters.value.some(fighter => String(fighter.id) === chosen)) {
      selectedFighterId.value = null;
    }
  };

  watch(myFighters, () => keepSelectionValid(), { immediate: true });

  watch(
    [moverFighterId, () => ui.value?.selectFighters === true],
    ([mover, selecting]) => {
      if (mover != null) {
        selectedFighterId.value = mover;
        return;
      }
      // окно выбора закрыли, в том числе отказом от эффекта — подсветки не остаётся
      if (!selecting && selectedFighterId.value != null) selectedFighterId.value = null;
    },
    { immediate: true },
  );

  const switchViewer = async id => {
    playerId.value = String(id);
    selectedFighterId.value = null;
    selectedNumHeroId.value = null;
    await refresh();
    keepSelectionValid();
  };

  const actingPlayerId = computed(() => actingPlayerOf(view.value));

  const isHumanSeat = id => {
    if (id == null) return false;
    const player = (players.value ?? []).find(entry => String(entry.id) === String(id));
    return String(player?.control ?? 'human') === 'human';
  };

  const resignByTimeout = (placement = false) =>
    run(async () => {
      const losers = timeoutLosers({
        placement,
        players: players.value,
        actorId: actingPlayerId.value,
      });
      for (const id of losers) {
        if (isGameOver.value) break;
        await sendAction({ type: 'RESIGN', playerId: String(id), reason: 'timeout' });
      }
      await syncHotseat();
    });

  // Окно итога битвы держит и передачу экрана: пока его не закрыли, следующий игрок не садится
  const syncHotseat = async () => {
    await nextTick();
    await waitForEffectReveal();

    const combat = view.value?.combat ?? null;
    const revealHold =
      battleRevealActive().value === true &&
      (awaitingBattleClose.value != null ||
        (combat?.revealMode === true &&
          !view.value?.targeting &&
          !view.value?.movement &&
          !combat?.choice));

    const target = handoverTarget({
      placement: isPlacement.value,
      seating: view.value?.settings?.seating,
      players: players.value,
      actingId: actingPlayerId.value,
      viewerId: playerId.value,
      battleResult: battleResultShown().value || revealHold,
    });
    if (target == null) {
      keepSelectionValid();
      return;
    }
    await switchViewer(target);
  };

  watch(battleResultShown(), shown => {
    if (!shown) void syncHotseat();
  });

  /**
   * Смена действующего передаёт экран и **после хода компьютера**: его атака ждёт защиты у человека,
   * а законченный ход уходит следующему человеку. Без этого вотчера экран оставался у прошлого места —
   * человек видел «Идёт битва: Ифрит против Амат», а окна битвы у того, кто должен защищаться, не было.
   */
  watch(actingPlayerId, () => void syncHotseat(), { flush: 'post' });

  const send = action =>
    run(async () => {
      if (effectRevealShown().value) return;
      if (battleResultShown().value) {
        message.value = HINTS.client.battleWait();
        return;
      }
      await sendAction(action);
      await syncHotseat();
    });

  const pick = payload => send({ type: 'PICK', ...payload });

  const onDeckClick = () => {
    if (!deckClickable.value) {
      message.value = 'Колода сейчас недоступна';
      return;
    }
    return pick({ kind: 'deck' });
  };

  // Защита в бою сначала проходит показ карт: движок ждёт переворота, поэтому ответ защитника
  // помечается `reveal`. Фазу не проверяем: у клиента это hook партии (`turn`), а не фаза защиты —
  // именно из-за этой проверки защита человека раньше проскакивала мимо показа.
  const defenseShowsBattle = () =>
    defenseRevealNeeded({
      mounted: battleRevealMounted().value,
      combat: combat.value,
      targeting: Boolean(targeting.value),
      movement: Boolean(movement.value),
    });

  const onCardClick = card => {
    if (!isCardPlayable(card)) {
      message.value = 'Эту карту сейчас разыграть нельзя';
      return;
    }
    const movementBonus =
      Boolean(movement.value) &&
      movement.value.source == null &&
      movement.value.bonusUsed !== true &&
      cardBonus(card) > 0;
    const showsReveal =
      ((isEffectCard(card) || movementBonus) && effectRevealMounted().value) ||
      defenseShowsBattle();
    return pick({
      kind: 'card',
      id: cardKey(card),
      ...(showsReveal ? { reveal: true } : {}),
    });
  };

  /** Карта эффекта доиграна, пора применить её свойства. */
  const finishEffectReveal = async played => {
    const reveal = effectReveal.value;
    if (!reveal || reveal.awaiting !== true) return;
    if (played?.seq != null && String(played.seq) !== String(reveal.seq)) return;
    try {
      await sendAction({
        type: 'UI_EFFECT_REVEAL',
        playerId: String(reveal.playerId ?? playerId.value ?? ''),
        seq: reveal.seq,
      });
    } catch (err) {
      message.value = err instanceof Error ? err.message : String(err);
    }
  };

  /** Карта усиления перемещения доиграна, снимаем паузу движения. */
  const finishDiscardReveal = async played => {
    const reveal = discardReveal.value;
    if (!reveal || reveal.awaiting !== true) return;
    if (played?.seq != null && String(played.seq) !== String(reveal.seq)) return;
    try {
      await sendAction({
        type: 'UI_DISCARD_REVEAL',
        playerId: String(reveal.playerId ?? playerId.value ?? ''),
        seq: reveal.seq,
      });
    } catch (err) {
      message.value = err instanceof Error ? err.message : String(err);
    }
  };

  /** Выбор вариантов эффекта дочитан: применяем его правила после общей паузы. */
  const finishEffectChoice = async () => {
    const reveal = view.value?.effect?.choiceReveal;
    if (effectChoiceAwaiting.value !== true) return;
    try {
      await sendAction({ type: 'UI_EFFECT_CHOICE', seq: reveal?.seq });
    } catch (err) {
      message.value = err instanceof Error ? err.message : String(err);
    }
  };

  /** Урон эффекта дочитан: продолжаем очередь его шагов. */
  const finishEffectResult = async () => {
    const reveal = view.value?.effect?.resultReveal;
    if (view.value?.effect?.awaitingResult !== true) return;
    try {
      await sendAction({ type: 'UI_EFFECT_RESULT', seq: reveal?.seq });
    } catch (err) {
      message.value = err instanceof Error ? err.message : String(err);
    }
  };

  // Сброс по лимиту руки: карта на экране не играбельна, но в окне руки её отправляет «Подтвердить».
  const discardHandCard = card => {
    if (!handLimitPick.value) return undefined;
    return pick({ kind: 'card', id: cardKey(card) });
  };

  const onFinishAction = () =>
    send({ type: 'UI_OK', ...(defenseShowsBattle() ? { reveal: true } : {}) });

  /** Карты битвы перевёрнуты: движок готовит первый шаг свойств. */
  const finishBattleReveal = () =>
    run(async () => {
      await sendAction({ type: 'UI_BATTLE_REVEAL' });
    });

  /** Строка свойства показана — движок применяет шаг и готовит следующий. */
  const nextBattleStep = () =>
    run(async () => {
      await sendAction({ type: 'UI_BATTLE_STEP' });
    });

  /**
   * «Закрыть» в окне битвы: действие заканчивается, и только теперь движок передаёт ход. Автозакрытие
   * может прислать закрывающего явно: в бою двух ботов человек-зритель закрыть не вправе, а участник — да.
   */
  const onCloseBattle = closerId =>
    run(async () => {
      if (!awaitingBattleClose.value) return;
      await sendAction({
        type: 'UI_CLOSE_BATTLE',
        ...(closerId == null ? {} : { playerId: String(closerId) }),
      });
      await syncHotseat();
    });

  const onChoiceClick = optionId => {
    const list = [...choices.value, ...targetingChoices.value];
    const choice = list.find(entry => String(entry.optionId) === String(optionId));
    if (!choice) {
      message.value = 'Такого варианта нет';
      return undefined;
    }
    if (choice.disabled) {
      message.value = 'Этот вариант сейчас недоступен';
      return undefined;
    }
    return pick({ kind: 'option', id: choice.optionId });
  };

  const pickChoiceCard = card => {
    const id = String(card?.optionId ?? card?.cardId ?? '');
    const entry = choiceCards.value.find(item => String(item.optionId) === id);
    if (!entry) {
      message.value = 'Этой карты нет среди вариантов';
      return undefined;
    }
    // выбор карты из руки в паузе эффекта — это клик по карте (`kind: 'card'`), а не отметка варианта:
    // движок сразу сбрасывает её в сброс владельца
    if (combat.value?.choice) return pick({ kind: 'card', id: entry.optionId });
    return onChoiceClick(entry.optionId);
  };

  const onUiBack = () => send({ type: 'UI_BACK' });

  const onResign = () =>
    run(async () => {
      // причину знает только клиент: по ней окно поражения выбирает строку под заголовком
      await sendAction({ type: 'RESIGN', reason: 'menu' });
      await syncHotseat();
    });

  const onSwitchPlayer = id => run(() => switchViewer(id));

  const onBackToMenu = () => navigateTo('/');

  const onPickNumHero = fighterId => {
    selectedNumHeroId.value = String(fighterId);
    return pick({ kind: 'fighter', id: fighterId });
  };

  const selectFighter = fighterId => {
    // единственного бойца окна эффекта не перебить кликом по другому своему бойцу
    if (moverFighterId.value != null && String(fighterId) !== moverFighterId.value) return;
    selectedFighterId.value = String(fighterId);
    message.value = '';
  };

  const clearFighterSelection = () => {
    if (moverFighterId.value == null) selectedFighterId.value = null;
    message.value = '';
  };

  /**
   * Клетка шага под фигурой: в пошаговом перемещении сквозь врагов клетка **под чужим бойцом** — такая же
   * цель шага, как свободная («Тыгыдык в три ночи» Евы, «Возрождение стаи»). Клик по фигуре уходит в
   * выбор бойца, а не в шаг, поэтому «пройти сквозь духа» было нечем: окно говорило «этого бойца выбрать
   * нельзя», хотя клетка подсвечена (замечание владельца).
   */
  const stepCellOf = fighterId => {
    if (!movement.value) return null;

    const cell = (players.value ?? [])
      .flatMap(entry => entry.fighters ?? [])
      .find(fighter => String(fighter.id) === String(fighterId))?.currentPosition;
    if (cell == null) return null;

    const cellId = String(cell);
    return highlightedCellIds.value.includes(cellId) ? cellId : null;
  };

  const onFighterClick = ({ fighterId }) => {
    const id = String(fighterId);
    const intent = fighterClickIntent(
      ui.value,
      id,
      myFighters.value.map(fighter => fighter.id),
    );

    if (intent === 'pick') return pick({ kind: 'fighter', id });
    // активным боец становится там, где фаза просит выбор (`selectFighters`): перемещение и расстановка
    if (intent === 'select' && fighterSelectExpected(ui.value)) {
      selectFighter(id);
      return undefined;
    }

    // шаг сквозь чужого бойца: клик по фигуре — это шаг на её клетку, а не отказ
    const stepCell = stepCellOf(id);
    if (stepCell != null) return onCellClick(stepCell);

    const candidateNames = pickCandidates.value
      .map(fighter => fighter.name || fighter.id)
      .join(', ');
    message.value = candidateNames
      ? `Сейчас можно выбрать: ${candidateNames}`
      : 'Этого бойца сейчас выбрать нельзя';
    return undefined;
  };

  const freePlacementCellIds = computed(() =>
    placementCells.value.filter(cell => cell.occupied !== true).map(cell => String(cell.id)),
  );

  const cardCellIds = computed(() => {
    const window = targeting.value;
    const mine = window && String(window.playerId) === String(you.value);
    if (!mine || window.kind !== 'cells') return [];
    return (window.candidates ?? []).map(entry => String(entry.cellId ?? entry.id));
  });

  const onCellClick = cellId => {
    if (cellId == null) {
      // клик мимо клетки снимает активность: подсвеченным остаётся только то, что выбрал игрок
      clearFighterSelection();
      return undefined;
    }

    // окно клеток от карты: бойца выбирает само правило, поэтому клик по подсвеченной клетке — весь выбор
    if (!movement.value && cardCellIds.value.includes(String(cellId))) {
      return pick({ kind: 'cell', id: cellId });
    }

    // единственного бойца окна эффекта движок выбирает сам: клик по клетке — уже весь шаг
    const activeFighterId = moverFighterId.value ?? selectedFighterId.value;
    if (activeFighterId == null) {
      message.value = 'Сначала выберите бойца';
      return undefined;
    }

    const target = String(cellId);
    const placementTarget = isPlacement.value && freePlacementCellIds.value.includes(target);
    if (highlightedCellIds.value.includes(target) || placementTarget) {
      if (selectedFighterId.value == null) selectedFighterId.value = String(activeFighterId);
      const picked = pick({ kind: 'cell', id: cellId, fighterId: activeFighterId });
      if (isPlacement.value) clearFighterSelection();
      return picked;
    }

    if (isPlacement.value) {
      clearFighterSelection();
      return undefined;
    }

    message.value = 'Клетка сейчас недоступна';
    return undefined;
  };

  onMounted(() => {
    if (!view.value?.id) return;
    keepSelectionValid();
    void syncHotseat();
  });

  return {
    view,
    gameId,
    steps,
    you,
    currentPlayerId,
    currentPlayer,
    players,
    isMyTurn,
    turn,
    phase,
    actionsLeft,
    actionsTotal,
    actionsBonus,
    winner,
    isGameOver,
    me,
    actingPlayerId,
    isHumanSeat,
    resignByTimeout,
    pending,
    error: message,
    hint,
    ui,
    handLimitPick,
    handLimitDiscardCount,
    isPlacement,
    combat,
    movement,
    windowSource,
    skillWindow,
    targeting,
    lastCombat,
    lastSkill,
    awaitingBattleClose,
    battleRoles,
    isBattleParticipant,
    inBattle,
    askingCard,
    myFighters,
    myHand,
    myDiscardCount,
    myHeroes,
    deckCount,
    results,
    choices,
    targetingChoices,
    choiceEntries,
    choiceCards,
    choiceHand,
    choiceRequired,
    choiceConfirmEnabled,
    pickChoiceCard,
    myItems,
    pickCandidates,
    expectsFighterPick,
    combatInfo,
    revealedCards,
    effectReveal,
    discardReveal,
    effectChoiceAwaiting,
    effectResultAwaiting,
    finishEffectResult,
    deckClickable,
    playableCardIds,
    disabledCardIds,
    highlightedCellIds,
    highlightedFighterIds,
    pickedFighterIds,
    pickComplete,
    framedFighterIds,
    placementCells,
    placementFighters,
    okControl,
    backControl,
    boardInteractive,
    showPickNumHero,
    selectedFighterId,
    selectedNumHeroId,
    movementReplay,
    stepStatusReveal,
    mapSummary,
    viewJson,
    isCardPlayable,
    isCardDisabled,
    choiceCount,
    choicePicked,
    choiceComplete,

    holderName,
    cardFighterLabel,
    selectFighter,
    clearFighterSelection,
    onSwitchPlayer,
    onDeckClick,
    onCardClick,
    finishBattleReveal,
    nextBattleStep,
    finishEffectReveal,
    finishDiscardReveal,
    finishEffectChoice,
    discardHandCard,
    onChoiceClick,
    onFinishAction,
    onCloseBattle,
    onUiBack,
    onResign,
    onBackToMenu,
    onPickNumHero,
    onFighterClick,
    onCellClick,
  };
};
