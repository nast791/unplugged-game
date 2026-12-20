import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { TIMEOUTS } from '#shared/constants/tuning.js';
import { fighterStatuses, statusCardValueDelta } from '#shared/constants/statuses.js';
import { cardBonus, cardKey, cardValue } from '#shared/helpers/cards.js';
import { combatOutcome, soleHumanPlayerIds } from '#shared/helpers/combat.js';
import { cardType } from '~/constants/cards.js';
import { useStatuses } from '~/composables/api/statuses.js';
import {
  cardPropertyText,
  healthTone,
  hpLabel,
  hpPercent,
  momentsOfStage,
  playerLabel,
} from './useGameHelpers.js';
import {
  battleResultShown,
  registerBattleDismiss,
  setBattleResultShown,
  setBattleResultSummary,
} from './useBattleGate.js';
import { useGameSession } from './useGameSession.js';
import { heroAliveOf, spectatingNow } from './useGameOverState.js';
import { useSettings } from '../ui/useSettings.js';

export { battleResultShown };

export const BATTLE_MIN_SIZE = { width: 380, height: 260 };

export const BATTLE_STAGES = {
  attacker: 'выбор бойца',
  target: 'выбор цели',
  defense: 'защита',
  reveal: 'свойства карт',
  resolve: 'числа и урон',
  close: 'завершена',
};

export const BATTLE_MOMENTS = {
  immediately: 'Мгновенно',
  duringCombat: 'Во время битвы',
  afterCombat: 'После битвы',
  status: 'Статус',
};

// «Красное» в окне битвы — приглушённый кирпичный (`--color-brick`), решение владельца
export const BATTLE_STEP_STATUSES = {
  pending: { label: 'ждёт очереди', icon: 'lucide:hourglass', tone: 'text-dim' },
  waiting: { label: 'пауза: решает игрок', icon: 'lucide:pause', tone: 'text-info' },
  applied: { label: 'сработало', icon: 'lucide:check', tone: 'text-success' },
  skipped: { label: 'не сработало', icon: 'lucide:x', tone: 'text-dim' },
  declined: { label: 'отказ', icon: 'lucide:undo-2', tone: 'text-dim' },
  cancelled: { label: 'отменено', icon: 'lucide:ban', tone: 'text-brick' },
  // статус бойца — не свойство карты, но окно показывает его отдельной строкой над свойствами
  status: { label: 'действует', icon: 'lucide:eye-off', tone: 'text-brick' },
};

const FALLBACK_STEP = { label: 'шаг', icon: 'lucide:circle-help', tone: 'text-dim' };

/** Род карты в строке результата — строчными, как в тексте свойства: «· атака · значение 5». */
const cardTypeLabel = type => cardType(type).label.toLowerCase();

export const battleStageLabel = stage => BATTLE_STAGES[String(stage ?? '')] ?? '';
export const battleMomentLabel = moment =>
  BATTLE_MOMENTS[String(moment ?? '')] ?? String(moment ?? '');
export const battleStepStatus = status =>
  BATTLE_STEP_STATUSES[String(status ?? '')] ?? FALLBACK_STEP;

export const battleFighter = (players = [], fighterId) => {
  if (fighterId == null) return null;
  for (const player of players ?? []) {
    // Павшие лежат в `lost`: убитый защитник остаётся в окне битвы тем, кем был, а не пустым местом.
    const fighter = [...(player?.fighters ?? []), ...(player?.lost ?? [])].find(
      entry => String(entry.id) === String(fighterId),
    );
    if (fighter) return { player, fighter };
  }
  return null;
};

export const battleSide = ({ combat, players = [], side } = {}) => {
  const isAttacker = side === 'attacker';
  const cardField = isAttacker ? 'attackCard' : 'defenseCard';
  const holder = battleFighter(
    players,
    isAttacker ? combat?.attackerFighterId : combat?.targetFighterId,
  );
  const playerId = isAttacker ? combat?.attackerPlayerId : combat?.defenderPlayerId;
  const card = combat?.[cardField] ?? null;
  const value = isAttacker ? combat?.attackValue : combat?.defenseValue;
  const printed = card ? cardValue(card) : null;
  const isAi = String(holder?.player?.control ?? '').toLowerCase() === 'ai';
  const decided = ['reveal', 'resolve', 'close'].includes(String(combat?.stage ?? ''));
  const dead = holder ? Number(holder.fighter.currentHp ?? 0) <= 0 : false;
  const fighterName = holder?.fighter?.name ?? (isAttacker ? 'Боец не выбран' : 'Цель не выбрана');
  // Строка игрока под бойцом: за компьютером стоит подпись «Бот», а место без своего имени
  // не повторяет имя бойца («Дороти / Дороти» — уже не подпись).
  const holderLabel = playerLabel(holder?.player);
  const playerName = isAi
    ? 'Бот'
    : holderLabel === String(fighterName)
      ? ''
      : holderLabel || (playerId == null ? 'Противник не выбран' : String(playerId));

  return {
    side,
    title: isAttacker ? 'Атака' : 'Защита',

    playerName,
    isAi,
    dead,
    deadLabel: dead ? (isAttacker ? 'Боец убит' : 'Цель убита') : '',
    color: holder?.player?.color ?? null,
    heroId: holder?.player?.heroId == null ? null : String(holder.player.heroId),
    fighterId: holder?.fighter?.id == null ? null : String(holder.fighter.id),
    fighterName,
    image: holder?.fighter?.image == null ? null : String(holder.fighter.image),
    hpLabel: holder ? hpLabel(holder.fighter) : '',
    hpPercent: holder ? hpPercent(holder.fighter) : null,
    hpColor: holder ? healthTone(holder.fighter).color : null,
    cardState: card ? 'open' : decided ? 'empty' : isAttacker ? 'hidden' : 'waiting',
    card: card ? { ...card, bonus: cardBonus(card) } : null,
    cardType: card ? cardType(card.type) : null,
    value: value == null ? printed : Number(value),
    printed,
    valueChanged: card != null && value != null && Number(value) !== printed,
    valueDelta: card != null && value != null ? Number(value) - printed : 0,
  };
};

