import { zoneCards } from '#shared/helpers/base.js';
import { cardBonus, cardKey, cardValue } from '#shared/helpers/cards.js';
import { nodeAllTerrains } from '#shared/helpers/placement.js';
import { stepsBetween } from '#shared/helpers/mapGenerator.js';
import { plural } from '#shared/helpers/plural.js';
import { fighterStatuses, statusCardValueDelta } from '#shared/constants/statuses.js';
import { statuses } from './content/statuses/index.js';
import { terrainName } from './content/terrains/index.js';

const CARD_TYPE_LABELS = {
  attack: 'атака',
  defense: 'защита',
  hybrid: 'гибрид',
  effect: 'эффект',
};

const MOMENT_PREFIXES = [
  { moment: 'immediately', prefix: 'МГНОВЕННО' },
  { moment: 'duringCombat', prefix: 'ВО ВРЕМЯ БИТВЫ' },
  { moment: 'afterCombat', prefix: 'ПОСЛЕ БИТВЫ' },
  { moment: 'turnStart', prefix: 'НАЧАЛО ХОДА' },
  { moment: 'turnEnd', prefix: 'КОНЕЦ ХОДА' },
];
const MOMENT_PATTERN = new RegExp(`(?:${MOMENT_PREFIXES.map(entry => entry.prefix).join('|')})\\s*:`);

const CARD_TYPE = type => CARD_TYPE_LABELS[String(type ?? '')] ?? String(type ?? '');
const logEntryId = log => (Number(log.seq) || 0) + 1;

const emptyLog = () => ({
  seq: 0,
  entries: [],
  round: null,
  turn: null,
  lastSkillKey: null,
  keyEvents: [],
});

export const normalizeGameLog = raw => {
  const log = emptyLog();
  if (!raw || typeof raw !== 'object') return log;
  log.entries = Array.isArray(raw.entries) ? raw.entries.map(entry => ({ ...entry })) : [];
  log.seq =
    Number(raw.seq) ||
    log.entries.reduce((max, entry) => Math.max(max, Number(entry.id) || 0), 0);
  log.round = raw.round ?? null;
  log.turn = raw.turn ?? null;
  log.lastSkillKey = raw.lastSkillKey ?? null;
  log.keyEvents = Array.isArray(raw.keyEvents)
    ? raw.keyEvents.map(event => ({ ...event }))
    : [];
  return log;
};

const fightersOfPlayer = player => [
  ...(player?.fighters ?? []),
  ...(player?.lost ?? []),
];
const allFighters = players => (players ?? []).flatMap(fightersOfPlayer);
const findPlayer = (players, playerId) =>
  (players ?? []).find(player => String(player.id) === String(playerId)) ?? null;
const heroOfPlayer = player => fightersOfPlayer(player).find(fighter => fighter.type === 'hero') ?? null;
const heroNameOfPlayer = player =>
  String(heroOfPlayer(player)?.name ?? player?.name ?? player?.id ?? '');
const playerName = (players, playerId) => heroNameOfPlayer(findPlayer(players, playerId));
const findFighter = (players, fighterId) => {
  for (const player of players ?? []) {
    for (const fighter of fightersOfPlayer(player)) {
      if (String(fighter.id) === String(fighterId)) return { player, fighter };
    }
  }
  return null;
};
const fighterName = (players, fighterId) =>
  String(findFighter(players, fighterId)?.fighter?.name ?? fighterId);
const fighterGender = fighter => String(fighter?.gender ?? '');
const healthMax = fighter => {
  const maxHp = Number(fighter?.startHp);
  return Number.isFinite(maxHp) ? maxHp : null;
};
const healthNote = (hp, maxHp, verb) => {
  const value = Number(hp);
  if (!Number.isFinite(value)) return '';
  if (value <= 0) return ' (погиб)';
  const max = Number(maxHp);
  return Number.isFinite(max) ? ` (${verb} ${value}/${max})` : ` (${verb} ${value})`;
};
const cellTerrain = (state, cellId) => {
  const node = (state?.map?.nodes ?? []).find(entry => String(entry.id) === String(cellId));
  if (!node) return '';
  return nodeAllTerrains(node)
    .map(id => terrainName(id))
    .filter(Boolean)
    .join('/');
};
const cellLabel = (state, cellId) => {
  const terrain = cellTerrain(state, cellId);
  return terrain ? `клетка ${cellId} (${terrain})` : `клетка ${cellId}`;
};

const cardTypeLabel = type => CARD_TYPE(type);
const cardLineText = (lead, card) =>
  `${lead}«${String(card?.title ?? card?.name ?? '')}» · ${cardTypeLabel(card?.type)} · значение ${Number(card?.value) || 0} · бонус ${Number(card?.bonus) || 0}`;

const cardPropertyText = (text, moment, index = 0) => {
  const marker = MOMENT_PREFIXES.find(entry => entry.moment === String(moment));
  if (!marker) return '';
  const source = String(text ?? '');
  const start = source.search(new RegExp(`${marker.prefix}\\s*:`, 'i'));
  if (start < 0) return '';
  const opening = source.slice(start).match(new RegExp(`${marker.prefix}\\s*:`, 'i'));
  const after = source.slice(start + (opening?.[0]?.length ?? 0));
  const next = after.search(MOMENT_PATTERN);
  const block = (next >= 0 ? after.slice(0, next) : after).trim();
  const sentences = block.match(/[^.!?]+[.!?]*/g)?.map(sentence => sentence.trim()).filter(Boolean) ?? [];
  if (!sentences.length) return '';
  return sentences[Math.min(Math.max(Number(index) || 0, 0), sentences.length - 1)];
};

const healthRows = (beforePlayers, afterPlayers, excludeIds = new Set()) => {
  const before = new Map(
    allFighters(beforePlayers).map(fighter => [
      String(fighter.id),
      {
        hp: Number(fighter.currentHp ?? 0),
        maxHp: healthMax(fighter),
        name: String(fighter.name ?? fighter.id),
      },
    ]),
  );
  const excluded = new Set([...excludeIds].map(String));
  for (const player of afterPlayers ?? []) {
    for (const fighter of player.lost ?? []) {
      if (fighter.removedWithHero === true) excluded.add(String(fighter.id));
    }
  }
  const rows = [];
  for (const fighter of allFighters(afterPlayers)) {
    const id = String(fighter.id);
    if (excluded.has(id)) continue;
    const was = before.get(id);
    if (!was) continue;
    const hp = Number(fighter.currentHp ?? 0);
    if (hp < was.hp) {
      rows.push({
        type: 'damage',
        text: `${String(fighter.name ?? fighter.id)}: урон ${was.hp - hp}${healthNote(hp, healthMax(fighter) ?? was.maxHp, 'осталось')}`,
      });
    } else if (hp > was.hp) {
      rows.push({
        type: 'heal',
        text: `${String(fighter.name ?? fighter.id)}: лечение ${hp - was.hp}${healthNote(hp, healthMax(fighter) ?? was.maxHp, 'стало')}`,
      });
    }
  }
  return rows;
};

const lostFighters = (beforePlayers, afterPlayers) => {
  const aliveBefore = new Set(
    (beforePlayers ?? []).flatMap(player => (player.fighters ?? []).map(fighter => String(fighter.id))),
  );
  const lostAfter = new Set(
    (afterPlayers ?? []).flatMap(player =>
      (player.lost ?? [])
        .filter(fighter => fighter.removedWithHero !== true)
        .map(fighter => String(fighter.id)),
    ),
  );
  return allFighters(beforePlayers)
    .filter(fighter => aliveBefore.has(String(fighter.id)) && lostAfter.has(String(fighter.id)))
    .map(fighter => ({
      fighterId: String(fighter.id),
      name: String(fighter.name ?? fighter.id),
      hp: Number(fighter.currentHp ?? 0),
    }));
};

