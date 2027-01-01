import { computed, ref, watch } from 'vue';
import {
  CARD_MOMENT_PREFIXES,
  CARD_TEXT_OPTION_LABELS,
  CARD_TYPE_ORDER,
} from '~/constants/cards.js';
import { HEALTH_THRESHOLDS, HEALTH_TONES } from '~/constants/health.js';
import { HINTS } from '#shared/constants/hints.js';
import { formatElapsed } from '~/composables/game/useClock.js';
import { battleResultShown } from '../battle/useBattleGate.js';
import { useGameView } from './useGameView.js';

const seatOf = player => Number(player?.order) || String(player?.id ?? '');

export const panelOrder = (players = [], viewerSeat) => {
  const list = [...(players ?? [])].sort((left, right) => {
    const a = seatOf(left);
    const b = seatOf(right);
    return typeof a === 'number' && typeof b === 'number'
      ? a - b
      : String(a).localeCompare(String(b));
  });
  const at = list.findIndex(player => String(player?.id) === String(viewerSeat));
  if (at < 0) return list;
  // Панель растёт сверху вниз, а места считаются снизу вверх: своя карточка внизу, выше — следующее место по кругу.
  return [...list.slice(at), ...list.slice(0, at)].reverse();
};

/** Как называть игрока в подписях: имя места из настройки стола, а без него — имя героя. */
export const playerLabel = player => {
  const seat = String(player?.name ?? '').trim();
  if (seat) return seat;
  const hero = (player?.fighters ?? []).find(fighter => fighter.type === 'hero');
  return String(hero?.name ?? player?.id ?? '');
};

const cardTypeRank = card => {
  const index = CARD_TYPE_ORDER.indexOf(String(card?.type));
  return index < 0 ? CARD_TYPE_ORDER.length : index;
};

// Порядок карт в руке один на стол и на окно руки: по типу, затем по значению (сильные первыми), затем по названию.
export const sortHandCards = cards =>
  [...(cards ?? [])].sort((left, right) => {
    const byType = cardTypeRank(left) - cardTypeRank(right);
    if (byType) return byType;
    const byValue = (Number(right?.value) || 0) - (Number(left?.value) || 0);
    if (byValue) return byValue;
    return String(left?.title ?? '').localeCompare(String(right?.title ?? ''), 'ru');
  });

/** Вид карты: копии одного вида — дубли, их и кладём друг на друга. */
const cardKind = card => String(card?.id ?? card?.title ?? card?.instanceId ?? '');

// Стопки сброса: по типам в порядке `CARD_TYPE_ORDER`, внутри — карты одного вида.
// В стопку попадают только копии одной карты: вторая карта в ней была бы ошибкой раскладки.
export const discardStacks = (cards = []) =>
  CARD_TYPE_ORDER.map(type => {
    const kinds = new Map();
    for (const card of cards ?? []) {
      if (String(card?.type) !== type) continue;
      const kind = cardKind(card);
      if (!kinds.has(kind)) kinds.set(kind, []);
      kinds.get(kind).push(card);
    }
    return { type, stacks: [...kinds.entries()].map(([id, list]) => ({ id, cards: list })) };
  }).filter(group => group.stacks.length);

// Состояния предмета — массив объектов пака: id, подпись, вид ассета (`kind`), `src`, цвет, `muted`, `hidden`.
export const itemStateOf = (item, state = item?.state) => {
  const entry = (item?.states ?? []).find(entry => String(entry?.id) === String(state));
  if (!entry) return null;
  return {
    ...entry,
    label: String(entry.label ?? entry.id ?? ''),
    kind: entry.kind ?? item?.kind ?? 'icon',
    src: entry.src ?? item?.src ?? item?.icon ?? '',
    color: entry.color ?? item?.color ?? '',
    visibility: entry.visibility ?? 'normal',
    muted: entry.visibility === 'muted',
  };
};

export const itemStateView = item =>
  itemStateOf(item) ?? {
    id: item?.state ?? '',
    label: '',
    kind: item?.kind ?? 'icon',
    src: item?.src ?? item?.icon ?? '',
    color: item?.color ?? '',
    visibility: 'normal',
    muted: false,
  };

export const itemStateLabel = (item, state) => {
  if (state == null) return '—';
  return itemStateOf(item, state)?.label ?? String(state);
};

/**
 * Строка предмета для подсказки гекса: имя и либо счётчик видимых копий, либо текущее состояние.
 * Копии одного предмета приходят отдельными объектами с общим `group`; скрытые проекцией копии
 * в счётчик не входят, даже если пришли из другого источника.
 */