export const battleSides = (combat, players = []) =>
  combat
    ? [
        battleSide({ combat, players, side: 'defender' }),
        battleSide({ combat, players, side: 'attacker' }),
      ]
    : [];

/** Имя бойца по id — для строки «Результат: урон получил …». */
const fighterNameOf = (players = [], fighterId) => {
  for (const player of players ?? []) {
    for (const fighter of [...(player?.fighters ?? []), ...(player?.lost ?? [])]) {
      if (String(fighter?.id) === String(fighterId)) return String(fighter.name ?? '');
    }
  }
  return '';
};

/** Карта в строке результата: имя с подсказкой и рядом тип, значение и бонус — как у раскрытой. */
const cardLine = (lead, card) => ({
  before: `${lead}«`,
  card: {
    name: String(card?.title ?? card?.name ?? ''),
    text: String(card?.text ?? ''),
    // варианты свойства — часть текста карты: подсказка у имени показывает их так же, как сама карта
    options: Array.isArray(card?.options) ? card.options : [],
  },
  after: `» · ${cardTypeLabel(card?.type)} · значение ${Number(card?.value) || 0} · бонус ${Number(card?.bonus) || 0}`,
});

/** Раскрытая карта строкой: «Раскрыта карта «Песчаная буря» · атака · значение 5 · бонус 3». */
export const revealLine = card => cardLine('Раскрыта карта ', card);

/** То же одной строкой — для ленты подсказок, где нет подсказки по имени карты. */
export const revealText = card => {
  const line = revealLine(card);
  return `${line.before}${line.card.name}${line.after}`;
};

/** Имя игрока по id — раскрытую карту в ленте подписывает её владелец. */
const playerNameOf = (players = [], playerId) => {
  const player = (players ?? []).find(entry => String(entry?.id) === String(playerId));
  return String(player?.name ?? '');
};

/**
 * Что шаг сделал по факту: выбор игрока, сброшенная карта, раскрытие колоды, снятое здоровье.
 * Части собираются в куски: текст и имя карты (у имени — подсказка с текстом карты).
 */
const cardsWord = count => {
  const abs = Math.abs(Number(count) || 0) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return 'карт';
  if (last === 1) return 'карта';
  if (last >= 2 && last <= 4) return 'карты';
  return 'карт';
};

const stepResultParts = step => {
  const parts = [];
  // выбранная и сброшенная карта — те же строки, что и раскрытая: у имени подсказка с текстом,
  // рядом тип, значение и бонус. Движок кладёт в шаг снимок карты (`pickedCards`), а в `cards` —
  // её ключи: печатаем снимок, иначе ищем карту среди сброшенных этим шагом
  const chosen = [...(step.pickedCards ?? [])];
  for (const entry of step.cards ?? []) {
    if (!entry) continue;
    if (typeof entry === 'object') {
      chosen.push(entry);
      continue;
    }
    if (chosen.some(card => String(card?.key ?? card?.cardId ?? '') === String(entry))) continue;
    const known = (step.discarded ?? []).find(card => String(card?.key ?? '') === String(entry));
    if (known) chosen.push(known);
  }
  for (const card of chosen) parts.push(cardLine('выбрана карта ', card));
  const hiddenCount = Number(step.pickedHiddenCount) || 0;
  if (hiddenCount > 0) {
    parts.push({ text: `выбрано ${hiddenCount} ${cardsWord(hiddenCount)}` });
  }
  if (!chosen.length && step.picked?.length) {
    parts.push({ text: `выбрано «${step.picked.join('», «')}»` });
  }
  // выбранная карта тут же ушла в сброс — это тот же факт, второй раз его не печатаем
  const chosenAliases = chosen.map(card => {
    const aliases = new Set();
    for (const value of [card?.key, card?.cardId, card?.optionId, card?.id]) {
      if (value != null && value !== '') aliases.add(String(value));
    }
    return { aliases, consumed: false };
  });
  for (const card of step.discarded ?? []) {
    if (!card.title) continue;
    const key = card.key == null ? '' : String(card.key);
    const known = key
      ? chosenAliases.find(entry => !entry.consumed && entry.aliases.has(key))
      : null;
    if (known) {
      known.consumed = true;
      continue;
    }
    parts.push(cardLine('в сброс ушла карта ', card));
  }
  // раскрытую карту показывает результат её свойства, а не отдельная плашка сбоку
  for (const reveal of step.reveal ?? []) {
    for (const card of reveal.cards ?? []) parts.push(revealLine(card));
  }
  // род бойца не угадать («Дороти», «Тото»), поэтому урон пишется без глагола
  for (const hit of step.hurt ?? []) {
    parts.push({ text: `${hit.name || 'боец'}: урон ${hit.amount}` });
  }

  return parts.flatMap((part, index) => (index === 0 ? [part] : [{ text: '; ' }, part]));
};