const revivedFighters = (beforePlayers, afterPlayers) => {
  const lostBefore = new Set(
    (beforePlayers ?? []).flatMap(player => (player.lost ?? []).map(fighter => String(fighter.id))),
  );
  const result = [];
  for (const player of afterPlayers ?? []) {
    for (const fighter of player.fighters ?? []) {
      if (lostBefore.has(String(fighter.id))) result.push({ player, fighter });
    }
  }
  return result;
};

const positionChanges = (beforePlayers, afterPlayers, state) => {
  const before = new Map(
    allFighters(beforePlayers)
      .filter(fighter => fighter.currentPosition != null)
      .map(fighter => [String(fighter.id), String(fighter.currentPosition)]),
  );
  const rows = [];
  for (const fighter of allFighters(afterPlayers)) {
    const id = String(fighter.id);
    if (fighter.currentPosition == null || !before.has(id)) continue;
    const from = before.get(id);
    const to = String(fighter.currentPosition);
    if (from === to) continue;
    rows.push({
      fighterId: id,
      name: String(fighter.name ?? fighter.id),
      from,
      text: `${cellLabel(state, from)} → ${cellLabel(state, to)}.`,
    });
  }
  return rows;
};

const reviveText = (fighter, state) => {
  const verb = fighterGender(fighter) === 'female' ? 'возвращена' : 'возвращён';
  const position =
    fighter.currentPosition == null
      ? ''
      : ` на ${cellLabel(state, fighter.currentPosition).replace(/^клетка/, 'клетку')}`;
  const hp = Number(fighter.currentHp ?? 0);
  const maxHp = healthMax(fighter);
  const health = maxHp != null ? `${hp}/${maxHp}` : String(hp);
  return `${String(fighter.name ?? fighter.id)} ${verb}${position}, здоровье ${health}.`;
};

const drawRows = (beforePlayers, afterPlayers) => {
  const rows = [];
  for (const afterPlayer of afterPlayers ?? []) {
    const beforePlayer = findPlayer(beforePlayers, afterPlayer.id);
    if (!beforePlayer) continue;
    const beforeHand = new Set(zoneCards(beforePlayer.hand).map(card => cardKey(card)));
    const fresh = zoneCards(afterPlayer.hand).filter(card => !beforeHand.has(cardKey(card)));
    const deckBefore = zoneCards(beforePlayer.deck).length;
    const deckAfter = zoneCards(afterPlayer.deck).length;
    const drawn = Math.min(fresh.length, Math.max(0, deckBefore - deckAfter));
    if (drawn <= 0) continue;
    const hero = heroOfPlayer(afterPlayer);
    const verb = fighterGender(hero) === 'female' ? 'взяла' : 'взял';
    rows.push({
      playerId: String(afterPlayer.id),
      text: `${heroNameOfPlayer(afterPlayer)} ${verb} ${drawn} ${plural(drawn, 'карту', 'карты', 'карт')} из колоды.`,
    });
  }
  return rows;
};

const zoneChangeRows = (beforePlayers, afterPlayers, excludeKeys = new Set()) => {
  const rows = [];
  const excluded = new Set([...excludeKeys].filter(Boolean).map(String));
  for (const afterPlayer of afterPlayers ?? []) {
    const beforePlayer = findPlayer(beforePlayers, afterPlayer.id);
    if (!beforePlayer) continue;
    const beforeDiscard = zoneCards(beforePlayer.discard);
    const afterDiscard = zoneCards(afterPlayer.discard);
    const beforeDiscardKeys = new Set(beforeDiscard.map(card => cardKey(card)));
    const afterDiscardKeys = new Set(afterDiscard.map(card => cardKey(card)));
    const afterDeckKeys = new Set(zoneCards(afterPlayer.deck).map(card => cardKey(card)));
    const afterHandKeys = new Set(zoneCards(afterPlayer.hand).map(card => cardKey(card)));
    for (const card of afterDiscard) {
      const key = cardKey(card);
      if (beforeDiscardKeys.has(key) || excluded.has(String(key))) continue;
      rows.push({ type: 'text', text: `В сброс ушла карта ${cardLineText('', card)}` });
    }
    for (const card of beforeDiscard) {
      const key = cardKey(card);
      if (afterDiscardKeys.has(key)) continue;
      if (afterDeckKeys.has(key)) {
        rows.push({
          type: 'text',
          text: `Карта ${cardLineText('', card)} возвращена из сброса в колоду.`,
        });
      } else if (afterHandKeys.has(key)) {
        rows.push({
          type: 'text',
          text: `Карта ${cardLineText('', card)} возвращена из сброса в руку.`,
        });
      }
    }
  }
  return rows;
};

const itemStateInfo = (item, stateId) =>
  (item?.states ?? []).find(entry => String(entry?.id) === String(stateId)) ?? null;
const itemIcon = item => {
  const own = itemStateInfo(item, item?.state);
  return String(own?.src ?? (item?.states ?? []).find(entry => entry?.src)?.src ?? '') || null;
};

const itemEntries = (beforePlayers, afterPlayers) => {
  const entries = [];
  for (const afterPlayer of afterPlayers ?? []) {
    const beforePlayer = findPlayer(beforePlayers, afterPlayer.id);
    if (!beforePlayer) continue;
    const ownerId = String(afterPlayer.id);
    const ownerName = heroNameOfPlayer(afterPlayer);
    const beforeItems = beforePlayer.items ?? [];
    const afterItems = afterPlayer.items ?? [];
    const groups = [...new Set(afterItems.map(item => String(item.group ?? item.id)))];
    for (const group of groups) {
      const wasItems = beforeItems.filter(item => String(item.group ?? item.id) === group);
      const nowItems = afterItems.filter(item => String(item.group ?? item.id) === group);
      if (!wasItems.length || !nowItems.length) continue;
      const sample = nowItems[0];
      const display = String(sample.display ?? '');
      if (display === 'counter') {
        const visible = items =>
          items.filter(item => itemStateInfo(item, item.state)?.visibility !== 'hidden').length;
        const was = visible(wasItems);
        const now = visible(nowItems);
        if (was !== now) {
          entries.push({
            kind: 'effect',
            action: null,
            playerId: ownerId,
            icon: itemIcon(sample),
            text: `${ownerName} — «${String(sample.name ?? group)}»: счётчик ${was} → ${now}`,
            rows: [],
          });
        }
        continue;
      }
      const transitions = new Map();
      for (const item of nowItems) {
        const beforeItem = wasItems.find(entry => String(entry.id) === String(item.id)) ?? wasItems[0];
        if (!beforeItem) continue;
        const nowState = itemStateInfo(item, item.state);
        if (nowState?.visibility === 'hidden') continue;
        const wasState = itemStateInfo(beforeItem, beforeItem.state);
        if (String(beforeItem.state) === String(item.state)) continue;
        const fromLabel = String(wasState?.label ?? beforeItem.state ?? '');
        const toLabel = String(nowState?.label ?? item.state ?? '');
        const icon = itemIcon(item);
        const key = `${fromLabel}|${toLabel}|${icon}`;
        const current = transitions.get(key) ?? { fromLabel, toLabel, icon, count: 0, name: '' };
        current.count += 1;
        current.name = current.name || String(item.name ?? group);
        transitions.set(key, current);
      }
      for (const transition of transitions.values()) {
        const count = transition.count > 1 ? ` (×${transition.count})` : '';
        entries.push({
          kind: 'effect',
          action: null,
          playerId: ownerId,
          icon: transition.icon,
          text: `${ownerName} — «${transition.name}»: статус «${transition.fromLabel}» → «${transition.toLabel}»${count}`,
          rows: [],
        });
      }
    }
  }
  return entries;
};

