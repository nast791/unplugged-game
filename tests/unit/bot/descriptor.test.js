import { describe, expect, it } from 'vitest';
import { descriptorOf } from '../../../bot/play/descriptor.js';

/** Мини-поле 1—2—3—4, два героя и помощник. */
const state = () => ({
  map: {
    nodes: [
      { id: 1, neighbors: [2] },
      { id: 2, neighbors: [1, 3] },
      { id: 3, neighbors: [2, 4] },
      { id: 4, neighbors: [3] },
    ],
  },
  players: [
    {
      id: 'anubis',
      heroId: 'anubis',
      fighters: [
        { id: 'anubis', type: 'hero', currentPosition: 1 },
        { id: 'amat', type: 'assistant', group: 'amat', currentPosition: 1 },
      ],
    },
    {
      id: 'dorothy',
      heroId: 'dorothy',
      fighters: [{ id: 'dorothy', type: 'hero', currentPosition: 4 }],
    },
  ],
});

describe('descriptorOf — дескриптор решения (§96.2)', () => {
  it('пас, карта и добор — по виду', () => {
    const room = state();
    expect(descriptorOf(room, { type: 'UI_OK' })).toBe('pass');
    expect(descriptorOf(room, { type: 'PICK', kind: 'card', id: 'anubis_01' })).toBe('card:attack');
    expect(descriptorOf(room, { type: 'PICK', kind: 'card', id: 'deck' })).toBe('deck');
  });

  it('шаг различает намерение: сближение, отход, удержание', () => {
    const room = state();
    // герой на клетке 1, враг на 4: шаг на 2 — ближе, возврат на 1 — дальше, шаг с 1 на 1 — удержание
    expect(descriptorOf(room, { type: 'PICK', kind: 'cell', id: 2, fighterId: 'anubis' })).toBe('cell:closer');
    const moved = state();
    moved.players[0].fighters[0].currentPosition = 2;
    expect(descriptorOf(moved, { type: 'PICK', kind: 'cell', id: 1, fighterId: 'anubis' })).toBe('cell:away');
    expect(descriptorOf(room, { type: 'PICK', kind: 'cell', id: 1, fighterId: 'anubis' })).toBe('cell:hold');
  });

  it('цель различается по роли: герой, важный помощник, тело', () => {
    const room = state();
    expect(descriptorOf(room, { type: 'PICK', kind: 'fighter', id: 'dorothy' })).toBe('target:hero');
    // помощник того же героя — своя цель: у Анубиса Амат важный (важность пака > 0.5)
    expect(descriptorOf(room, { type: 'PICK', kind: 'fighter', id: 'amat' })).toBe('target:key');
  });

  it('неизвестное действие не роняет', () => {
    expect(descriptorOf(state(), { type: 'PICK', kind: 'cell', id: 2, fighterId: 'нет' })).toBe('cell:step');
    expect(descriptorOf(state(), { type: 'PICK', kind: 'card', id: 'нет' })).toBe('card:unknown');
  });
});