/** Тот же результат одной строкой: его читают тесты и лента подсказок. */
const stepResultText = parts =>
  parts
    .map(part =>
      part.card ? `${part.before ?? ''}${part.card.name}${part.after ?? ''}` : part.text,
    )
    .join('');

/**
 * Статус бойца, который **уже изменил число его карты**: «Ослепление» отнимает 1, и это видно в окне
 * битвы до всех свойств — иначе игрок видит `значение карты −1` у карты, но не понимает, откуда оно
 * (просьба владельца: «Анубис: ослепление — значение карты −1»).
 */
export const battleStatusSteps = (combat, players = [], statusInfo = () => null) => {
  const steps = [];

  for (const side of ['attacker', 'defender']) {
    const fighterId = side === 'attacker' ? combat?.attackerFighterId : combat?.targetFighterId;
    const card = side === 'attacker' ? combat?.attackCard : combat?.defenseCard;
    const holder = battleFighter(players, fighterId);
    const fighter = holder?.fighter ?? null;
    if (fighter == null || card == null) continue;

    const printed = cardValue(card);
    const actual = Math.max(0, printed + statusCardValueDelta(fighter));
    if (actual === printed) continue;

    for (const status of fighterStatuses(fighter)) {
      const delta = Number(status.cardValueDelta) || 0;
      if (delta === 0) continue;
      const statusDelta = Math.max(0, printed + delta) - printed;
      if (statusDelta === 0) continue;
      const tone = status.tone === 'negative' ? 'text-brick' : 'text-success';
      const info = statusInfo(status.id);

      steps.push({
        key: `status-${side}-${status.id}`,
        side,
        moment: 'status',
        status: 'status',
        cardTitle: String(card?.title ?? ''),
        property: `${fighter.name || fighter.id}: ${String(info?.title ?? status.id).toLowerCase()} — значение карты ${statusDelta > 0 ? '+' : ''}${statusDelta}`,
        line: 'Статус бойца',
        damage: 0,
        hurt: [],
        heal: [],
        reveal: [],
        resultParts: [],
        result: '',
        statusLabel: BATTLE_STEP_STATUSES.status.label,
        statusIcon: BATTLE_STEP_STATUSES.status.icon,
        statusTone: tone,
      });
    }
  }

  return steps;
};

// Бонус следующей атаки из хода: +N пришёл не от свойств карты, и сводка обязана это объяснить.
export const battleTurnBonusSteps = (combat, players = []) => {
  const bonus = Number(combat?.turnAttackBonus) || 0;
  const holder = battleFighter(players, combat?.attackerFighterId);
  const fighter = holder?.fighter;
  if (bonus <= 0 || fighter == null) return [];

  return [
    {
      key: 'turn-attack-bonus-attacker',
      side: 'attacker',
      moment: 'status',
      status: 'status',
      cardTitle: String(combat?.attackCard?.title ?? ''),
      property: `${fighter.name || fighter.id}: следующая атака — значение карты +${bonus}`,
      line: 'Бонус следующей атаки',
      damage: 0,
      hurt: [],
      heal: [],
      reveal: [],
      resultParts: [],
      result: '',
      statusLabel: BATTLE_STEP_STATUSES.status.label,
      statusIcon: 'lucide:plus',
      statusTone: 'text-success',
    },
  ];
};

