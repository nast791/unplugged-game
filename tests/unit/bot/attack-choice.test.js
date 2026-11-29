import { describe, expect, it } from 'vitest';
import { actionsFor } from '../../../bot/play/decide.js';
import { createState, fighter } from '../../fixtures/state.js';

/**
 * Блокер — это цель, а не повод добрать. Дороти в узком коридоре упирается в ворону с 2 hp, а в руке
 * есть карта на 4: удар убивает ворону и открывает путь. Раньше бот в такой ситуации мог уйти в добор
 * и обмен, а карту атаки сбросить в конце хода (разбор `game_mx0fkuc1_44w11w`).
 */
const lineMap = {
  id: 'raven-line',
  nodes: [1, 2, 3, 4].map(id => ({
    id,
    neighbors: [id - 1, id + 1].filter(cell => cell >= 1 && cell <= 4),
    terrain: 'swamp',
    x: id,
    y: 0,
  })),
};

const zone = cards => ({ visibility: [], cards });

const unit = (id, type, cell, hp, extra = {}) => ({
  ...fighter({
    id,
    name: id,
    type,
    currentPosition: cell,
    currentHp: hp,
    move: type === 'hero' ? 2 : 3,
    attackRange: 1,
  }),
  startHp: hp,
  ...extra,
});

const state = () => {
  const s = createState({ map: lineMap });
  s.turn = { ...s.turn, playerId: '0', index: 8, actionsLeft: 2, actionsTotal: 2 };
  s._enteredHooks = { turn: true };
  s.players[0] = {
    ...s.players[0],
    id: '0',
    heroId: 'dorothy',
    order: 1,
    placementReady: true,
    fighters: [
      unit('dorothy', 'hero', 1, 13),
      unit('toto', 'assistant', 4, 6, { group: 'toto' }),
    ],
    hand: zone([
      {
        id: 'dorothy_08',
        instanceId: 'dorothy_08_1',
        title: 'Слепая ярость',
        type: 'attack',
        value: 3,
        bonus: 2,
        fighter: 'dorothy',
        rules: [],
      },
    ]),
    deck: zone([
      { id: 'x', instanceId: 'x_1', title: 'X', type: 'effect', value: 0, bonus: 1 },
    ]),
    discard: zone([]),
  };
  s.players[1] = {
    ...s.players[1],
    id: '1',
    heroId: 'snow-queen',
    order: 2,
    placementReady: true,
    fighters: [
      unit('snow-queen', 'hero', 3, 15, { attackRange: 3 }),
      unit('crow', 'assistant', 2, 2, { group: 'crow' }),
    ],
    hand: zone([]),
    deck: zone([]),
    discard: zone([]),
  };
  return s;
};

describe('атака по блокеру: карта на 4 против вороны с 2 hp', () => {
  it('удар весит больше добора', () => {
    const options = actionsFor(state(), '0', { policy: 'trade' });
    const attack = options.find(
      entry => entry.action.type === 'PICK' && String(entry.action.id) === 'dorothy_08_1',
    );
    const draw = options.find(entry => entry.action.type === 'PICK' && entry.action.kind === 'deck');

    expect(attack).toBeTruthy();
    expect(draw).toBeTruthy();
    expect(attack.weight).toBeGreaterThan(draw.weight);
  });

  it('недобиваемая цель не запрещает добор', () => {
    const s = state();
    s.players[1].fighters.find(entry => entry.id === 'crow').currentHp = 10;
    const options = actionsFor(s, '0', { policy: 'trade' });
    const draw = options.find(entry => entry.action.type === 'PICK' && entry.action.kind === 'deck');

    expect(draw).toBeTruthy();
    expect(draw.weight).toBeGreaterThan(0);
  });
});
