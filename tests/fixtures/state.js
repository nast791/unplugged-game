import { zoneCards } from '#shared/helpers/base.js';

/** Имена lifecycle-хуков для тестов. */
export const PHASES = {
  gameStart: 'gameStart',
  turnStart: 'turnStart',
  turn: 'turn',
  turnEnd: 'turnEnd',
  gameEnd: 'gameEnd',
};

export const ap = state => state.turn?.actionsLeft;
export const hand = player => zoneCards(player?.hand);
export const deck = player => zoneCards(player?.deck);
export const discard = player => zoneCards(player?.discard);

const DEFAULT_LIMIT_ACTIONS = 2;
const DEFAULT_LIMIT_HAND = 7;

const card = partial => ({
  type: 'effect',
  value: 0,
  bonus: 1,
  ...partial,
  instanceId: partial.instanceId ?? `${partial.id}_0`,
});

const fighter = partial => ({
  type: 'hero',
  move: 2,
  attackRange: 1,
  currentHp: 10,
  ...partial,
});

const zone = cards => ({ visibility: [], cards: [...cards] });

/** Миникарта: 8—9—10 (соседи), удобно для MOVE/ATTACK. */
export const miniMap = {
  id: 'test',
  name: 'Test',
  nodes: [
    { id: 8, neighbors: [9], x: 0, y: 0 },
    { id: 9, neighbors: [8, 10], x: 1, y: 0 },
    { id: 10, neighbors: [9], x: 2, y: 0 },
  ],
};

/**
 * Базовый state партии (host format: hook, turn, zones).
 * @param {object} [patch]
 */
export const createState = (patch = {}) => {
  const {
    phase,
    actionsLeft,
    players: patchPlayers,
    map: patchMap,
    turn: patchTurn,
    ...rest
  } = patch;

  const state = {
    id: 'test-game',
    hook: PHASES.turn,
    round: 1,
    winner: null,
    turn: {
      index: 0,
      playerId: '0',
      actionsTotal: DEFAULT_LIMIT_ACTIONS,
      actionsLeft: DEFAULT_LIMIT_ACTIONS,
      bonus: { movement: 0, attack: 0, defense: 0, actions: 0 },
      actedRound: [],
    },
    combat: null,
    movement: null,
    handDiscard: null,
    effectPrompt: null,
    lastCombat: null,
    lastBonus: null,
    map: structuredClone(miniMap),
    settings: {},
    log: { seq: 0, entries: [], round: null, turn: null, lastSkillKey: null },
    players: [
      {
        id: '0',
        name: 'Alpha',
        order: 1,
        placementReady: true,
        limitActions: DEFAULT_LIMIT_ACTIONS,
        limitHand: DEFAULT_LIMIT_HAND,
        deck: zone([
          card({ id: 'deck_a', title: 'DeckA', bonus: 1 }),
          card({ id: 'deck_b', title: 'DeckB', bonus: 1 }),
        ]),
        hand: zone([
          card({
            id: 'atk',
            title: 'Atk',
            type: 'attack',
            value: 4,
            bonus: 1,
            fighter: 'alpha',
          }),
          card({
            id: 'def',
            title: 'Def',
            type: 'defense',
            value: 2,
            bonus: 1,
            fighter: 'alpha',
          }),
          card({
            id: 'fx',
            title: 'Fx',
            type: 'effect',
            value: 0,
            bonus: 2,
            fighter: 'alpha',
            events: [{ type: 'DRAW_CARDS', count: 1 }],
          }),
        ]),
        discard: zone([]),
        fighters: [
          fighter({
            id: 'alpha',
            name: 'Alpha',
            type: 'hero',
            currentPosition: 8,
            currentHp: 15,
          }),
          fighter({
            id: 'pawn',
            name: 'Pawn',
            type: 'assistant',
            currentPosition: 9,
            currentHp: 4,
            move: 2,
          }),
        ],
      },
      {
        id: '1',
        name: 'Beta',
        order: 2,
        placementReady: true,
        limitActions: DEFAULT_LIMIT_ACTIONS,
        limitHand: DEFAULT_LIMIT_HAND,
        deck: zone([card({ id: 'deck_c', bonus: 1 })]),
        hand: zone([
          card({
            id: 'bdef',
            title: 'BDef',
            type: 'defense',
            value: 3,
            bonus: 1,
            fighter: 'beta',
          }),
        ]),
        discard: zone([]),
        fighters: [
          fighter({
            id: 'beta',
            name: 'Beta',
            type: 'hero',
            currentPosition: 10,
            currentHp: 13,
          }),
        ],
      },
    ],
    ...rest,
  };

  if (patchPlayers) {
    state.players = patchPlayers.map(player => ({
      limitActions: DEFAULT_LIMIT_ACTIONS,
      limitHand: DEFAULT_LIMIT_HAND,
      ...player,
    }));
  }
  if (patchMap) state.map = patchMap;
  if (patchTurn) state.turn = { ...state.turn, ...patchTurn };
  if (phase != null) state.hook = phase;
  if (actionsLeft != null) {
    state.turn = { ...state.turn, actionsLeft };
  }

  return structuredClone(state);
};

export const player = (state, id = '0') => state.players.find(p => String(p.id) === String(id));

/**
 * «Идёт N-е действие хода» — так это выглядит в движке: у действия есть маркер (`state.action`), а
 * остаток (`turn.actionsLeft`) ещё не списан — его уменьшит только конец действия
 * (`shared/helpers/turn.js: finishAction`). Правило карты, собранное без маркера, читает состояние
 * «между действиями», которого в бою не бывает: на этом молча умерло свойство карты Евы
 * «Шерсть в твоём стакане».
 */
export const declareAction = (state, number = 1) => {
  const total = Number(state.turn?.actionsTotal) || 2;
  state.turn = { ...state.turn, actionsLeft: Math.max(0, total - (number - 1)) };
  state.action = { playerId: String(state.turn?.playerId ?? '0'), kind: null, number };
  return state;
};

export { card, fighter };