export const battleSteps = (combat, players = [], statusInfo = () => null) => {
  const groups = new Map();

  const steps = (combat?.effects ?? []).map((step, index) => {
    const side = step.side === 'defender' ? 'defender' : 'attacker';
    const status = battleStepStatus(step.status);
    const card = side === 'attacker' ? combat?.attackCard : combat?.defenseCard;
    const cardTitle = card?.title ?? 'карта закрыта';
    const sideLabel = side === 'attacker' ? 'атака' : 'защита';
    const group = `${side}|${step.moment}`;
    const propertyIndex = groups.get(group) ?? 0;
    groups.set(group, propertyIndex + 1);
    const hurt = (Array.isArray(step.hurt) ? step.hurt : []).map(hit => ({
      ...hit,
      name: fighterNameOf(players, hit.fighterId),
    }));
    // лечение считает итог: вылеченный в битве боец урона не получает
    const heal = (Array.isArray(step.heal) ? step.heal : []).map(entry => ({ ...entry }));
    // текст правила приходит из движка: у веток одного свойства он свой, угадывать по номеру нельзя
    const resultParts = stepResultParts({ ...step, hurt });

    return {
      key: `${step.order ?? index + 1}-${side}-${step.moment}-${step.cardId}`,
      side,
      moment: step.moment ?? null,
      status: String(step.status ?? ''),
      cardTitle,
      property:
        step.text ?? (card ? cardPropertyText(card.text, step.moment, propertyIndex) : null),
      line: `${battleMomentLabel(step.moment)} · ${sideLabel} · «${cardTitle}»`,
      damage: Number(step.damage) || 0,
      hurt,
      heal,
      reveal: (step.reveal ?? []).map(entry => ({
        ownerName: playerNameOf(players, entry.playerId),
        cards: entry.cards ?? [],
      })),
      resultParts,
      result: stepResultText(resultParts),
      statusLabel: status.label,
      statusIcon: status.icon,
      statusTone: status.tone,
    };
  });

  // поправки карты (статусы бойцов и бонус хода) — над свойствами: число уже изменено, и это
  // первое, что должен увидеть игрок
  return [
    ...battleStatusSteps(combat, players, statusInfo),
    ...battleTurnBonusSteps(combat, players),
    ...steps,
  ];
};

export const battleOutcome = combat => {
  if (combat?.attackValue == null || combat?.defenseValue == null) return null;
  return combatOutcome({
    attackValue: combat.attackValue,
    defenseValue: combat.defenseValue,
  });
};

const cardByKey = (key, pools = []) => {
  if (key == null) return null;
  const wanted = String(key);
  return pools.filter(Boolean).find(card => cardKey(card) === wanted) ?? null;
};

export const isBattleSide = (combat, playerId) => {
  if (!combat || playerId == null) return false;
  return [combat.attackerPlayerId, combat.defenderPlayerId].some(
    id => id != null && String(id) === String(playerId),
  );
};

/** Итог для чужой ленты подсказок: раскрытые карты по владельцу, затем кто сколько получил. */
export const battleSummaryOf = value => {
  const parts = [];

  for (const reveal of value?.reveals ?? []) {
    for (const card of reveal.cards ?? []) {
      parts.push(`${reveal.ownerName}: ${revealText(card)}`);
    }
  }

  const sides = (value?.sides ?? []).filter(side => side.damage > 0);
  for (const side of sides) {
    const other = (value?.sides ?? []).find(item => item.key !== side.key)?.name ?? '';
    parts.push(
      other ? `${other}: ${side.name} −${side.damage} HP` : `${side.name} −${side.damage} HP`,
    );
  }

  return parts.join('; ');
};