const movementGroups = movement => {
  const groups = new Map();
  for (const move of movement?.moves ?? []) {
    if (!move || move.fighterId == null) continue;
    const id = String(move.fighterId);
    const entry = groups.get(id) ?? {
      fighterId: id,
      from: movement?.origins?.[id] ?? move.from ?? null,
      to: move.to,
      path: [],
    };
    if (entry.from == null && move.from != null) entry.from = move.from;
    const cells =
      Array.isArray(move.route) && move.route.length ? move.route : [move.from, move.to];
    for (const cell of cells) {
      if (cell == null) continue;
      if (!entry.path.length || String(entry.path[entry.path.length - 1]) !== String(cell)) {
        entry.path.push(String(cell));
      }
    }
    entry.to = move.to;
    groups.set(id, entry);
  }
  return [...groups.values()];
};

const movementSteps = (movement, group, state) => {
  const nodes = state?.map?.nodes ?? [];
  let steps = 0;
  for (const move of movement?.moves ?? []) {
    if (String(move?.fighterId) !== String(group.fighterId)) continue;
    const route = Array.isArray(move.route) && move.route.length ? move.route : null;
    if (route) {
      steps += Math.max(0, route.length - 1);
      continue;
    }
    const distance = Number(stepsBetween(nodes, move.from, move.to));
    if (Number.isFinite(distance)) steps += distance;
  }
  return steps;
};

const movementText = (group, movement, state) => {
  const from = group.from ?? group.path[0] ?? '';
  const to = group.to ?? group.path[group.path.length - 1] ?? '';
  const distance = movementSteps(movement, group, state);
  const parts = [`${cellLabel(state, from)} → ${cellLabel(state, to)}`];
  if (movement?.teleport === true) parts.push('телепорт');
  else if (distance > 0) {
    parts.push(`${distance} ${plural(distance, 'шаг', 'шага', 'шагов')}`);
  }
  if (movement?.teleport !== true && group.path.length > 2) {
    parts.push(`путь ${group.path.join('→')}`);
  }
  return `${parts.join(', ')}.`;
};

const movementRows = (movement, beforePlayers, afterPlayers, state) => {
  const groups = movementGroups(movement);
  if (!groups.length) return [];
  const rows = [];
  if (movement?.card?.title && Number(movement.bonus) > 0) {
    rows.push({
      type: 'text',
      text: `Сброшена карта «${String(movement.card.title)}» на усиление перемещения: +${Number(movement.bonus) || 0}.`,
    });
  }
  for (const group of groups) {
    rows.push({
      type: 'text',
      label: `${fighterName(afterPlayers, group.fighterId)}: `,
      text: movementText(group, movement, state),
    });
  }
  rows.push(...healthRows(beforePlayers, afterPlayers));
  return rows;
};

const battleStepResult = (step, names) => {
  const parts = [];
  const chosen = [];
  const chosenAliases = [];
  const addAliases = card => {
    const aliases = new Set();
    for (const value of [card?.key, card?.cardId, card?.optionId, card?.id]) {
      if (value != null && value !== '') aliases.add(String(value));
    }
    chosenAliases.push({ aliases, consumed: false });
  };
  for (const card of step.pickedCards ?? []) {
    chosen.push(card);
    addAliases(card);
  }
  for (const entry of step.cards ?? []) {
    if (!entry) continue;
    if (typeof entry === 'object') {
      chosen.push(entry);
      addAliases(entry);
      continue;
    }
    if (chosen.some(card => String(card?.key ?? card?.cardId ?? '') === String(entry))) continue;
    const known = (step.discarded ?? []).find(card => String(card?.key ?? '') === String(entry));
    if (known) {
      chosen.push(known);
      addAliases(known);
    }
  }
  const add = (text, extra = {}) => parts.push({ text, ...extra });
  for (const card of chosen) add(cardLineText('выбрана карта ', card));
  const hidden = Number(step.pickedHiddenCount) || 0;
  if (hidden > 0) add(`выбрано ${hidden} ${plural(hidden, 'карта', 'карты', 'карт')}`);
  if (!chosen.length && step.picked?.length) {
    add(`выбрано «${step.picked.join('», «')}»`);
  }
  for (const card of step.discarded ?? []) {
    if (!card?.title) continue;
    const key = card.key == null ? '' : String(card.key);
    const known = key
      ? chosenAliases.find(entry => !entry.consumed && entry.aliases.has(key))
      : null;
    if (known) {
      known.consumed = true;
      continue;
    }
    add(cardLineText('в сброс ушла карта ', card));
  }
  for (const reveal of step.reveal ?? []) {
    for (const card of reveal.cards ?? []) add(cardLineText('Раскрыта карта ', card));
  }
  for (const hit of step.hurt ?? []) {
    add(
      `${names.get(String(hit.fighterId)) ?? 'боец'}: урон ${hit.amount}${healthNote(hit.hp, hit.maxHp, 'осталось')}`,
    );
  }
  for (const heal of step.heal ?? []) {
    add(
      `${names.get(String(heal.fighterId)) ?? 'боец'}: лечение ${heal.amount}${healthNote(heal.hp, heal.maxHp, 'стало')}`,
      { tone: 'text-info' },
    );
  }
  return {
    text: parts.map(part => part.text).join('; '),
    resultParts: parts.flatMap((part, index) =>
      index ? [{ text: '; ' }, part] : [part],
    ),
  };
};

const orderedBattleEffects = combat => {
  const ordered = (combat?.effects ?? []).map((effect, index) => ({ effect, index }));
  const cardGroups = new Map();
  for (const entry of ordered) {
    if (entry.effect.moment === 'afterCombat') continue;
    const key = `${entry.effect.side}|${entry.effect.cardId}`;
    const group = cardGroups.get(key) ?? [];
    group.push(entry);
    cardGroups.set(key, group);
  }
  for (const group of cardGroups.values()) {
    if (group.length < 2) continue;
    if (group.some(entry => !Number.isFinite(Number(entry.effect.ruleOrder)))) continue;
    const sorted = [...group].sort(
      (left, right) =>
        Number(left.effect.ruleOrder) - Number(right.effect.ruleOrder) ||
        left.index - right.index,
    );
    group.forEach((slot, index) => {
      ordered[slot.index] = sorted[index];
    });
  }
  return ordered.map(entry => entry.effect);
};

const BATTLE_STEP_ROWS = {
  applied: { icon: 'lucide:check', tone: 'success' },
  pending: { icon: 'lucide:hourglass', tone: 'dim' },
  waiting: { icon: 'lucide:pause', tone: 'dim' },
  skipped: { icon: 'lucide:x', tone: 'dim' },
  declined: { icon: 'lucide:undo-2', tone: 'dim' },
  cancelled: { icon: 'lucide:ban', tone: 'brick' },
};

