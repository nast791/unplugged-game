import { fighterStatuses, statusCardValueDelta } from '#shared/constants/statuses.js';
import { cardBonus, cardValue } from '#shared/helpers/cards.js';
import { cardType } from '~/constants/cards.js';
import {
  cardPropertyText,
  healthTone,
  hpLabel,
  hpPercent,
  playerLabel,
} from '../game/useGameHelpers.js';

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
    playerId: playerId == null ? null : String(playerId),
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

const healthSuffix = (entry, verb) => {
  const hp = Number(entry?.hp);
  if (!Number.isFinite(hp)) return '';
  if (hp <= 0) return ' (погиб)';
  const maxHp = Number(entry?.maxHp);
  return Number.isFinite(maxHp) ? ` (${verb} ${hp}/${maxHp})` : ` (${verb} ${hp})`;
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
    parts.push({
      text: `${hit.name || 'боец'}: урон ${hit.amount}${healthSuffix(hit, 'осталось')}`,
    });
  }
  for (const heal of step.heal ?? []) {
    parts.push({
      text: `${heal.name || 'боец'}: лечение ${heal.amount}${healthSuffix(heal, 'стало')}`,
      tone: 'text-info',
    });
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
        valueKind: 'status',
        valueSide: side,
        valueDelta: delta,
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
      valueKind: 'bonus',
      valueSide: 'attacker',
      valueDelta: bonus,
    },
  ];
};

export const battleSteps = (combat, players = [], statusInfo = () => null) => {
  const groups = new Map();

  // В ленте свойства одной карты идут в порядке правил карты, а шаги «после битвы» остаются в конце:
  // у «Счёта ударов» так защита оказывается раньше 2-го и 3-го действия, хотя их моменты разные.
  const ordered = (combat?.effects ?? []).map((effect, index) => ({ effect, index }));
  const cardGroups = new Map();
  for (const entry of ordered) {
    if (entry.effect.moment === 'afterCombat') continue;
    const key = `${entry.effect.side}|${entry.effect.cardId}`;
    if (!cardGroups.has(key)) cardGroups.set(key, []);
    cardGroups.get(key).push(entry);
  }
  for (const cardGroup of cardGroups.values()) {
    if (cardGroup.length < 2) continue;
    if (cardGroup.some(entry => !Number.isFinite(Number(entry.effect.ruleOrder)))) continue;
    const sorted = [...cardGroup].sort(
      (left, right) =>
        Number(left.effect.ruleOrder) - Number(right.effect.ruleOrder) ||
        left.index - right.index,
    );
    cardGroup.forEach((slot, index) => {
      ordered[slot.index] = sorted[index];
    });
  }

  const steps = ordered.map(({ effect: step }, index) => {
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
    // лечение показываем отдельной строкой результата, а не вычитаем из урона
    const heal = (Array.isArray(step.heal) ? step.heal : []).map(entry => ({
      ...entry,
      name: fighterNameOf(players, entry.fighterId),
    }));
    // текст правила приходит из движка: у веток одного свойства он свой, угадывать по номеру нельзя
    const resultParts = stepResultParts({ ...step, hurt, heal });
    const sameSteps = (combat?.effects ?? []).filter(
      entry =>
        entry.side === step.side &&
        entry.moment === step.moment &&
        String(entry.cardId) === String(step.cardId),
    );
    // тот же ключ, что движок кладёт в awaitingStep: по нему строка подсказки находит свой шаг
    const rawKey = `${step.side}|${step.moment}|${step.cardId}|${sameSteps.indexOf(step)}`;

    return {
      key: `${step.order ?? index + 1}-${side}-${step.moment}-${step.cardId}`,
      rawKey,
      picked: Array.isArray(step.picked) ? [...step.picked] : [],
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
      attackValue: step.attackValue ?? null,
      defenseValue: step.defenseValue ?? null,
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