export const itemSummaryText = (items = []) => {
  const groups = new Map();
  for (const item of items ?? []) {
    const key = String(item?.group ?? item?.id ?? '');
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  return [...groups.values()]
    .map(copies => {
      const visible = copies.filter(copy => itemStateOf(copy)?.visibility !== 'hidden');
      if (!visible.length) return '';
      const first = visible[0];
      const name = String(first?.name ?? first?.group ?? first?.id ?? '').trim();
      if (first?.display === 'counter') {
        return name ? `${name} × ${visible.length}` : `× ${visible.length}`;
      }
      const state =
        first?.state == null ? '' : String(itemStateLabel(first, first.state) ?? '').trim();
      return [name, state].filter(Boolean).join(' — ');
    })
    .filter(Boolean)
    .join(' · ');
};

export const hpPercent = fighter =>
  Math.max(
    0,
    Math.min(100, (Number(fighter?.currentHp ?? 0) / Number(fighter?.startHp || 1)) * 100),
  );

export const hpLabel = fighter =>
  `${Number(fighter?.currentHp ?? 0)}/${Number(fighter?.startHp ?? 0)}`;

export const hpToneKey = percent =>
  percent <= HEALTH_THRESHOLDS.low ? 'low' : percent <= HEALTH_THRESHOLDS.mid ? 'mid' : 'ok';

export const healthTone = fighter => {
  const current = Number(fighter?.currentHp ?? 0);
  const start = Number(fighter?.startHp ?? 0) || 1;
  if (current <= 0) return HEALTH_TONES.down;
  return HEALTH_TONES[hpToneKey(Math.max(0, Math.min(100, (current / start) * 100)))];
};

const PREFIX_PATTERN = `(${CARD_MOMENT_PREFIXES.flatMap(entry => entry.keys).join('|')})\\s*:`;

export const momentOfPrefix = prefix => {
  const key = String(prefix ?? '');
  return CARD_MOMENT_PREFIXES.find(entry => entry.keys.includes(key))?.moment ?? null;
};

// Текст карты режется по префиксам момента («МГНОВЕННО:», «ПОСЛЕ БИТВЫ:»): карта печатает свойства
// подряд, а окно битвы подсвечивает ту часть, которая играет сейчас. Подпись шага даёт само правило
// (`rule.text`) — эта нарезка запасной путь, когда текста у правила нет.
export const cardTextParts = text => {
  const source = String(text ?? '');
  if (!source.trim()) return [];

  const matches = [...source.matchAll(new RegExp(PREFIX_PATTERN, 'g'))];
  if (matches.length === 0) return [{ moment: null, text: source.trim() }];

  const parts = [];
  const head = source.slice(0, matches[0].index).trim();
  if (head) parts.push({ moment: null, text: head });

  matches.forEach((match, index) => {
    const to = index + 1 < matches.length ? matches[index + 1].index : source.length;
    parts.push({ moment: momentOfPrefix(match[1]), text: source.slice(match.index, to).trim() });
  });

  return parts;
};

// Ярлык опции открывает новую строку только в начале фразы: «получит Помилование» посреди строки не режем.
const optionPattern = () =>
  new RegExp(`(?:^|(?<=[.!?…]\\s))(${CARD_TEXT_OPTION_LABELS.join('|')})\\s*[.:]\\s*`, 'g');

const prefixMomentOf = text => {
  const match = String(text ?? '').match(new RegExp(`^${PREFIX_PATTERN}`));
  return match ? momentOfPrefix(match[1]) : null;
};

// Строки одного момента: ярлык опции («Помилование», «Наказание») — часть свойства, а не выбор игрока.
export const cardTextLines = text => {
  const source = String(text ?? '').trim();
  if (!source) return [];

  const matches = [...source.matchAll(optionPattern())];
  if (matches.length === 0) return [{ label: null, moment: prefixMomentOf(source), text: source }];

  const lines = [];
  const head = source.slice(0, matches[0].index).trim();
  if (head) lines.push({ label: null, moment: prefixMomentOf(head), text: head });

  matches.forEach((match, index) => {
    const from = match.index + match[0].length;
    const to = index + 1 < matches.length ? matches[index + 1].index : source.length;
    const body = source.slice(from, to).trim();
    lines.push({ label: match[1], moment: prefixMomentOf(body), text: body });
  });

  return lines;
};

// Текст карты как его рисует клиент: блоки по моментам, внутри — строки с ярлыками опций.
// Ярлык без своего текста («…карту. Помилование.») закрывает предыдущий момент, а свойство опции
// начинается следующим блоком — значит ярлык переезжает в его первую строку.
export const cardTextBlocks = text => {
  const blocks = [];
  let pending = null;

  cardTextParts(text).forEach((part, index) => {
    let lines = cardTextLines(part.text);

    const tail = lines[lines.length - 1];
    const carry = tail?.label && !tail.text ? tail.label : null;
    if (carry) lines = lines.slice(0, -1);

    if (pending && lines.length > 0) {
      lines = [{ ...lines[0], label: pending }, ...lines.slice(1)];
      pending = null;
    }
    if (carry) pending = pending ?? carry;

    if (lines.length === 0) return;

    blocks.push({
      key: `${index}-${part.moment ?? 'text'}`,
      moment: part.moment,
      lines: lines.map((line, lineIndex) => ({ ...line, key: `${index}-${lineIndex}` })),
    });
  });

  return blocks;
};

// Свойство — фраза своего момента: правила стоят в моменте по порядку, поэтому номер шага даёт фразу.
// Фраз меньше, чем правил (уточнения без правил), — повторяем последнюю, что есть.
export const cardPropertyText = (text, moment, index = 0) => {
  const block = cardTextParts(text).find(part => part.moment === moment);
  if (!block) return null;

  const body = block.text.replace(new RegExp(`^${PREFIX_PATTERN}\\s*`), '');
  const phrases = body
    .split(/(?<=[.!?…])\s+/)
    .map(phrase => phrase.trim())
    .filter(Boolean);
  if (phrases.length === 0) return null;

  return phrases[Math.min(Math.max(Number(index) || 0, 0), phrases.length - 1)] ?? null;
};

export const momentsOfStage = stage => {
  if (stage === 'reveal') return ['immediately', 'duringCombat'];
  if (stage === 'close') return ['afterCombat'];
  return [];
};

/**
 * Подпись окна выбора карты: кто выбирает, зачем и что сделать, чтобы выбор применился.
 * `who` — имя выбирающего, `reason` — что случится с картой, `place` — откуда карта
 * («руки», «колоды», «сброса»); без них подпись была непонятной.
 */
export const handChoiceStatus = ({
  picked = 0,
  required = false,
  who = '',
  reason = '',
  place = 'руки',
  count = 1,
} = {}) => {
  const lead = who ? `${who} выбирает карту из ${place}` : `Выберите карту из ${place}`;
  const why = reason ? ` — ${reason}` : '';
  const total = Math.max(1, Number(count) || 1);
  const marked = Number(picked) || 0;
  if (total > 1) {
    const progress = `Выбрано ${marked} из ${total}`;
    if (marked >= total) return `${lead}${why}. ${progress} — нажмите «Подтвердить»`;
    if (marked > 0) {
      return required
        ? `${lead}${why}. ${progress} — выберите ещё`
        : `${lead}${why}. ${progress} — нажмите «Подтвердить» или выберите ещё`;
    }
    return required
      ? `${lead}${why}. ${progress} — выберите ещё`
      : `${lead}${why}. ${progress} — выберите карты или закончите без выбора`;
  }
  if (marked > 0) return `${lead}${why}. Нажмите «Подтвердить»`;
  return required ? `${lead}${why}` : `${lead}${why} — или закончите без выбора`;
};

/** Кнопка окна выбора карты из руки: подтвердить отметку, выбрать карту или пропустить выбор. */
export const handChoiceConfirmLabel = ({ picked = 0, required = false, count = 1 } = {}) => {
  const total = Math.max(1, Number(count) || 1);
  const marked = Number(picked) || 0;
  if (total > 1) {
    if (marked <= 0) {
      if (!required) return 'Пропустить';
      const noun = total >= 2 && total <= 4 ? 'карты' : 'карт';
      return `Выберите ${total} ${noun}`;
    }
    if (required && marked < total) return `Выберите ещё ${total - marked}`;
    return 'Подтвердить';
  }
  if (marked > 0) return 'Подтвердить';
  return required ? 'Выберите карту' : 'Пропустить';
};

/** Время этапа в шапке партии: в расстановке — своё, с её началом партия начинает с нуля. */
export const stageClockLabel = ({ placement = false, placementMs = 0, playMs = 0 } = {}) =>
  formatElapsed(placement ? placementMs : playMs);

/** Полка героев: свёрнутый вид её прячет всегда, а полка расстановки от свёрнутого вида не зависит. */
export const railShown = ({ compact = false, modalOpen = false } = {}) => !modalOpen && !compact;

/**
 * Остаток действий в окне итога битвы. Счётчик держим снимком боя только когда ход уже перешёл;
 * пока ход тот же, свойство «получите 1 действие» прибавляется сразу, не дожидаясь закрытия окна.
 */
export const frozenActionsOf = ({ frozen = null, livePlayerId = null } = {}) => {
  if (!frozen) return null;
  if (livePlayerId != null && String(livePlayerId) === frozen.currentPlayerId) return null;
  return frozen;
};

export const resultFinalPlaceOf = (results, entry) => {
  // в командной игре место — у команды: в идущей партии выбывший ещё может стать первым вместе с ней
  if (results?.format === 'teams_2v2') return null;
  const outSeq = Number(entry?.outSeq) || 0;
  const total = (results?.players ?? []).length;
  if (outSeq <= 0 || total <= 0) return null;
  return total - outSeq + 1;
};

export const resultPlaceOf = (results, entry) => {
  if (!entry) return null;
  if (results?.finished === false) {
    return entry.alive ? null : resultFinalPlaceOf(results, entry);
  }
  return entry.place ?? entry.seat ?? null;
};

export const resultStateOf = (
  results,
  entry,
  resolveHeroName = hero => hero?.heroName ?? String(hero?.heroId ?? '—'),
  resolveHeroGender = hero => hero?.gender ?? null,
) => {
  if (!entry) return '';
  const gender = entry.gender ?? resolveHeroGender(entry);
  if (entry.alive) return HINTS.results.stateAlive({ gender });
  if (entry.resigned) {
    return entry.resignReason === 'timeout'
      ? HINTS.results.stateTimeout({ gender })
      : HINTS.results.stateResigned({ gender });
  }
  const round = Number(entry.diedRound) || 1;
  const killerEntry =
    entry.diedBy == null
      ? null
      : (results?.players ?? []).find(other => other.playerId === entry.diedBy);
  const killerFighter = entry.diedByFighter ?? null;
  const killer = killerFighter?.name ?? (killerEntry ? resolveHeroName(killerEntry) : null);
  const killerGender =
    killerFighter?.gender ??
    (killerEntry ? (killerEntry.gender ?? resolveHeroGender(killerEntry)) : null);
  return killer == null
    ? HINTS.results.stateFallen({ round, gender })
    : HINTS.results.stateFallenBy({
        round,
        hero: killer,
        gender: killerGender,
        fallenGender: gender,
        plural: killerFighter?.plural === true,
      });
};

export const useGameHelpers = () => {
  const { view, playerId } = useGameView();

  const players = computed(() => view.value?.players ?? []);

  const findPlayer = id => {
    if (id == null) return null;
    return players.value.find(p => String(p.id) === String(id)) ?? null;
  };

  const you = computed(() => view.value?.you ?? playerId.value ?? null);
  const me = computed(() => findPlayer(you.value));

  // итог битвы на экране: ход и остаток действий держим теми, что были в самой битве (m01938)
  const battleTurn = ref(null);
  const battleResult = battleResultShown();
  watch(
    () => Boolean(view.value?.combat),
    open => {
      const state = view.value;
      if (!open || !state) return;
      battleTurn.value = {
        currentPlayerId: state.currentPlayer != null ? String(state.currentPlayer) : null,
        actionsLeft: Number(state.actionsLeft) || 0,
        actionsTotal: Number(state.actionsTotal) || 0,
      };
    },
  );
  watch(battleResult, shown => {
    if (!shown) battleTurn.value = null;
  });

  const frozenTurn = computed(() => (battleResult.value ? battleTurn.value : null));

  const frozenActions = computed(() =>
    frozenActionsOf({ frozen: frozenTurn.value, livePlayerId: view.value?.currentPlayer }),
  );

  const currentPlayerId = computed(() =>
    frozenTurn.value
      ? frozenTurn.value.currentPlayerId
      : view.value?.currentPlayer != null
        ? String(view.value.currentPlayer)
        : null,
  );
  const currentPlayer = computed(() => findPlayer(currentPlayerId.value));

  const isMyTurn = computed(() => {
    if (you.value == null || currentPlayerId.value == null) return false;
    return String(you.value) === String(currentPlayerId.value);
  });

  const turn = computed(() => view.value?.turn ?? 0);
  const phase = computed(() => view.value?.phase ?? null);
  const actionsLeft = computed(() =>
    frozenActions.value ? frozenActions.value.actionsLeft : (view.value?.actionsLeft ?? 0),
  );
  const actionsTotal = computed(() =>
    frozenActions.value ? frozenActions.value.actionsTotal : (view.value?.actionsTotal ?? 0),
  );
  const actionsBonus = computed(() => view.value?.actionsBonus ?? 0);
  const winner = computed(() => view.value?.winner ?? null);
  const isGameOver = computed(() => phase.value === 'gameEnd' || winner.value != null);

  return {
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
  };
};