const battleRows = (combat, beforePlayers, afterPlayers, state) => {
  const rows = [];
  const names = new Map(allFighters([...(beforePlayers ?? []), ...(afterPlayers ?? [])]).map(fighter => [String(fighter.id), String(fighter.name ?? fighter.id)]));
  const targetName = fighterName(afterPlayers, combat?.targetFighterId);
  const defenderName = targetName || 'защитник';
  if (combat?.attackCard) {
    rows.push({
      type: 'card',
      role: 'attack',
      text: `${cardLineText('', combat.attackCard)} → ${defenderName}`,
    });
  }
  if (combat?.defenseCard) {
    rows.push({
      type: 'card',
      role: 'defense',
      text: `${defenderName} — ${cardLineText('', combat.defenseCard)}`,
    });
  } else if (combat?.defendedWithCard === false) {
    rows.push({ type: 'card', role: 'defense', text: `${defenderName} — без карты` });
  }

  for (const side of ['attacker', 'defender']) {
    const fighterId = side === 'attacker' ? combat?.attackerFighterId : combat?.targetFighterId;
    const card = side === 'attacker' ? combat?.attackCard : combat?.defenseCard;
    const holder = findFighter(beforePlayers, fighterId);
    const fighter = holder?.fighter;
    if (!fighter || !card) continue;
    const printed = cardValue(card);
    const actual = Math.max(0, printed + statusCardValueDelta(fighter));
    if (actual === printed) continue;
    for (const status of fighterStatuses(fighter)) {
      const delta = Number(status.cardValueDelta) || 0;
      if (!delta) continue;
      const worth = Math.max(0, printed + delta) - printed;
      if (!worth) continue;
      const title = String(statuses[status.id]?.title ?? status.id).toLowerCase();
      rows.push({
        type: 'hint',
        icon: 'lucide:eye-off',
        tone: status.tone === 'negative' ? 'brick' : 'success',
        text: `${String(fighter.name ?? fighter.id)}: ${title} — значение карты ${worth > 0 ? '+' : ''}${worth}`,
      });
    }
  }

  const beforeCombat = [];
  const afterCombat = [];
  const groups = new Map();
  for (const step of orderedBattleEffects(combat)) {
    const side = step.side === 'defender' ? 'defender' : 'attacker';
    const card = side === 'attacker' ? combat?.attackCard : combat?.defenseCard;
    const group = `${side}|${step.moment}`;
    const propertyIndex = groups.get(group) ?? 0;
    groups.set(group, propertyIndex + 1);
    const status = String(step.status ?? '');
    const meta = BATTLE_STEP_ROWS[status];
    if (!meta) continue;
    const property =
      step.text ?? (card ? cardPropertyText(card.text, step.moment, propertyIndex) : '');
    const owner = playerName(beforePlayers, side === 'attacker' ? combat?.attackerPlayerId : combat?.defenderPlayerId);
    const result = status === 'applied' ? battleStepResult(step, names) : null;
    const row = {
      type: 'hint',
      icon: meta.icon,
      tone: meta.tone,
      text: `${owner ? `${owner}. ` : ''}${String(property ?? '')}`,
      ...(result?.text ? { result: result.text, resultParts: result.resultParts } : {}),
    };
    if (step.moment === 'afterCombat') afterCombat.push(row);
    else beforeCombat.push(row);
  }

  const bonus = Number(combat?.turnAttackBonus) || 0;
  const attacker = findFighter(beforePlayers, combat?.attackerFighterId)?.fighter;
  const bonusRows =
    bonus > 0 && attacker
      ? [
          {
            type: 'hint',
            icon: 'lucide:plus',
            tone: 'success',
            text: `${String(attacker.name ?? attacker.id)}: следующая атака — значение карты +${bonus}`,
          },
        ]
      : [];

  rows.push(...beforeCombat, ...bonusRows, ...afterCombat);

  const hurt = new Map();
  const heal = new Map();
  const add = (map, fighterId, amount) => {
    if (fighterId == null || !amount) return;
    const key = String(fighterId);
    map.set(key, (map.get(key) ?? 0) + amount);
  };
  for (const step of combat?.effects ?? []) {
    for (const hit of step.hurt ?? []) add(hurt, hit.fighterId, Number(hit.amount) || 0);
    for (const entry of step.heal ?? []) add(heal, entry.fighterId, Number(entry.amount) || 0);
  }
  const cardDamage = Number(combat?.combatDamage) || 0;
  if (cardDamage > 0) add(hurt, combat?.targetFighterId, cardDamage);
  const health = new Map(Object.entries(combat?.health ?? {}));
  for (const [fighterId, info] of health) {
    if (info?.hp != null && info?.maxHp == null) {
      const fighter = findFighter(afterPlayers, fighterId)?.fighter;
      const maxHp = healthMax(fighter);
      if (maxHp != null) health.set(fighterId, { ...info, maxHp });
    }
  }
  if ([...hurt.values(), ...heal.values()].some(amount => amount > 0)) {
    rows.push({ type: 'divider' });
  }
  for (const [fighterId, amount] of hurt) {
    if (amount <= 0) continue;
    const info = health.get(fighterId) ?? {};
    rows.push({
      type: 'damage',
      text: `${fighterName(afterPlayers, fighterId)}: урон ${amount}${healthNote(info.hp, info.maxHp, 'осталось')}`,
    });
  }
  for (const [fighterId, amount] of heal) {
    if (amount <= 0) continue;
    const info = health.get(fighterId) ?? {};
    rows.push({
      type: 'heal',
      text: `${fighterName(afterPlayers, fighterId)}: лечение ${amount}${healthNote(info.hp, info.maxHp, 'стало')}`,
    });
  }

  const revivedIds = new Set(revivedFighters(beforePlayers, afterPlayers).map(entry => String(entry.fighter.id)));
  for (const change of positionChanges(beforePlayers, afterPlayers, state)) {
    if (revivedIds.has(change.fighterId)) continue;
    rows.push({ type: 'move', label: `${change.name}: `, text: change.text });
  }
  for (const draw of drawRows(beforePlayers, afterPlayers)) {
    rows.push({ type: 'text', text: draw.text });
  }
  return rows;
};

const battleEntry = (pending, next) => {
  const combat = next?.lastCombat;
  if (!combat) return null;
  const beforePlayers = pending.beforePlayers ?? [];
  const battlePlayers = pending.battlePlayers ?? next.players ?? [];
  return {
    kind: 'battle',
    action: pending.action?.number ?? null,
    playerId: pending.action?.playerId ?? combat.attackerPlayerId ?? null,
    playerIds: [
      ...new Set(
        [pending.action?.playerId, combat.attackerPlayerId, combat.defenderPlayerId]
          .filter(value => value != null)
          .map(String),
      ),
    ],
    text: '',
    rows: battleRows(combat, beforePlayers, battlePlayers, next),
  };
};

const movementEntry = (pending, next) => {
  const movement = pending.movement;
  const groups = movementGroups(movement);
  const beforePlayers = pending.beforePlayers ?? [];
  const afterPlayers = next.players ?? [];
  const rows = groups.length
    ? movementRows(movement, beforePlayers, afterPlayers, next)
    : healthRows(beforePlayers, afterPlayers);
  for (const draw of drawRows(beforePlayers, afterPlayers)) {
    rows.push({ type: 'text', text: draw.text });
  }
  const excluded = new Set(
    [movement?.card].filter(Boolean).map(card => cardKey(card)).filter(Boolean).map(String),
  );
  rows.push(...zoneChangeRows(beforePlayers, afterPlayers, excluded));
  return {
    kind: 'move',
    action: pending.action?.number ?? null,
    playerId: pending.action?.playerId ?? null,
    text: '',
    rows,
  };
};