export const useBattleView = () => {
  const {
    combat,
    players,
    you,
    lastCombat,
    targeting,
    movement,
    askingCard,
    awaitingBattleClose,
    onCloseBattle,
    isBattleParticipant,
  } = useGameSession();
  const { duration } = useSettings();
  const { statusOf: statusInfo } = useStatuses();

  const replay = ref(null);
  const settled = ref(null);

  const snapshot = ref(null);
  let seenFinish = null;
  // Сколько шагов очереди игрок уже видел вживую: после паузы проход боя продолжается с этого места,
  // а не начинается заново с первого пункта
  let seenLive = 0;
  let timer = null;

  const clearTimer = () => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
  };

  const later = (ms, fn) => {
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      fn();
    }, ms);
  };

  onBeforeUnmount(() => {
    clearTimer();
    registerBattleDismiss(null);
    setBattleResultShown(false);
    setBattleResultSummary('');
  });

  // Досмотр боя ботов: мои герои выбыли, партия идёт, и экран остался на моём (мёртвом) месте.
  // Окно битвы в этом случае показывает ту же битву, что увидел бы участник, — это и есть
  // «Смотреть партию»; карты сторон проекция раскрывает только после вскрытия (`.docs/game-screen.md`).
  const spectating = () => !isBattleParticipant(you.value) && spectatingNow();

  const defenderChosen = computed(() => combat.value?.defenderPlayerId != null);

  /**
   * **Чужая битва.** Раньше окно видели только её участники, а остальным оставалась строка подсказки: бой
   * двух компьютеров проходил мимо игрока, и прочитать карты было нечем (замечание владельца, партия
   * `game_mwrtj2an_lexnri`). Теперь бой показывается всем — и целиком: после вскрытия окно доигрывает
   * итог лентой (`play` по записи боя), а закрывает бой только участник: у зрителя кнопки «Закрыть» нет,
   * окно снимает таймер (`persist`).
   */
  const watchingBattle = computed(
    () => Boolean(combat.value) && defenderChosen.value && !isBattleParticipant(you.value),
  );

  /** Битва без меня: карты и числа открываются зрителю так же, как её участнику. */
  const foreignBattle = battle => {
    if (battle == null) return false;
    return ![battle.attackerPlayerId, battle.defenderPlayerId].some(
      id => id != null && String(id) === String(you.value),
    );
  };

  /**
   * Итог битвы ждёт «Закрыть» именно от меня. Нужен случаю, когда снимка «до действия» нет (страницу
   * перезагрузили посреди итога): окно всё равно показывается по записи боя, иначе бой было бы нечем
   * закрыть, и ход стоял бы навсегда (замечание владельца: «ничего не могу сделать»).
   *
   * Единственный аккаунт-человек в партии против ботов закрывает любой бой: бой двух компьютеров иначе
   * держало бы собственное окно-таймер, а человек ждал бы чужого клика (просьба владельца). Считаем
   * владельцев мест, а не места: у аккаунта может быть несколько героев (одно имя места на всех).
   */
  const soleCloser = () => soleHumanPlayerIds(players.value).some(id => id === String(you.value));

  /**
   * Тот же признак, но запомненный на момент показа итога: список игроков к следующему рендеру приходит
   * заново собранным и может оказаться пустым, и тогда кнопка «Закрыть» пропадала у того, кому окно и
   * оставлено (замечание владельца). Хранятся именно id мест, а не «да/нет»: смотреть на итог может и
   * другой игрок за тем же столом, а у аккаунта мест несколько.
   */
  const frozenSoleCloser = () => {
    const ids = settled.value?.soleCloserIds ?? [];
    return ids.some(id => id === String(you.value));
  };

  const awaitingCloseMine = computed(() => {
    const pending = awaitingBattleClose.value;
    if (pending == null) return false;
    const ids = [pending.playerId, pending.attackerPlayerId, pending.defenderPlayerId].map(String);
    return ids.includes(String(you.value)) || frozenSoleCloser() || soleCloser();
  });

  const live = computed(() =>
    isBattleParticipant(you.value) || spectating() || watchingBattle.value ? combat.value : null,
  );

  watch(
    [live, players],
    () => {
      if (!live.value) return;

      clearTimer();
      replay.value = null;
      settled.value = null;
      setBattleResultShown(false);
      setBattleResultSummary('');
      seenLive = 0;
      // бой новый — его итог ещё не показан
      seenFinish = null;
      snapshot.value = { combat: live.value, players: players.value };
    },
    { immediate: true },
  );

  watch(
    () => live.value?.effects,
    effects => {
      if (!live.value) return;
      const shown = (effects ?? []).reduce(
        (max, step, index) => (step?.status && step.status !== 'pending' ? index + 1 : max),
        0,
      );
      seenLive = Math.max(seenLive, shown);
    },
    { immediate: true, deep: true },
  );

  const cardsIn = list =>
    (list ?? []).flatMap(player => [...(player?.hand ?? []), ...(player?.discard ?? [])]);

  // Карты вскрытия несёт сама запись боя, но снимок «до действия» их не знает — смотрим и текущее состояние
  const cardsOfFinish = (finish, saved, current = []) => {
    const pool = [
      ...cardsIn(current),
      ...(saved?.players ?? []).flatMap(player => player.discard ?? []),
    ];

    return {
      attackCard:
        cardByKey(finish?.attackCardId, [finish?.attackCard, saved?.combat?.attackCard, ...pool]) ??
        null,
      defenseCard:
        cardByKey(finish?.defenseCardId, [
          finish?.defenseCard,
          saved?.combat?.defenseCard,
          ...pool,
        ]) ?? null,
    };
  };

  /**
   * Участники боя. Снимок «до действия» знает их, а запись боя знает всегда — и это единственный
   * источник, когда снимка нет (страницу перезагрузили посреди итога): без ролей окно не понимает,
   * чья это битва, и не показывает ни сторон, ни кнопки «Закрыть».
   */
  const rolesOf = (saved, finish) => ({
    attackerPlayerId: saved?.combat?.attackerPlayerId ?? finish?.attackerPlayerId,
    defenderPlayerId: saved?.combat?.defenderPlayerId ?? finish?.defenderPlayerId,
    attackerFighterId: saved?.combat?.attackerFighterId ?? finish?.attackerFighterId,
    targetFighterId: saved?.combat?.targetFighterId ?? finish?.targetFighterId,
  });

  const battleOf = (saved, finish, current = []) => {
    const { attackCard, defenseCard } = cardsOfFinish(finish, saved, current);
    const effects = finish?.effects ?? [];
    const damage =
      Number(finish?.combatDamage) > 0
        ? { fighterId: String(finish.targetFighterId), amount: Number(finish.combatDamage) }
        : null;

    return {
      battle: {
        ...rolesOf(saved, finish),
        ...(saved?.combat ?? {}),
        attackCard,
        defenseCard,
        attackValue: finish.attackValue,
        defenseValue: finish.defenseValue,
        turnAttackBonus: Number(
          finish?.turnAttackBonus ?? saved?.combat?.turnAttackBonus,
        ) || 0,

        effects,
        stage: 'close',
      },
      players: saved?.players ?? current,
      cards: cardsIn(current),
      effects,
      damage,
    };
  };

  /**
   * Оба участника битвы выбыли из партии (герои погибли друг против друга), а партия идёт дальше:
   * закрывать окно итога некому — оба участника уже смотрят окно поражения, а остальным движок
   * держит ход. Смерть всех героев за столом — не этот случай: там партия кончается, и окно живёт
   * как обычно (просьба владельца).
   */
  const bothSidesOut = (battle, list = []) => {
    const ids = [battle?.attackerPlayerId, battle?.defenderPlayerId];
    if (ids.length !== 2 || ids.some(id => id == null)) return false;
    const inGame = id => {
      const player = (list ?? []).find(entry => String(entry?.id) === String(id));
      return player != null && heroAliveOf(player);
    };
    return !inGame(ids[0]) && !inGame(ids[1]) && (list ?? []).some(entry => heroAliveOf(entry));
  };

  // Итог битвы остаётся на экране: его убирают кнопка «Закрыть» и круглая кнопка действия
  const persist = record => {
    clearTimer();
    replay.value = null;
    setBattleResultShown(true);
    // кто закрывает этот итог, решается один раз — в момент показа боя (см. `frozenSoleCloser`).
    // Список берём из живой проекции, а пока она пуста — из записи боя: иначе признак терялся бы вместе
    // с ещё не пришедшим view, и «Закрыть» пропадала
    const soleIds = soleHumanPlayerIds(players.value.length ? players.value : record.players);
    settled.value = {
      battle: record.battle,
      players: record.players,
      damage: record.damage,
      soleCloserIds: soleIds,
    };
    setBattleResultSummary(battleSummaryOf(result.value));
    // Единственный аккаунт-человек в партии против ботов закрывает и свой бой, и бой двух ботов — ждать
    // здесь некого, поэтому таймера нет вовсе (просьба владельца, m00010 п.2). В столе, где живых
    // аккаунтов несколько, итог ждёт «Закрыть» от человека, а `TIMEOUTS.battleResultFallback` — страховка
    // на случай, что он ушёл от стола.
    if (soleIds.some(id => id === String(you.value))) return;
    if (!battleSideOfMine()) later(TIMEOUTS.botBattleRead, dismiss);
    else if (bothSidesOut(record.battle, players.value)) {
      later(TIMEOUTS.battleResultBothDead, dismiss);
    } else later(TIMEOUTS.battleResultFallback, dismiss);
  };

  const advance = () => {
    const current = replay.value;
    if (!current) return;

    if (current.phase === 'reveal') {
      current.phase = 'steps';
      advance();
      return;
    }

    if (current.index + 1 < current.effects.length) {
      current.index += 1;
      later(duration('battleStep'), advance);
      return;
    }
    if (current.damage) {
      current.phase = 'damage';
      later(duration('battleDamage'), () => persist(current));
      return;
    }
    persist(current);
  };

  const play = (saved, finish) => {
    setBattleResultShown(true);
    const record = battleOf(saved, finish, players.value);

    if (record.effects.length === 0 && !record.damage) {
      persist(record);
      return;
    }

    // шаги, которые игрок уже видел вживую, не проигрываем заново: проход продолжается с паузы
    const resume = Math.min(seenLive, record.effects.length);
    if (resume > 0) {
      replay.value = { ...record, index: resume, phase: 'steps' };
      later(duration('battleStep'), advance);
      return;
    }

    replay.value = { ...record, index: -1, phase: 'reveal' };
    later(duration('battleReveal'), advance);
  };

  /**
   * Приметы записи боя строкой: по ней видно, что итог уже показан. Сравнивать сам объект нельзя —
   * проекция собирается заново на каждое действие, и та же запись приходит новым объектом: окно
   * проигрывало бы один и тот же итог после каждого клика.
   */
  const finishKey = finish =>
    [
      finish?.attackerPlayerId,
      finish?.defenderPlayerId,
      finish?.attackerFighterId,
      finish?.targetFighterId,
      finish?.attackValue,
      finish?.defenseValue,
      finish?.combatDamage,
      finish?.attackCardId,
      finish?.defenseCardId,
      (finish?.effects ?? []).map(step => `${step.order}:${step.status}:${step.damage ?? 0}`),
    ].join('|');

  watch([combat, lastCombat], () => {
    if (combat.value || !lastCombat.value) return;
    const finish = lastCombat.value;
    const key = finishKey(finish);
    if (seenFinish === key) return;
    const saved = snapshot.value;
    seenFinish = key;
    // Итог, который ждёт кнопки «Закрыть», показываем даже без снимка «до действия»: страницу могли
    // перезагрузить посреди итога, и окна, которым закрывают бой, не было бы вовсе.
    if (saved == null && !awaitingCloseMine.value) return;
    // Чужая битва (бой двух компьютеров) — тоже с итогом: иначе окно мелькало секундой, и ни карт,
    // ни свойств было не прочитать (замечание владельца).
    play(saved, finish);
  });

  /**
   * Застрявший итог: движок держит ход за `awaitingBattleClose`, а записи боя нет вовсе — показать нечего,
   * и закрыть бой нечем. Так остались партии, сыгранные до правки `SET_ACTIONS { to }` (свойство снимало
   * `lastCombat`): карты и клик по колоде мертвы, окна нет. Закрываем такой бой сами — это и есть «Закрыть».
   */
  watch(
    [awaitingBattleClose, combat, lastCombat],
    () => {
      if (!awaitingCloseMine.value) return;
      if (combat.value || lastCombat.value) return;
      void onCloseBattle();
    },
    { immediate: true },
  );

  const model = computed(() => {
    if (live.value) {
      return { combat: live.value, players: players.value, replay: false };
    }
    if (replay.value) {
      return { combat: replay.value.battle, players: replay.value.players, replay: true };
    }
    if (settled.value) {
      return { combat: settled.value.battle, players: settled.value.players, replay: false };
    }
    return null;
  });

  /**
   * Своя ли это битва: окно открыто всем (и зрителю тоже), а закрывает его только сторона боя.
   * Считается по показанной битве, а не по `awaitingBattleClose`: компьютер закрывает бой сам, и
   * ожидание к моменту щелчка может быть уже снято.
   */
  const battleSideOfMine = () => {
    const shown = model.value?.combat ?? null;
    if (shown == null) return false;
    return [shown.attackerPlayerId, shown.defenderPlayerId].some(
      id => id != null && String(id) === String(you.value),
    );
  };

  const damageShown = computed(() =>
    replay.value ? replay.value.phase === 'damage' : Boolean(settled.value),
  );

  const sides = computed(() =>
    battleSides(
      model.value?.combat ?? null,
      damageShown.value ? players.value : (model.value?.players ?? []),
    ),
  );

  const steps = computed(() =>
    battleSteps(model.value?.combat ?? null, model.value?.players ?? [], statusInfo),
  );

  // Карты вскрыты: только с этого момента окно знает, есть ли у них свойства
  const revealed = computed(() => {
    if (replay.value) return replay.value.phase !== 'reveal';
    if (live.value) return ['reveal', 'resolve', 'close'].includes(String(live.value.stage ?? ''));
    return Boolean(settled.value);
  });

  const shownSteps = computed(() => {
    if (!model.value) return 0;
    if (!replay.value) return steps.value.length;
    if (replay.value.phase === 'reveal') return 0;
    return replay.value.phase === 'damage' ? steps.value.length : replay.value.index;
  });

  const activeStepIndex = computed(() => {
    if (!model.value) return -1;
    if (replay.value) return replay.value.phase === 'reveal' ? -1 : replay.value.index;
    const waiting = steps.value.findIndex(step => step.status === 'waiting');
    return waiting >= 0 ? waiting : steps.value.length - 1;
  });

  const activeMoments = computed(() => {
    const current = model.value?.combat ?? null;
    if (replay.value) {
      return [replay.value.effects[replay.value.index]?.moment ?? null].filter(Boolean);
    }
    const step = steps.value[activeStepIndex.value];
    if (step?.moment && step.status === 'waiting') return [step.moment];
    return momentsOfStage(current?.stage);
  });

  const outcome = computed(() => battleOutcome(model.value?.combat ?? null));

  // урон свойств — отдельное слагаемое рядом с уроном карт: «урон 0 + 2» значит «карты 0, свойства 2»
  const effectDamage = computed(() => steps.value.reduce((total, step) => total + step.damage, 0));

  const numbers = computed(() => {
    const current = model.value?.combat ?? null;
    if (current?.attackValue == null || current?.defenseValue == null) return null;
    return {
      attack: Number(current.attackValue),
      defense: Number(current.defenseValue),
      damage: outcome.value?.combatDamage ?? 0,
      effectDamage: effectDamage.value,
    };
  });

  // Урон стороны — по записи боя: снятое свойствами и картами минус лечение внутри битвы.
  // Вылеченный после битвы боец урона не получает, поэтому строки «урон N» у него нет вовсе.
  const taken = computed(() => {
    const out = {};
    if (!damageShown.value) return out;

    const byFighter = new Map();
    for (const step of steps.value) {
      for (const hit of step.hurt) {
        const key = String(hit.fighterId);
        byFighter.set(key, (byFighter.get(key) ?? 0) + (Number(hit.amount) || 0));
      }
      for (const heal of step.heal ?? []) {
        const key = String(heal.fighterId);
        byFighter.set(key, (byFighter.get(key) ?? 0) - (Number(heal.amount) || 0));
      }
    }

    const outcomeValue = outcome.value;
    const loser = outcomeValue?.winner
      ? outcomeValue.winner === 'attacker'
        ? 'defender'
        : 'attacker'
      : null;

    for (const side of sides.value) {
      let value = byFighter.get(String(side.fighterId)) ?? 0;
      if (side.side === loser) value += Number(outcomeValue.combatDamage) || 0;
      out[side.side] = Math.max(0, value);
    }
    return out;
  });

  // Итог: только урон по сторонам — числа боя и слагаемые уже не пишем, их видно по свойствам
  const result = computed(() => {
    const nums = numbers.value;
    const outcomeValue = outcome.value;
    if (!nums || !outcomeValue) return null;

    const list = sides.value.map(side => ({
      key: side.side,
      name: side.fighterName,
      damage: Number(taken.value[side.side]) || 0,
    }));

    // раскрытие колоды — тоже итог битвы: о нём узнают и те, кто в ней не участвовал
    const reveals = steps.value.flatMap(step => step.reveal ?? []);

    return {
      damage: list.reduce((total, side) => total + side.damage, 0),
      sides: list,
      reveals,
    };
  });

  const damage = computed(() => {
    if (replay.value) return damageShown.value ? replay.value.damage : null;
    return settled.value?.damage ?? null;
  });

  // Мечи стоят в окне с самого начала боя — и в фазе защиты, пока защитник думает (решение владельца):
  // раньше они появлялись только после вскрытия защиты
  const showSwords = computed(() => Boolean(model.value?.combat));

  const boost = computed(() => {
    const current = model.value?.combat ?? null;
    if (!current) return null;
    const pools = [
      current.attackCard,
      current.defenseCard,
      ...(model.value?.cards ?? []),
      ...(model.value?.players ?? []).flatMap(player => player.discard ?? []),
    ];

    const fromSteps = [...(current.effects ?? [])]
      .reverse()
      .find(step => (step.cards ?? []).length > 0);
    if (fromSteps) {
      const card = cardByKey(fromSteps.cards[fromSteps.cards.length - 1], pools);
      if (card) return { card, side: fromSteps.side === 'defender' ? 'defender' : 'attacker' };
    }

    const choice = current.choice;

    if (choice?.effect === 'bonus' && choice.picked?.length) {
      const card = cardByKey(choice.picked[choice.picked.length - 1], pools);
      if (card) {
        return { card, side: choice.side === 'defense' ? 'defender' : 'attacker' };
      }
    }
    return null;
  });

  const asking = computed(() => {
    const current = combat.value;
    const choice = current?.choice;
    if (choice && String(choice.playerId) === String(you.value)) {
      return { kind: choice.effect === 'movement' ? 'movement' : 'choice', card: askingCard.value };
    }

    const window = targeting.value;
    if (window && String(window.playerId) === String(you.value)) {
      return { kind: window.kind ?? 'fighters', card: askingCard.value };
    }
    if (movement.value) return { kind: 'movement', card: askingCard.value };
    return null;
  });

  const visible = computed(
    () =>
      (Boolean(combat.value) && defenderChosen.value && isBattleParticipant(you.value)) ||
      isBattleSide(replay.value?.battle ?? null, you.value) ||
      isBattleSide(settled.value?.battle ?? null, you.value) ||
      // досмотр: окно битвы ботов живёт как у участника — и во время боя, и на итоге
      (spectating() && model.value != null) ||
      // чужая битва: окно видят все, кто смотрит партию, — и пока бой идёт, и на его итоге.
      // Карты и числа после вскрытия открыты всем, а итог держится своим таймером
      (foreignBattle(model.value?.combat) && model.value != null),
  );

  const finished = computed(() => Boolean(settled.value));

  /**
   * Итог битвы закрывает её участник; зритель боя ботов только снимает окно. Исключение — единственный
   * аккаунт-человек в партии против ботов: он закрывает бой любым своим местом (m-п.2).
   */
  const canCloseBattle = () => awaitingCloseMine.value;

  const dismiss = () => {
    clearTimer();
    // «Закрываю ли я этот бой» решается до чистки: признак живёт в самом итоге (`settled`)
    const closing = canCloseBattle();
    replay.value = null;
    settled.value = null;
    setBattleResultShown(false);
    setBattleResultSummary('');
    seenLive = 0;
    // закрытие окна — это конец действия: движок держит ход за атакующим, пока не придёт этот клик.
    // Зритель боя ботов клика не шлёт: ход закрывает сам компьютер своим `UI_CLOSE_BATTLE`.
    if (closing) void onCloseBattle();
  };

  registerBattleDismiss(dismiss);

  return {
    visible,
    sides,
    steps,
    shownSteps,
    activeStepIndex,
    activeMoments,
    stage: computed(() => model.value?.combat?.stage ?? null),
    stageLabel: computed(() => battleStageLabel(model.value?.combat?.stage)),
    outcome,
    numbers,
    result,
    taken,
    revealed,
    damage,
    showSwords,
    boost,
    asking,
    finished,
    replayActive: computed(() => Boolean(replay.value)),
    live: computed(() => Boolean(live.value)),
    // «Закрыть» есть у участника битвы и у единственного аккаунта-человека в партии против ботов: он
    // закрывает и бой двух компьютеров (m-п.2), сколько бы героев ни взял; зритель в hotseat окно
    // только снимает
    canClose: computed(() => battleSideOfMine() || frozenSoleCloser() || soleCloser()),
    dismiss,
    skip: () => {
      if (!replay.value) return;
      persist(replay.value);
    },
  };
};

export default useBattleView;
