import { describe, expect, it } from 'vitest';
import { runAction, runLifecycle } from '#shared/publicApi.js';
import { SET_STATUS } from '#shared/actions/status.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import { createState, fighter, player } from '../../fixtures/state.js';

const waterMap = {
  id: 'water',
  name: 'Water',
  nodes: [1, 2, 3, 4, 5, 6, 7, 8].map(id => ({
    id,
    terrain: 'water',
    neighbors: [id - 1, id + 1].filter(cell => cell >= 1 && cell <= 8),
    ...(id <= 4 ? { heroStart: true, position: id } : {}),
    x: id,
    y: 0,
  })),
};

const zone = cards => ({ visibility: [], cards });

const seat = (id, heroId, order, cell) => ({
  id,
  name: heroId,
  heroId,
  order,
  placementReady: true,
  limitActions: 2,
  limitHand: 7,
  deck: zone([]),
  hand: zone([]),
  discard: zone([]),
  fighters: [
    fighter({ id: heroId, name: heroId, type: 'hero', currentPosition: cell, currentHp: 15 }),
  ],
});

const state = () => {
  const s = createState({ map: waterMap });
  s.hook = 'turn';
  s._enteredHooks = { turn: true };
  s.turn = { ...s.turn, playerId: 'eva', index: 4, actionsLeft: 1, actionsTotal: 2 };
  s.players = [
    seat('eva', 'eva', 1, 1),
    seat('anubis', 'anubis', 2, 3),
    seat('snow-queen', 'snow-queen', 3, 2),
    seat('dorothy', 'dorothy', 4, 4),
  ];
  player(s, 'eva').hand = zone([
    { ...evaCards.find(card => card.id === 'eva_13'), instanceId: 'eva_13_1' },
  ]);
  return s;
};

const endTurn = s => {
  const next = structuredClone(s);
  next.hook = 'turn';
  next.turn = { ...next.turn, actionsLeft: 0 };
  return runLifecycle(next);
};

describe('Ослепление «Сюрпризом в тапках»: срок — до конца следующего хода Евы', () => {
  it('слепит всех в воде, кроме Евы, и статус переживает ходы жертв до конца её следующего хода', () => {
    let s = state();
    s = runAction(s, { type: 'PICK', kind: 'card', id: 'eva_13_1', playerId: 'eva' });

    // вся карта — вода, одна область: окна нет, слепнут все чужие бойцы, сама Ева — нет
    expect(s.targeting).toBeFalsy();
    for (const id of ['anubis', 'snow-queen', 'dorothy']) {
      expect(player(s, id).fighters[0].statuses.blinded).toMatchObject({
        until: 'sourceTurnEnd',
        by: 'eva',
        atTurn: 4,
      });
    }
    expect(player(s, 'eva').fighters[0].statuses).toBeUndefined();
    // эффект потратил последнее действие: ход уже передан Анубису
    expect(s.turn.playerId).toBe('anubis');

    // чужие ходы: Анубис, Снежная, Дороти — статус жив
    for (const next of ['snow-queen', 'dorothy', 'eva']) {
      s = endTurn(s);
      expect(player(s, 'anubis').fighters[0].statuses?.blinded).toBeDefined();
      expect(s.turn.playerId).toBe(next);
    }

    // дошло до хода Евы: статус ещё висит, пока она не закончит свой ход
    s = endTurn(s);
    expect(s.turn.playerId).toBe('anubis');
    expect(player(s, 'anubis').fighters[0].statuses?.blinded).toBeUndefined();
  });

  it('«Шерсть в твоём стакане»: статус переживает ход жертвы, даже если бой доиграли в чужой ход', () => {
    // боевая карта (не эффект) вешает Ослепление в `afterCombat`: окно итога боя закрывают уже после
    // передачи хода, поэтому статус пишется при `turn.index` на единицу больше, чем ход Евы
    let s = state();
    s.turn = { ...s.turn, playerId: 'anubis', index: 5, actionsLeft: 1, actionsTotal: 2 };
    SET_STATUS(s, {
      playerId: 'eva',
      fighterIds: ['anubis'],
      status: 'blinded',
      value: true,
      until: 'sourceTurnEnd',
    });
    expect(player(s, 'anubis').fighters[0].statuses.blinded).toMatchObject({
      until: 'sourceTurnEnd',
      by: 'eva',
      atTurn: 5,
    });

    // конец хода Анубиса не снимает: наложила Ева, а не он
    s = endTurn(s);
    expect(s.turn.playerId).toBe('snow-queen');
    expect(player(s, 'anubis').fighters[0].statuses?.blinded).toBeDefined();

    // доходим до конца следующего хода Евы — только там статус и снимается
    for (const next of ['dorothy', 'eva', 'anubis']) {
      s = endTurn(s);
      expect(s.turn.playerId).toBe(next);
    }
    expect(player(s, 'anubis').fighters[0].statuses?.blinded).toBeUndefined();
  });
});