const effectEntry = (pending, next) => {
  const card = pending.card;
  if (!card) return null;
  const rows = [];
  if (pending.choices?.length) {
    rows.push({ type: 'text', text: `Выбрано: ${pending.choices.map(choice => `«${choice}»`).join(', ')}` });
  }
  if (card.text) rows.push({ type: 'text', text: String(card.text) });
  const movement = pending.movement;
  if (movement?.moves?.length) {
    const groups = movementGroups(movement);
    for (const group of groups) {
      rows.push({
        type: 'move',
        label: `${fighterName(next.players, group.fighterId)}: `,
        text: movementText(group, movement, next),
      });
    }
  }
  const reviveList = revivedFighters(pending.beforePlayers ?? [], next.players ?? []);
  const reviveIds = new Set(reviveList.map(entry => String(entry.fighter.id)));
  for (const entry of reviveList) {
    rows.push({ type: 'text', text: reviveText(entry.fighter, next) });
  }
  rows.push(...healthRows(pending.beforePlayers ?? [], next.players ?? [], reviveIds));
  for (const draw of drawRows(pending.beforePlayers ?? [], next.players ?? [])) {
    rows.push({ type: 'text', text: draw.text });
  }
  const excludedCards = new Set(
    [pending.card, pending.movement?.card]
      .filter(Boolean)
      .map(card => cardKey(card))
      .filter(Boolean)
      .map(String),
  );
  rows.push(...zoneChangeRows(pending.beforePlayers ?? [], next.players ?? [], excludedCards));
  const revived = new Set(reviveIds);
  for (const change of positionChanges(pending.beforePlayers ?? [], next.players ?? [], next)) {
    if (revived.has(change.fighterId)) continue;
    if (movement?.moves?.length) continue;
    rows.push({ type: 'move', label: `${change.name}: `, text: change.text });
  }
  return {
    kind: 'effect',
    action: pending.action?.number ?? null,
    playerId: pending.action?.playerId ?? null,
    text: `«${String(card.title ?? card.name ?? '')}»`,
    rows,
  };
};

const actionEntries = (pending, next) => {
  const kind = String(pending.action?.kind ?? '');
  if (kind === 'attack') {
    const entry = battleEntry(pending, next);
    return entry ? [entry] : [];
  }
  if (kind === 'movement') {
    const entry = movementEntry(pending, next);
    return entry ? [entry] : [];
  }
  if (kind === 'effect') {
    const entry = effectEntry(pending, next);
    return entry ? [entry] : [];
  }
  return [];
};

const headerPlan = (log, next) => {
  if (next?.hook !== 'turn' || !next?.turn) return { entries: [], round: log.round, turn: log.turn };
  const round = Number(next.round);
  const turnIndex = Number(next.turn.index);
  const playerId = next.turn.playerId == null ? '' : String(next.turn.playerId);
  if (!playerId) return { entries: [], round: log.round, turn: log.turn };
  const unknownRound = !Number.isFinite(round);
  const unknownTurn = !Number.isFinite(turnIndex);
  const turnKey = `${unknownRound ? '0' : round}:${unknownTurn ? '0' : turnIndex}:${playerId}`;
  const entries = [];
  const roundChanged = !unknownRound && log.round !== round;
  if (roundChanged) {
    entries.push(
      {
        kind: 'round',
        text: `Раунд ${round}`,
        rows: [],
      },
    );
  }
  if (roundChanged || log.turn !== turnKey) {
    entries.push({
      kind: 'turn',
      text: `Ход • ${playerName(next.players, playerId)}`,
      rows: [],
    });
  }
  return {
    entries,
    round: unknownRound ? log.round : round,
    turn: turnKey,
  };
};

const skillKeyOf = mark =>
  mark
    ? `${String(mark.playerId)}|${String(mark.skillId)}|${String(mark.moment)}|${String(mark.text ?? '')}`
    : null;

const handLimitRows = (beforePlayers, afterPlayers, skillPlayerId) => {
  const rows = [];
  const changed = [];
  const handLimitOf = player => player?.handLimit ?? player?.limitHand ?? null;
  for (const afterPlayer of afterPlayers ?? []) {
    const beforePlayer = findPlayer(beforePlayers, afterPlayer.id);
    if (!beforePlayer) continue;
    const beforeLimit = handLimitOf(beforePlayer);
    const afterLimit = handLimitOf(afterPlayer);
    if (beforeLimit == null && afterLimit == null) continue;
    if (Number(beforeLimit) === Number(afterLimit)) continue;
    changed.push({
      id: String(afterPlayer.id),
      name: heroNameOfPlayer(afterPlayer),
      from: beforeLimit,
      to: afterLimit,
    });
  }
  if (!changed.length) return rows;
  const opponents = changed.filter(entry => entry.id !== String(skillPlayerId));
  const froms = new Set(changed.map(entry => String(entry.from)));
  const tos = new Set(changed.map(entry => String(entry.to)));
  if (opponents.length && opponents.length === changed.length && froms.size === 1 && tos.size === 1) {
    rows.push(`лимит руки противников: ${[...froms][0]} → ${[...tos][0]}`);
  } else {
    for (const entry of changed) {
      rows.push(`${entry.name}: лимит руки ${entry.from} → ${entry.to}`);
    }
  }
  return rows;
};

const actionResultRow = (current, next, event, owner) => {
  const before = Number(current?.turn?.actionsLeft);
  const after = Number(next?.turn?.actionsLeft);
  if (
    String(event?.moment) !== 'picked' ||
    String(current?.turn?.playerId) !== String(next?.turn?.playerId) ||
    String(next?.turn?.playerId) !== String(event?.playerId) ||
    !Number.isFinite(before) ||
    !Number.isFinite(after) ||
    after === before
  ) {
    return null;
  }
  const delta = after - before;
  if (delta <= 0) return null;
  return `${heroNameOfPlayer(owner)} получает +${delta} ${plural(delta, 'действие', 'действия', 'действий')}`;
};

const ruleActionsOf = rule => {
  const actions = [];
  const visit = value => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!value || typeof value !== 'object') return;
    if (typeof value.action === 'string') actions.push(value);
    for (const key of ['then', 'else', 'otherwise', 'actions']) {
      if (value[key]) visit(value[key]);
    }
  };
  visit(rule?.then);
  visit(rule?.any);
  return actions;
};

const ruleProfile = rule => {
  const actions = ruleActionsOf(rule);
  const names = new Set(actions.map(action => String(action.action)));
  return {
    health: names.has('SET_HEALTH'),
    revive: names.has('REVIVE_FIGHTER'),
    actions: names.has('SET_ACTIONS'),
    items: names.has('SET_ITEM'),
    handLimit: names.has('SET_HAND_LIMIT'),
    positions: names.has('SWAP_FIGHTERS') || names.has('SET_FIGHTER_CELL'),
    draw: actions.some(action => action.action === 'SET_CARDS' && action.op === 'draw'),
    zones: actions.some(action => action.action === 'SET_CARDS' && action.op !== 'draw'),
    skillFlag: names.has('SET_SKILL'),
  };
};

const skillRuleForEvent = (skill, event) => {
  const rules = skill?.rules ?? [];
  const index = Number(event?.ruleIndex);
  if (Number.isInteger(index) && index >= 0 && rules[index]) return rules[index];
  if (event?.text != null) {
    const byText = rules.find(rule => rule.moment === event.moment && rule.text === event.text);
    if (byText) return byText;
  }
  return rules.find(rule => rule.moment === event.moment) ?? null;
};

const actionCardExclusions = (current, next, pending) => {
  const keys = new Set();
  const addCard = card => {
    if (!card) return;
    const key = cardKey(card);
    if (key && key !== 'undefined') keys.add(String(key));
  };
  const addEffects = effects => {
    for (const step of effects ?? []) {
      for (const card of step.pickedCards ?? []) addCard(card);
      for (const entry of step.cards ?? []) if (entry && typeof entry === 'object') addCard(entry);
      for (const card of step.discarded ?? []) addCard(card);
      for (const reveal of step.reveal ?? []) {
        for (const card of reveal.cards ?? []) addCard(card);
      }
    }
  };
  addCard(pending?.card);
  addCard(pending?.movement?.card);
  for (const state of [current, next]) {
    addCard(state?.effectReveal?.card);
    for (const group of [state?.combat, state?.lastCombat, state?.effect]) {
      if (!group) continue;
      addCard(group.attackCard);
      addCard(group.defenseCard);
      addCard(group.card);
      addEffects(group.effects ?? group.steps ?? []);
    }
  }
  return keys;
};

const skillActiveChanged = (beforePlayers, afterPlayers, playerId) => {
  const before = findPlayer(beforePlayers, playerId);
  const after = findPlayer(afterPlayers, playerId);
  return Boolean(before?.skillActive) !== Boolean(after?.skillActive);
};

const skillEntryFor = ({
  current,
  next,
  log,
  hasAction,
  actionActor,
  itemEntries: changes,
  headers,
}) => {
  const mark = next?.lastSkill;
  if (!mark || !next?.players) return null;
  const key = skillKeyOf(mark);
  if (key && log.lastSkillKey === key) return null;
  const owner = findPlayer(next.players, mark.playerId);
  const skill = owner?.skill;
  if (!skill) return null;
  const hasPickedRules = (skill.rules ?? []).some(rule => rule.moment === 'picked');
  if (hasPickedRules && String(mark.moment) !== 'picked') return null;

  const beforePlayers = current?.players ?? [];
  const afterPlayers = next.players ?? [];
  const revived = revivedFighters(beforePlayers, afterPlayers);
  const revivedIds = new Set(revived.map(entry => String(entry.fighter.id)));
  const includeGeneric = !hasAction;
  const sameActor = hasAction && String(actionActor ?? '') === String(mark.playerId);
  const includeLost = !hasAction;

  const parts = [];
  parts.push(...handLimitRows(beforePlayers, afterPlayers, mark.playerId));

  if (includeLost) {
    for (const lost of lostFighters(beforePlayers, afterPlayers)) {
      if (revivedIds.has(lost.fighterId)) continue;
      parts.push(
        lost.hp > 0
          ? `${lost.name}: урон ${lost.hp} (погиб)`
          : `${lost.name}: погиб`,
      );
    }
  }
  for (const entry of revived) parts.push(reviveText(entry.fighter, next));
  if (includeGeneric) {
    for (const change of positionChanges(beforePlayers, afterPlayers, next)) {
      if (revivedIds.has(change.fighterId)) continue;
      parts.push(`${change.name}: ${change.text}`);
    }
    const excluded = new Set([...revivedIds]);
    if (includeLost) for (const lost of lostFighters(beforePlayers, afterPlayers)) excluded.add(lost.fighterId);
    for (const row of healthRows(beforePlayers, afterPlayers, excluded)) {
      parts.push(row.text);
    }
    for (const draw of drawRows(beforePlayers, afterPlayers)) parts.push(draw.text);
    for (const row of zoneChangeRows(beforePlayers, afterPlayers)) parts.push(row.text);
  }

  const actionRow = actionResultRow(current, next, mark, owner);
  if (actionRow) parts.push(actionRow);

  const itemEvidence = (changes ?? []).some(
    entry =>
      String(entry.playerId) === String(mark.playerId) && (includeGeneric || !sameActor),
  );
  if (!parts.length && !itemEvidence) return null;

  const resultText = parts.join('; ');
  const ruleText =
    mark.text ??
    (skill.rules ?? []).find(rule => rule.moment === mark.moment && rule.text)?.text ??
    skill.text ??
    '';
  const entry = {
    kind: 'effect',
    action: null,
    playerId: String(mark.playerId),
    icon: 'lucide:wand-sparkles',
    text: `«${String(skill.title ?? mark.skillId)}» (${heroNameOfPlayer(owner)}): ${String(ruleText)}`,
    rows: resultText ? [{ type: 'result', text: resultText }] : [],
  };
  return {
    key,
    afterHeader: String(mark.moment) === 'turnStart' && headers.length > 0,
    entry,
  };
};

// очередь движка знает все срабатывания; строки результата категории отдаём последнему событию с ней,
// но запись оставляем каждому, поэтому перезапись lastSkill больше ничего не теряет
const buildEngineSkillEntries = ({
  events,
  current,
  next,
  itemChanges,
  exclusions,
  headers,
  allowHeader,
}) => {
  const beforePlayers = current?.players ?? [];
  const afterPlayers = next?.players ?? [];
  const prepared = [];
  for (const event of events ?? []) {
    if (!event) continue;
    const owner = findPlayer(afterPlayers, event.playerId);
    const skill = owner?.skill;
    if (!skill) continue;
    const rule = skillRuleForEvent(skill, event);
    prepared.push({ event, owner, skill, rule, profile: ruleProfile(rule) });
  }
  if (!prepared.length) return [];

  const revived = revivedFighters(beforePlayers, afterPlayers);
  const revivedIds = new Set(revived.map(entry => String(entry.fighter.id)));
  const healthTexts = healthRows(beforePlayers, afterPlayers, revivedIds).map(row => row.text);
  const reviveTexts = revived.map(entry => reviveText(entry.fighter, next));
  const positionTexts = positionChanges(beforePlayers, afterPlayers, next)
    .filter(change => !revivedIds.has(change.fighterId))
    .map(change => `${change.name}: ${change.text}`);
  const drawTexts = drawRows(beforePlayers, afterPlayers).map(row => row.text);
  const zoneTexts = zoneChangeRows(beforePlayers, afterPlayers, exclusions).map(row => row.text);
  const itemsByPlayer = new Map();
  for (const change of itemChanges ?? []) {
    const id = String(change.playerId);
    if (!itemsByPlayer.has(id)) itemsByPlayer.set(id, []);
    itemsByPlayer.get(id).push(change);
  }
  for (const entry of prepared) {
    entry.handLimitTexts = handLimitRows(beforePlayers, afterPlayers, entry.event.playerId);
    entry.actionRow = actionResultRow(current, next, entry.event, entry.owner);
  }

  const resultCategories = [
    'health',
    'revive',
    'actions',
    'handLimit',
    'positions',
    'draw',
    'zones',
  ];
  const lastIndex = new Map();
  prepared.forEach((entry, index) => {
    for (const category of resultCategories) {
      if (entry.profile[category]) lastIndex.set(category, index);
    }
  });
  const anyHandLimit = prepared.some(
    entry => entry.profile.handLimit && entry.handLimitTexts.length > 0,
  );
  const anyActions = prepared.some(entry => entry.profile.actions && entry.actionRow);

  const results = [];
  prepared.forEach((entry, index) => {
    const profile = entry.profile;
    const itemEvidence = (itemsByPlayer.get(String(entry.event.playerId)) ?? []).length > 0;
    const flagChanged = skillActiveChanged(
      beforePlayers,
      afterPlayers,
      entry.event.playerId,
    );
    const effective =
      (profile.health && healthTexts.length > 0) ||
      (profile.revive && reviveTexts.length > 0) ||
      (profile.actions && anyActions) ||
      (profile.items && itemEvidence) ||
      (profile.handLimit && anyHandLimit) ||
      (profile.positions && positionTexts.length > 0) ||
      (profile.draw && drawTexts.length > 0) ||
      (profile.zones && zoneTexts.length > 0) ||
      (profile.skillFlag && flagChanged);
    if (!effective) return;

    const owned = [];
    if (profile.health && lastIndex.get('health') === index) owned.push(...healthTexts);
    if (profile.revive && lastIndex.get('revive') === index) owned.push(...reviveTexts);
    if (profile.actions && lastIndex.get('actions') === index && entry.actionRow) {
      owned.push(entry.actionRow);
    }
    if (profile.handLimit && lastIndex.get('handLimit') === index) {
      owned.push(...entry.handLimitTexts);
    }
    if (profile.positions && lastIndex.get('positions') === index) owned.push(...positionTexts);
    if (profile.draw && lastIndex.get('draw') === index) owned.push(...drawTexts);
    if (profile.zones && lastIndex.get('zones') === index) owned.push(...zoneTexts);
    const resultText = [...new Set(owned.filter(Boolean))].join('; ');
    const ruleText = entry.event.text ?? entry.rule?.text ?? entry.skill.text ?? '';
    results.push({
      entry: {
        kind: 'effect',
        action: null,
        playerId: String(entry.event.playerId),
        icon: 'lucide:wand-sparkles',
        text: `«${String(entry.skill.title ?? entry.event.skillId)}» (${heroNameOfPlayer(entry.owner)}): ${String(ruleText)}`,
        rows: resultText ? [{ type: 'result', text: resultText }] : [],
      },
      afterHeader: Boolean(
        allowHeader && String(entry.event.moment) === 'turnStart' && headers.length > 0,
      ),
    });
  });
  return results;
};

const immediateEffectPending = (current, next) => {
  const reveal = next?.effectReveal;
  if (!reveal || Number(reveal.seq) <= Number(current?.effectReveal?.seq ?? 0)) return null;
  const card = reveal.card ?? null;
  if (!card) return null;
  const total = Number(next?.turn?.actionsTotal) || 0;
  const left = Number(next?.turn?.actionsLeft) || 0;
  const number = total > left ? total - left : null;
  return {
    action: {
      playerId: reveal.playerId ?? next?.turn?.playerId ?? null,
      kind: 'effect',
      number,
    },
    beforePlayers: structuredClone(current?.players ?? []),
    movement: null,
    effect: null,
    card: structuredClone(card),
    choices: [],
    battlePlayers: null,
    skillEntries: [],
  };
};

const cardFromAction = (state, action) => {
  if (String(action?.kind) !== 'card') return null;
  const player = findPlayer(state?.players, action.playerId ?? state?.turn?.playerId);
  return (
    structuredClone(
      (player?.hand?.cards ?? player?.hand ?? []).find?.(
        card => cardKey(card) === String(action.id),
      ) ?? null,
    ) ?? null
  );
};

const choiceFromAction = (card, action) => {
  if (String(action?.kind) !== 'option') return null;
  const id = action.id ?? action.optionId;
  if (id == null) return null;
  for (const option of card?.options ?? []) {
    if (option == null) continue;
    if (typeof option === 'string') {
      if (String(option) === String(id)) return option;
      continue;
    }
    const values = [option.id, option.value, option.key, option.optionId];
    if (!values.some(value => value != null && String(value) === String(id))) continue;
    const text = option.text ?? option.label ?? option.title ?? option.name;
    if (text != null) return String(text);
  }
  return null;
};

const makePending = (current, next, action) => ({
  action: structuredClone(next?.action ?? action ?? null),
  beforePlayers: structuredClone(current?.players ?? []),
  movement: structuredClone(next?.movement ?? current?.movement ?? null),
  effect: structuredClone(next?.effect ?? current?.effect ?? null),
  card: structuredClone(
    next?.effect?.card ??
      next?.effectReveal?.card ??
      current?.effect?.card ??
      current?.effectReveal?.card ??
      cardFromAction(current, action) ??
      null,
  ),
  choices: [],
  battlePlayers: null,
  skillEntries: [],
});

const playerStateKey = player => {
  const zones = ['hand', 'deck', 'discard', 'destroyed'].map(zone =>
    zoneCards(player?.[zone])
      .map(card => cardKey(card))
      .sort(),
  );
  return JSON.stringify({
    fighters: (player?.fighters ?? []).map(fighter => [
      String(fighter.id),
      Number(fighter.currentHp ?? 0),
      fighter.currentPosition == null ? null : String(fighter.currentPosition),
      fighter.movedThisTurn === true,
      fighter.attackRange ?? null,
      fighter.move ?? null,
      fighterStatuses(fighter)
        .map(status => String(status.id))
        .sort(),
    ]),
    lost: (player?.lost ?? []).map(fighter => [
      String(fighter.id),
      Number(fighter.currentHp ?? 0),
      fighter.outSeq ?? null,
      fighter.removedWithHero === true,
    ]),
    items: (player?.items ?? []).map(item => [
      String(item.id ?? item.group ?? ''),
      String(item.state ?? ''),
    ]),
    zones,
    handLimit: player?.handLimit ?? null,
    skillActive: player?.skillActive === true,
    resigned: player?.resigned === true,
  });
};

const changedPlayerIds = (beforePlayers, afterPlayers) => {
  const before = new Map(
    (beforePlayers ?? []).map(player => [String(player.id), playerStateKey(player)]),
  );
  return (afterPlayers ?? [])
    .filter(
      player =>
        before.has(String(player.id)) && before.get(String(player.id)) !== playerStateKey(player),
    )
    .map(player => String(player.id));
};

const addKeyEvent = (log, type, text, active) => {
  if (!text) return;
  if (!Array.isArray(log.keyEvents)) log.keyEvents = [];
  if (log.keyEvents.some(event => event.type === type)) return;
  log.keyEvents.push({
    id: log.keyEvents.length + 1,
    type,
    round: Number(active?.round) || null,
    text: String(text),
  });
};

const isFemale = value => ['female', 'f'].includes(String(value ?? ''));
const verbForGender = (gender, plural, male, female, pluralVerb) =>
  plural ? pluralVerb : isFemale(gender) ? female : male;

const appliedStatusSources = (beforePlayers, afterPlayers) => {
  const sources = new Map();
  for (const player of afterPlayers ?? []) {
    const before = findPlayer(beforePlayers, player.id);
    for (const [statusId, count] of Object.entries(player.statusesApplied ?? {})) {
      const was = Number(before?.statusesApplied?.[statusId]) || 0;
      if ((Number(count) || 0) > was && !sources.has(statusId)) {
        sources.set(statusId, String(player.id));
      }
    }
  }
  return sources;
};

const recordKeyEvents = (
  log,
  { beforePlayers, currentPlayers, afterPlayers, active, actionLogEntries = [], entries = [] },
) => {
  if (actionLogEntries.some(entry => entry.kind === 'battle')) {
    const combat = active?.lastCombat ?? null;
    if (combat?.attackerFighterId != null && combat?.targetFighterId != null) {
      const attacker = fighterName(beforePlayers, combat.attackerFighterId);
      const target = fighterName(afterPlayers, combat.targetFighterId);
      addKeyEvent(log, 'battle', `${attacker} → ${target}`, active);
    }
  }

  const lost = lostFighters(beforePlayers, afterPlayers);
  if (lost.length > 0) {
    const fallen = allFighters(afterPlayers).find(
      fighter => String(fighter.id) === String(lost[0].fighterId),
    );
    const killerPlayer =
      fallen?.diedBy == null ? null : findPlayer(afterPlayers, fallen.diedBy);
    const killerHero = heroOfPlayer(killerPlayer);
    const killer = fallen?.diedByFighter ?? null;
    const killerName = killer?.name ?? heroNameOfPlayer(killerPlayer);
    const victimName = lost[0].name;
    const text =
      killerName && killerName !== victimName
        ? `${killerName} ${verbForGender(
            killer?.gender ?? killerHero?.gender,
            killer?.plural ?? killerHero?.plural,
            'убил',
            'убила',
            'убили',
          )} ${victimName}`
        : `${verbForGender(fallen?.gender, fallen?.plural, 'Погиб', 'Погибла', 'Погибли')} ${victimName}`;
    addKeyEvent(log, 'kill', text, active);
  }

  const healText = entries
    .flatMap(entry => entry.rows ?? [])
    .map(row => {
      if (row.type === 'heal') return row.text ?? '';
      if (row.type === 'hint' && Array.isArray(row.resultParts)) {
        return row.resultParts.find(part => part.tone === 'text-info')?.text ?? '';
      }
      return '';
    })
    .find(Boolean);
  if (healText) addKeyEvent(log, 'heal', healText, active);

  if (!(log.keyEvents ?? []).some(event => event.type === 'status')) {
    const beforeStatuses = new Map(
      allFighters(currentPlayers).map(fighter => [
        String(fighter.id),
        new Set(fighterStatuses(fighter).map(status => String(status.id))),
      ]),
    );
    const statusSources = appliedStatusSources(currentPlayers, afterPlayers);
    for (const fighter of allFighters(afterPlayers)) {
      const previous = beforeStatuses.get(String(fighter.id)) ?? new Set();
      for (const status of fighterStatuses(fighter)) {
        const id = String(status.id);
        if (previous.has(id)) continue;
        const title = String(statuses[id]?.title ?? id);
        const target = String(fighter.name ?? fighter.id);
        const sourceId = statusSources.get(id) ?? fighter.statuses?.[id]?.by ?? null;
        const source = sourceId == null ? null : findPlayer(afterPlayers, sourceId);
        const sourceHero = heroOfPlayer(source);
        const sourceName = source ? heroNameOfPlayer(source) : '';
        addKeyEvent(
          log,
          'status',
          sourceName
            ? `${sourceName} ${verbForGender(
                sourceHero?.gender,
                sourceHero?.plural,
                'наложил',
                'наложила',
                'наложили',
              )} «${title}» (цель — ${target})`
            : `«${title}» (цель — ${target})`,
          active,
        );
        break;
      }
      if ((log.keyEvents ?? []).some(event => event.type === 'status')) break;
    }
  }

  const revived = revivedFighters(beforePlayers, afterPlayers);
  if (revived.length > 0) {
    addKeyEvent(log, 'revive', reviveText(revived[0].fighter, active), active);
  }
};

export const logPartyTransition = ({ current, next, action, context } = {}) => {
  const active = next && typeof next === 'object' ? next : current;
  const log = normalizeGameLog(current?.log);
  const state = { ...(context ?? {}) };
  let pending = state.pendingAction ? structuredClone(state.pendingAction) : null;
  let actionEnded = null;
  let nextAction = active?.action ?? null;

  if (!pending && nextAction) pending = makePending(current, active, action);
  if (pending && current?.awaitingBattleClose && !active?.awaitingBattleClose) {
    pending.battlePlayers = structuredClone(current.players ?? []);
  }
  if (pending) {
    if (active?.movement) pending.movement = structuredClone(active.movement);
    else if (current?.movement) pending.movement = structuredClone(current.movement);
    if (active?.effect) pending.effect = structuredClone(active.effect);
    else if (!pending.effect && current?.effect) pending.effect = structuredClone(current.effect);
    pending.card =
      pending.card ??
      active?.effect?.card ??
      active?.effectReveal?.card ??
      current?.effect?.card ??
      current?.effectReveal?.card ??
      null;
    const choice = choiceFromAction(pending.card, action);
    if (choice && !pending.choices.includes(choice)) pending.choices.push(choice);
  }

  if (pending && (!nextAction || actionKey(nextAction) !== actionKey(pending.action))) {
    actionEnded = pending;
  }

  const immediate = !pending && !nextAction ? immediateEffectPending(current, active) : null;
  if (immediate) actionEnded = immediate;

  const headers = headerPlan(log, active);
  const actionLogEntries = actionEnded ? actionEntries(actionEnded, active) : [];
  const actionPlayerId =
    actionEnded?.action?.playerId ?? active?.action?.playerId ?? active?.turn?.playerId ?? null;
  const actionContinues = Boolean(nextAction) && !actionEnded;

  let items = [];
  if (!active?.movement && !nextAction && (actionEnded || !pending)) {
    if (actionEnded) {
      items = itemEntries(actionEnded.beforePlayers ?? [], active?.players ?? []);
    } else if (!pending) {
      if (active?.hook !== 'gameStart') {
        items = itemEntries(current?.players ?? [], active?.players ?? []);
      }
    }
  }

  const engineEvents = Array.isArray(active?.skillEvents) ? active.skillEvents : null;
  let storedSkillResults = [];
  let currentSkillResults = [];
  if (engineEvents) {
    const requestItems =
      engineEvents.length > 0
        ? itemEntries(current?.players ?? [], active?.players ?? [])
        : [];
    const results = buildEngineSkillEntries({
      events: engineEvents,
      current,
      next: active,
      itemChanges: requestItems,
      exclusions: actionCardExclusions(current, active, actionEnded ?? pending),
      headers: headers.entries,
      allowHeader: !actionContinues,
    });
    if (actionContinues) {
      if (pending) {
        pending.skillEntries = [
          ...(Array.isArray(pending.skillEntries) ? pending.skillEntries : []),
          ...results.map(result => ({ ...result, afterHeader: false })),
        ];
      }
    } else {
      storedSkillResults = actionEnded?.skillEntries ?? [];
      currentSkillResults = results;
    }
  } else {
    const skill = !nextAction
      ? skillEntryFor({
          current,
          next: active,
          log,
          hasAction: actionLogEntries.length > 0,
          actionActor: actionPlayerId,
          itemEntries: items,
          headers: headers.entries,
        })
      : null;
    if (!active?.lastSkill) log.lastSkillKey = null;
    if (skill) {
      log.lastSkillKey = skill.key;
      currentSkillResults = [{ entry: skill.entry, afterHeader: skill.afterHeader }];
    }
  }

  const allSkillResults = [...storedSkillResults, ...currentSkillResults];
  const turnStartSkillOwners = new Set(
    allSkillResults
      .filter(result => result.afterHeader)
      .map(result => String(result.entry.playerId)),
  );
  const itemsByHeader = items.map(entry => ({
    entry,
    afterHeader:
      headers.entries.length > 0 && turnStartSkillOwners.has(String(entry.playerId)),
  }));

  const before = [...actionLogEntries];
  for (const result of allSkillResults) if (!result.afterHeader) before.push(result.entry);
  for (const item of itemsByHeader) if (!item.afterHeader) before.push(item.entry);

  const after = [];
  for (const result of allSkillResults) if (result.afterHeader) after.push(result.entry);
  for (const item of itemsByHeader) if (item.afterHeader) after.push(item.entry);

  const beforePlayers = pending?.beforePlayers ?? actionEnded?.beforePlayers ?? current?.players ?? [];
  const scopePlayers = changedPlayerIds(beforePlayers, active?.players ?? []);
  const appended = [...before, ...headers.entries, ...after];
  for (const entry of appended) {
    const id = logEntryId(log);
    const playerIds =
      entry.kind === 'round' || entry.kind === 'turn'
        ? entry.playerIds
        : [
            ...new Set(
              [...(entry.playerIds ?? []), entry.playerId, ...scopePlayers]
                .filter(value => value != null)
                .map(String),
            ),
          ];
    log.entries.push({
      id,
      ...entry,
      ...(playerIds?.length ? { playerIds } : {}),
    });
    log.seq = id;
  }
  log.round = headers.round;
  log.turn = headers.turn;
  recordKeyEvents(log, {
    beforePlayers,
    currentPlayers: current?.players ?? [],
    afterPlayers: active?.players ?? [],
    active,
    actionLogEntries,
    entries: appended,
  });

  if (nextAction) {
    if (!pending || actionEnded) pending = makePending(current, active, action);
  } else {
    pending = null;
  }
  state.pendingAction = pending;

  return {
    state: {
      ...active,
      log,
    },
    context: state,
  };
};

const actionKey = action =>
  action == null
    ? null
    : `${String(action.playerId ?? '')}|${String(action.kind ?? '')}|${String(action.number ?? '')}`;
