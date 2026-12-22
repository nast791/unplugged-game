import { describe, expect, it } from 'vitest';
import { isMoment } from '#shared/constants/moments.js';
import { runAction, runLifecycle, runUi } from '#shared/publicApi.js';
import anubisCards from '../../../server/content/heroes/anubis/cards.js';
import { createState, discard, fighter, hand, PHASES, player } from '../../fixtures/state.js';

const card = id => anubisCards.find(entry => entry.id === id);

/** Линия 1—2—3—4: 1—2 пустыня, 3—4 лёд. Анубис на 2, Бета на 3. */
const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'desert' },
    { id: 2, neighbors: [1, 3], terrain: 'desert' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3], terrain: 'ice' },
  ],
};

const iceMap = {
  id: 'ice',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2, 4], terrain: 'ice' },
    { id: 4, neighbors: [3], terrain: 'ice' },
  ],
};

const zone = cards => ({ visibility: [], cards });

const unit = (id, cell, hp, extra = {}) => ({
  ...fighter({
    id,
    name: id,
    type: 'hero',
    currentPosition: cell,
    currentHp: hp,
    move: 2,
    attackRange: 1,
  }),
  startHp: hp,
  ...extra,
});

const slot = (id, name, order, fighters, hand = [], extra = {}) => ({
  id,
  name,
  order,
  placementReady: true,
  deck: zone(extra.deck ?? []),
  hand: zone(hand),
  discard: zone(extra.discard ?? []),
  fighters,
  ...(extra.items ? { items: extra.items } : {}),
  ...(extra.skill ? { skill: extra.skill } : {}),
});

const shroud = state => ({
  id: 'shroud',
  group: 'shroud',
  name: 'Пелена',
  count: 1,
  state,
});

const betaDefense = (id = 'bdef', value = 3, extra = {}) => ({
  id,
  instanceId: `${id}_1`,
  title: id,
  type: 'defense',
  value,
  bonus: 1,
  fighter: 'beta',
  ...extra,
});

const betaAttack = (id = 'batk', value = 6, bonus = 2) => ({
  id,
  instanceId: `${id}_1`,
  title: id,
  type: 'attack',
  value,
  bonus,
  fighter: 'beta',
});

/** Анубис (игрок 0) с картой в руке, Бета (игрок 1) с рукой `foeHand` и сбросом `foeDiscard`; `map` задаёт земли. */
const buildState = ({
  map = lineMap,
  anubisCell = 2,
  foeCell = 3,
  moved = false,
  cardInHand = 'anubis_01',
  anubisHandExtra = [],
  foeHand = [],
  foeDiscard = [],
  foeHp = 13,
  shroudState = 'inactive',
  withAmat = true,
  amatCell = 2,
  discardCards = [],
  skill = null,
} = {}) => {
  const anubisFighters = [unit('anubis', anubisCell, 16, { attackRange: 2, movedThisTurn: moved })];
  if (withAmat) {
    anubisFighters.push(unit('amat', amatCell, 8, { type: 'assistant', group: 'amat' }));
  }

  return createState({
    phase: PHASES.turn,
    map,
    players: [
      slot(
        '0',
        'Анубис',
        1,
        anubisFighters,
        [{ ...card(cardInHand), instanceId: `${cardInHand}_1` }, ...anubisHandExtra],
        { items: [shroud(shroudState)], discard: discardCards, skill },
      ),
      slot('1', 'Бета', 2, [unit('beta', foeCell, foeHp)], foeHand, { discard: foeDiscard }),
    ],
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });
};

const attackWith = (state, cardId, attackerId = '0') =>
  runAction(state, { type: 'PICK', kind: 'card', id: cardId, playerId: attackerId });

const passDefense = (state, defenderId = '1') =>
  runAction(state, { type: 'UI_OK', playerId: defenderId });

const defendWith = (state, cardId, defenderId = '1') =>
  runAction(state, { type: 'PICK', kind: 'card', id: cardId, playerId: defenderId });

const finishMove = (state, playerId = '0') => runAction(state, { type: 'UI_OK', playerId });

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(entry => entry.id === fighterId);

const hpOf = (state, playerId, fighterId) => fighterOf(state, playerId, fighterId)?.currentHp ?? 0;

const ids = (list, key = 'id') => list.map(entry => entry[key]);

describe('карты Анубиса: атаки', () => {
  it('раскладка пула — по паспорту: 14 уникальных, 30 копий, моменты из списка', () => {
    expect(anubisCards).toHaveLength(14);
    expect(anubisCards.reduce((sum, entry) => sum + entry.quantity, 0)).toBe(30);
    for (const entry of anubisCards) {
      if (entry.hook != null) throw new Error(`карта ${entry.id} описывает хук`);
      for (const rule of entry.rules) expect(isMoment(rule.moment)).toBe(true);
    }

    // паспорт §7: атаки 5/11, защиты 1/3, гибриды 4/9, эффекты 4/7 — «Амат разрывает» атака, не гибрид
    const pool = anubisCards.reduce((acc, entry) => {
      const row = (acc[entry.type] ??= { unique: 0, copies: 0 });
      row.unique += 1;
      row.copies += entry.quantity;
      return acc;
    }, {});
    expect(pool).toEqual({
      attack: { unique: 5, copies: 11 },
      defense: { unique: 1, copies: 3 },
      hybrid: { unique: 4, copies: 9 },
      effect: { unique: 4, copies: 7 },
    });
  });

  it('«Кара стража»: стоящий бьёт на 6, двигавшийся — на 4', () => {
    const standing = passDefense(attackWith(buildState(), 'anubis_01_1'));
    expect(standing.lastCombat.attackValue).toBe(6);
    expect(hpOf(standing, '1', 'beta')).toBe(7);

    const moved = passDefense(attackWith(buildState({ moved: true }), 'anubis_01_1'));
    expect(moved.lastCombat.attackValue).toBe(4);
    expect(hpOf(moved, '1', 'beta')).toBe(9);
  });

  it('«Зыбучая западня»: враг на песке получает 2 урона до чисел боя', () => {
    // Бета стоит на 3 (лёд) — свойства нет: 5 картой
    const dry = passDefense(attackWith(buildState({ cardInHand: 'anubis_02' }), 'anubis_02_1'));
    expect(dry.lastCombat.combatDamage).toBe(5);
    expect(hpOf(dry, '1', 'beta')).toBe(8);

    // Бета на 1 (пустыня) — 2 урона свойством и 5 боем
    const sandy = passDefense(
      attackWith(buildState({ cardInHand: 'anubis_02', foeCell: 1 }), 'anubis_02_1'),
    );
    expect(hpOf(sandy, '1', 'beta')).toBe(6);
  });

  it('«Печать Маат»: значение карты оппонента снижается на 1, а за сильный бонус — ещё на 1', () => {
    const plain = buildState({
      cardInHand: 'anubis_03',
      foeHand: [betaDefense('bdef', 3, { bonus: 1 })],
    });
    const afterPlain = defendWith(attackWith(plain, 'anubis_03_1'), 'bdef_1');
    expect(afterPlain.lastCombat.defenseValue).toBe(2);
    expect(hpOf(afterPlain, '1', 'beta')).toBe(11);

    const strong = buildState({
      cardInHand: 'anubis_03',
      foeHand: [betaDefense('bdef', 3, { bonus: 3 })],
    });
    const afterStrong = defendWith(attackWith(strong, 'anubis_03_1'), 'bdef_1');
    expect(afterStrong.lastCombat.defenseValue).toBe(1);
    expect(hpOf(afterStrong, '1', 'beta')).toBe(10);
  });
});

describe('карты Анубиса: Амат', () => {
  const amatState = (extra = {}) =>
    buildState({ cardInHand: 'anubis_13', anubisCell: 2, amatCell: 2, foeCell: 1, ...extra });

  it('«Амат ждёт»: победа Амат лечит её на бонус карты врага', () => {
    const state = amatState({
      foeHand: [betaDefense('bdef', 2, { bonus: 2 }), betaDefense('spare', 2, { bonus: 1 })],
    });
    fighterOf(state, '0', 'amat').currentHp = 5;
    const after = defendWith(attackWith(state, 'anubis_13_1'), 'bdef_1');

    expect(after.lastCombat.winner).toBe('attacker');
    expect(hpOf(after, '0', 'amat')).toBe(7);
    expect(ids(hand(player(after, '1')))).toEqual(['spare']);
  });

  it('«Амат разрывает»: защитник меняет выложенную карту на другую', () => {
    const foeHand = [betaDefense('bdef', 3), betaDefense('bdef2', 2)];
    const opened = attackWith(
      buildState({ cardInHand: 'anubis_14', foeCell: 1, foeHand }),
      'anubis_14_1',
    );
    const defended = defendWith(opened, 'bdef_1');

    // замена: старая защита в сбросе, бой снова ждёт защиту и пасовать нельзя
    expect(defended.combat).toMatchObject({ stage: 'defense', defenseRequired: true });
    expect(ids(discard(player(defended, '1')))).toEqual(['bdef']);
    expect(ids(hand(player(defended, '1')))).toEqual(['bdef2']);
    expect(runUi(defended, '1').controls.ok.enabled).toBe(false);

    const replaced = defendWith(defended, 'bdef2_1');
    expect(replaced.combat ?? null).toBeNull();
    expect(replaced.lastCombat.defenseValue).toBe(2);
    expect(ids(discard(player(replaced, '1')))).toEqual(['bdef', 'bdef2']);
    // замена отработала один раз и записана как сработавшая, а не «не сработало»
    expect(replaced.lastCombat.effects.filter(step => step.side === 'attacker')).toEqual([
      expect.objectContaining({ status: 'applied' }),
    ]);
  });

  it('«Амат разрывает»: меняться нечем — защита сброшена, урон полный', () => {
    const foeHand = [betaDefense('bdef', 3)];
    const opened = attackWith(
      buildState({ cardInHand: 'anubis_14', foeCell: 1, foeHand }),
      'anubis_14_1',
    );
    const defended = defendWith(opened, 'bdef_1');

    expect(defended.combat ?? null).toBeNull();
    expect(defended.lastCombat.defenseValue).toBe(0);
    expect(defended.lastCombat.combatDamage).toBe(5);
    expect(hpOf(defended, '1', 'beta')).toBe(8);
    expect(ids(discard(player(defended, '1')))).toEqual(['bdef']);
    // свойство не повторяется вторым проходом после пересборки очереди: строка «сработало», не «не сработало»
    expect(defended.lastCombat.effects.filter(step => step.side === 'attacker')).toEqual([
      expect.objectContaining({ status: 'applied' }),
    ]);
  });

  it('«Амат разрывает» — только атака: в защиту карта не годится', () => {
    const state = buildState({
      cardInHand: 'anubis_14',
      anubisCell: 1,
      amatCell: 2,
      foeCell: 3,
      foeHand: [betaAttack('batk', 6, 2)],
    });
    // атакует Бета, цель — Амат: привязка карты совпадает с атакованным бойцом
    state.turn = { ...state.turn, playerId: '1', actedRound: ['1'] };

    // тип — атака: в окне защиты подсветить нечего, свойство про защищающегося не объявить собой
    expect(card('anubis_14').type).toBe('attack');
    expect(runUi(attackWith(state, 'batk_1', '1'), '0').playableCardIds).toEqual([]);
  });
});

describe('карты Анубиса: Чёрное зеркало', () => {
  const defendState = ({ attackBonus = 2, attackValue = 6 } = {}) => {
    const state = buildState({
      map: iceMap,
      anubisCell: 2,
      foeCell: 3,
      cardInHand: 'anubis_04',
      foeHand: [betaAttack('batk', attackValue, attackBonus)],
      // Амат уводим: иначе у Беты две цели и бой встаёт на выбор цели
      withAmat: false,
    });
    // атакует Бета (её ход), Анубис защищается Саваном — как в тестах защиты Ифрита
    state.turn = { ...state.turn, playerId: '1', actedRound: ['1'] };
    return state;
  };

  /** Бета атакует, Анубис защищается Саваном. */
  const battle = state => {
    const opened = runAction(state, {
      type: 'PICK',
      kind: 'card',
      id: 'batk_1',
      playerId: '1',
    });
    return runAction(opened, { type: 'PICK', kind: 'card', id: 'anubis_04_1', playerId: '0' });
  };

  it('значение Чёрное зеркало — усиление атаки противника плюс 1', () => {
    const after = battle(defendState({ attackBonus: 2, attackValue: 6 }));

    // «становится равным бонусу карты, которой напали на вас, +1»: 2 + 1 = 3
    expect(after.lastCombat.defenseValue).toBe(3);
    expect(after.lastCombat.combatDamage).toBe(3);
    expect(hpOf(after, '0', 'anubis')).toBe(13);
  });

  it('карта без усиления не защищает: Чёрное зеркало даёт ровно +1', () => {
    const after = battle(defendState({ attackBonus: 0, attackValue: 6 }));

    expect(after.lastCombat.defenseValue).toBe(1);
    expect(after.lastCombat.combatDamage).toBe(5);
  });

  it('чужое усиление 1 даёт Савану 2 (разбор партии владельца: «должно же быть 2»)', () => {
    const after = battle(defendState({ attackBonus: 1, attackValue: 6 }));

    expect(after.lastCombat.defenseValue).toBe(2);
    expect(after.lastCombat.combatDamage).toBe(4);
  });
});

describe('карты Анубиса: позиция и контроль', () => {
  it('«Врата Дуата»: победа переносит врага на свободный песок без прохода', () => {
    const after = passDefense(attackWith(buildState({ cardInHand: 'anubis_05' }), 'anubis_05_1'));

    expect(after.lastCombat.winner).toBe('attacker');
    // свободный песок на линии один (клетка 1), но «можете» — окно ждёт решения игрока
    expect(after.targeting).toMatchObject({
      kind: 'cells',
      required: false,
      manual: true,
      moverFighterId: 'beta',
    });
    expect(after.targeting.candidates.map(entry => String(entry.cellId))).toEqual(['1']);

    const moved = runAction(after, { type: 'PICK', kind: 'cell', id: '1', playerId: '0' });

    expect(String(fighterOf(moved, '1', 'beta').currentPosition)).toBe('1');
    // постановка, а не шаг: движения «в этом ходу» у чужого бойца не появляется
    expect(fighterOf(moved, '1', 'beta').movedThisTurn ?? false).toBe(false);
    expect(ids(discard(player(moved, '0')))).toEqual(['anubis_05']);
  });

  it('«Врата Дуата»: свободного песка несколько — окно необязательное, от переноса можно отказаться', () => {
    // песок 1 и 4 свободны (Анубис и Амат стоят на 2, Бета — на льду 3)
    const map = {
      nodes: [
        { id: 1, neighbors: [2], terrain: 'desert' },
        { id: 2, neighbors: [1, 3], terrain: 'desert' },
        { id: 3, neighbors: [2, 4], terrain: 'ice' },
        { id: 4, neighbors: [3], terrain: 'desert' },
      ],
    };
    const after = passDefense(
      attackWith(buildState({ cardInHand: 'anubis_05', map }), 'anubis_05_1'),
    );

    // «можете поместить»: текст карты разрешает не помещать — окно закрывается общей кнопкой
    expect(after.targeting).toMatchObject({ kind: 'cells', required: false });
    expect(after.targeting.candidates.map(entry => String(entry.cellId)).sort()).toEqual([
      '1',
      '4',
    ]);
    expect(runUi(after, '0').controls.ok).toMatchObject({ visible: true, enabled: true });

    const declined = runAction(after, { type: 'UI_OK', playerId: '0' });
    expect(declined.targeting ?? null).toBeNull();
    expect(String(fighterOf(declined, '1', 'beta').currentPosition)).toBe('3');
  });

  it('«Врата Дуата»: песка на карте нет — свойства нет', () => {
    const after = passDefense(
      attackWith(
        buildState({ cardInHand: 'anubis_05', map: iceMap, foeCell: 3, withAmat: false }),
        'anubis_05_1',
      ),
    );

    expect(after.targeting ?? null).toBeNull();
    expect(String(fighterOf(after, '1', 'beta').currentPosition)).toBe('3');
  });

  it('«Немой приговор»: пустая рука врага бьёт его героя на 4', () => {
    const after = passDefense(attackWith(buildState({ cardInHand: 'anubis_06' }), 'anubis_06_1'));

    // 3 картой + 4 приговором
    expect(hpOf(after, '1', 'beta')).toBe(6);
  });

  it('«Немой приговор»: одна карта в руке — приговор срабатывает', () => {
    const after = passDefense(
      attackWith(
        buildState({ cardInHand: 'anubis_06', foeHand: [betaDefense('bd1', 2)] }),
        'anubis_06_1',
      ),
    );

    // 3 картой + 4 приговором: «2 карты или меньше» считается до сброса сыгранной карты
    expect(hpOf(after, '1', 'beta')).toBe(6);
  });

  it('«Немой приговор»: две карты в руке — приговор срабатывает', () => {
    const after = passDefense(
      attackWith(
        buildState({
          cardInHand: 'anubis_06',
          foeHand: [betaDefense('bd1', 2), betaDefense('bd2', 2)],
        }),
        'anubis_06_1',
      ),
    );

    expect(hpOf(after, '1', 'beta')).toBe(6);
  });

  it('«Немой приговор»: три карты в руке — удара нет', () => {
    const after = passDefense(
      attackWith(
        buildState({
          cardInHand: 'anubis_06',
          foeHand: [betaDefense('bd1', 2), betaDefense('bd2', 2), betaDefense('bd3', 2)],
        }),
        'anubis_06_1',
      ),
    );

    expect(hpOf(after, '1', 'beta')).toBe(10);
  });

  it('«Обряд бальзамирования»: карта эффекта из сброса возвращается в руку', () => {
    const state = buildState({
      cardInHand: 'anubis_07',
      withAmat: false,
      discardCards: [
        {
          id: 'anubis_09',
          instanceId: 'anubis_09_1',
          title: 'Суд молчит',
          type: 'effect',
          bonus: 2,
        },
        betaDefense('bd1', 2),
      ],
    });

    const opened = passDefense(attackWith(state, 'anubis_07_1'));

    // в сбросе только карта эффекта — кандидат один, но выбор настоящий: окно ждёт подтверждения
    expect(opened.targeting).toMatchObject({ kind: 'options', required: false });
    expect(opened.targeting.candidates.map(entry => entry.optionId)).toEqual(['anubis_09_1']);

    const picked = runAction(opened, {
      type: 'PICK',
      kind: 'option',
      id: 'anubis_09_1',
      playerId: '0',
    });
    const after = runAction(picked, { type: 'UI_OK', playerId: '0' });

    // вернулась та же копия: `id` карты и ключ копии (`instanceId`) — разные вещи
    expect(ids(hand(player(after, '0')), 'instanceId')).toEqual(['anubis_09_1']);
    expect(ids(discard(player(after, '0')), 'instanceId').sort()).toEqual(['anubis_07_1', 'bd1_1']);
  });

  it('«Обряд бальзамирования»: карт эффекта в сбросе нет — свойства нет', () => {
    const state = buildState({
      cardInHand: 'anubis_07',
      withAmat: false,
      discardCards: [betaDefense('bd1', 2)],
    });

    const after = passDefense(attackWith(state, 'anubis_07_1'));

    expect(after.targeting ?? null).toBeNull();
    expect(ids(hand(player(after, '0')))).toEqual([]);
  });

  it('«Тайна канопы»: пустая колода не раскрывается и окна не открывает', () => {
    const state = buildState({
      cardInHand: 'anubis_08',
      anubisCell: 2,
      amatCell: 2,
      foeCell: 1,
      anubisHandExtra: [],
    });
    player(state, '0').deck = zone([]);

    const after = passDefense(attackWith(state, 'anubis_08_1'));

    expect(after.reveal ?? null).toBeNull();
    expect(after.targeting ?? null).toBeNull();
  });

  it('«Тайна канопы»: единственная цель — окно всё равно спрашивает, урон необязательный', () => {
    const state = buildState({
      cardInHand: 'anubis_08',
      anubisCell: 2,
      amatCell: 2,
      foeCell: 1,
      anubisHandExtra: [],
    });
    player(state, '0').deck = zone([
      { id: 'deck_low', title: 'Low', type: 'effect', value: 0, bonus: 1 },
      { id: 'deck_top', title: 'Top', type: 'effect', value: 0, bonus: 2 },
    ]);

    const after = passDefense(attackWith(state, 'anubis_08_1'));

    // «может нанести урон» — решает игрок: окно открыто, автовыбора нет даже при одной цели
    expect(after.targeting).toMatchObject({ kind: 'fighters', count: 1, required: false });
    expect(after.targeting.candidates.map(entry => String(entry.fighterId))).toEqual(['beta']);
    // 13 − 3 боем (атака 3 без защиты); карта ещё ничего не нанесла
    expect(hpOf(after, '1', 'beta')).toBe(10);
    // раскрытие ещё открыто: под низ карта уходит после решения по урону
    expect(after.reveal?.[0]?.cards).toHaveLength(1);

    const hit = runAction(after, { type: 'PICK', kind: 'fighter', id: 'beta', playerId: '0' });

    // 10 − 2 бонуса раскрытой карты
    expect(hpOf(hit, '1', 'beta')).toBe(8);
    expect(hit.reveal ?? null).toBeNull();
    expect(ids(player(hit, '0').deck.cards)).toEqual(['deck_top', 'deck_low']);
  });

  it('«Тайна канопы»: от урона можно отказаться — раскрытая карта всё равно уходит под низ', () => {
    const state = buildState({
      cardInHand: 'anubis_08',
      anubisCell: 2,
      amatCell: 2,
      foeCell: 1,
      anubisHandExtra: [],
    });
    player(state, '0').deck = zone([
      { id: 'deck_low', title: 'Low', type: 'effect', value: 0, bonus: 1 },
      { id: 'deck_top', title: 'Top', type: 'effect', value: 0, bonus: 2 },
    ]);

    const opened = passDefense(attackWith(state, 'anubis_08_1'));
    const declined = runAction(opened, { type: 'UI_OK', playerId: '0' });

    // отказ — это не урон: карта битвы 3, свойство не сработало
    expect(hpOf(declined, '1', 'beta')).toBe(10);
    expect(declined.targeting ?? null).toBeNull();
    expect(declined.reveal ?? null).toBeNull();
    expect(ids(player(declined, '0').deck.cards)).toEqual(['deck_top', 'deck_low']);
  });

  it('«Тайна канопы»: несколько целей — окно выбора, урон по выбранному', () => {
    const state = buildState({
      cardInHand: 'anubis_08',
      anubisCell: 2,
      amatCell: 2,
      foeCell: 1,
      anubisHandExtra: [],
    });
    player(state, '1').fighters.push(unit('gamma', 1, 6));
    player(state, '0').deck = zone([
      { id: 'deck_low', title: 'Low', type: 'effect', value: 0, bonus: 1 },
      { id: 'deck_top', title: 'Top', type: 'effect', value: 0, bonus: 2 },
    ]);

    // двое врагов в радиусе: сначала атакующий выбирает защитника, потом тот пропускает защиту
    const defenderChosen = runAction(attackWith(state, 'anubis_08_1'), {
      type: 'PICK',
      kind: 'fighter',
      id: 'beta',
      playerId: '0',
    });
    const opened = passDefense(defenderChosen);

    // раскрытие ещё открыто: под низ карта уходит после выбора цели
    expect(opened.reveal?.[0]?.cards).toHaveLength(1);
    expect(opened.targeting).toMatchObject({ kind: 'fighters', count: 1, required: false });
    expect(opened.targeting.candidates.map(entry => String(entry.fighterId)).sort()).toEqual([
      'beta',
      'gamma',
    ]);

    const hit = runAction(opened, { type: 'PICK', kind: 'fighter', id: 'gamma', playerId: '0' });

    expect(hpOf(hit, '1', 'gamma')).toBe(4);
    // защитник получил только урон боя (3), карта «Канопы» ушла в другую цель
    expect(hpOf(hit, '1', 'beta')).toBe(10);
    expect(hit.combat ?? null).toBeNull();
    expect(hit.reveal ?? null).toBeNull();
    expect(ids(player(hit, '0').deck.cards)).toEqual(['deck_top', 'deck_low']);
  });
});

describe('карты Анубиса: эффекты', () => {
  const playEffect = (state, cardId, playerId = '0') =>
    runAction(state, { type: 'PICK', kind: 'card', id: `${cardId}_1`, playerId });

  it('«Суд молчит»: тихий ход даёт карту и выбор из двух верхних', () => {
    const state = buildState({ cardInHand: 'anubis_09' });
    player(state, '0').deck = zone([
      { id: 'deck_low', title: 'Low', bonus: 1 },
      { id: 'deck_mid', title: 'Mid', bonus: 1 },
      { id: 'deck_top', title: 'Top', bonus: 1 },
    ]);
    const hero = fighterOf(state, '0', 'anubis');
    hero.currentHp = 12;

    const opened = playEffect(state, 'anubis_09');

    // добор уже прошёл: верхняя карта в руке; окно показывает две оставшиеся верхние
    expect(ids(hand(player(opened, '0')))).toEqual(['deck_top']);
    expect(opened.targeting).toMatchObject({ kind: 'options', count: 1, required: true });
    expect(opened.targeting.candidates.map(entry => entry.optionId).sort()).toEqual([
      'deck_low',
      'deck_mid',
    ]);

    const picked = runAction(opened, {
      type: 'PICK',
      kind: 'option',
      id: 'deck_mid',
      playerId: '0',
    });
    const after = runAction(picked, { type: 'UI_OK', playerId: '0' });

    // выбранная взята, вторая (deck_low) ушла под низ — осталась одна и та же карта
    expect(ids(hand(player(after, '0')))).toEqual(['deck_top', 'deck_mid']);
    expect(ids(player(after, '0').deck.cards)).toEqual(['deck_low']);
  });

  it('«Суд молчит»: двигавшийся герой берёт карту без выбора', () => {
    const state = buildState({ cardInHand: 'anubis_09', moved: true });
    const hero = fighterOf(state, '0', 'anubis');
    hero.currentHp = 12;
    player(state, '0').deck = zone([
      { id: 'deck_low', title: 'Low', bonus: 1 },
      { id: 'deck_top', title: 'Top', bonus: 1 },
    ]);

    const after = playEffect(state, 'anubis_09');

    // выбор — только за тихий ход; шаг его отменяет, добор остаётся
    expect(after.targeting ?? null).toBeNull();
    expect(ids(hand(player(after, '0')))).toEqual(['deck_top']);
    expect(hpOf(after, '0', 'anubis')).toBe(12);
  });

  it('«Плач по Амат»: убитая Амат возвращает Анубису 2 здоровья и поднимает Пелену', () => {
    const state = buildState({ cardInHand: 'anubis_10', withAmat: false });
    player(state, '0').lost = [unit('amat', null, 0, { type: 'assistant', group: 'amat' })];
    fighterOf(state, '0', 'anubis').currentHp = 12;

    const after = playEffect(state, 'anubis_10');

    expect(hpOf(after, '0', 'anubis')).toBe(14);
    // карту карта больше не приносит: её свойство — здоровье и пелена
    expect(ids(hand(player(after, '0')))).toEqual([]);
    // пелена поднимается до начала своего следующего хода
    expect(player(after, '0').items[0]).toMatchObject({
      state: 'active',
      temporary: { until: 'turnStart', restore: 'inactive' },
    });
  });

  it('«Плач по Амат»: пока Амат жива, эффектом карта не предлагается — только топливом', () => {
    const state = buildState({ cardInHand: 'anubis_10', withAmat: true });
    const ui = runUi(state, '0');

    // состояние не сошлось: действие карта не открывает, но сбросить её ради усиления можно
    expect(ui.playableCardIds).toEqual([]);
    expect(ui.disabledCardIds).toEqual(['anubis_10_1']);
    expect(card('anubis_10').bonus).toBe(1);
  });

  it('«Книга мёртвых»: сожжение улик без весов, карта остаётся в сбросе навсегда', () => {
    expect(card('anubis_11')).toMatchObject({
      type: 'effect',
      value: null,
      bonus: 3,
      quantity: 1,
      fighter: 'anubis',
      noReturn: true,
    });
    // весы — сравнение усилений в битве; у эффекта оппонент картой не отвечает
    expect(card('anubis_11').tags ?? []).toEqual([]);
    expect(card('anubis_11').text).not.toContain('Помилование');
    expect(card('anubis_11').text).toContain('не может быть возвращена');
    expect(card('anubis_11').rules.map(rule => rule.moment)).toEqual([
      'effect',
      'picked',
      'picked',
    ]);
    for (const rule of card('anubis_11').rules) expect(isMoment(rule.moment)).toBe(true);
    // кого бить, решает игрок: правило эффекта открывает окно выбора среди героев врагов
    expect(card('anubis_11').rules[0].then[0]).toMatchObject({
      action: 'SET_TARGETING',
      op: 'open',
      kind: 'fighters',
      candidates: '$heroes',
      count: 1,
      auto: true,
    });
    // урон равен числу эффектов в сбросе: факт `CARDS` отдаёт число, `SET_HEALTH` — урон
    expect(card('anubis_11').rules[1].then[0]).toMatchObject({
      action: 'SET_HEALTH',
      fighterIds: '$picked',
      damage: '$n',
    });
    expect(
      card('anubis_11').rules[1].when.some(
        condition => condition.fact === 'CARDS' && condition.params.count === true,
      ),
    ).toBe(true);
  });

  it('«Книга мёртвых»: урон в лицо равен числу карт эффектов в сбросе', () => {
    const state = buildState({
      cardInHand: 'anubis_11',
      withAmat: true,
      shroudState: 'active',
      discardCards: [
        {
          id: 'anubis_09',
          instanceId: 'anubis_09_1',
          title: 'Суд молчит',
          type: 'effect',
          bonus: 2,
        },
      ],
    });

    const after = playEffect(state, 'anubis_11');

    // в сбросе лежал один эффект, сыгранная карта тоже эффект — 2 урона герою
    expect(hpOf(after, '1', 'beta')).toBe(11);
    expect(ids(discard(player(after, '0')))).toContain('anubis_11');
    // вражеский герой один — движок отмечает его сам, окна нет
    expect(after.targeting ?? null).toBeNull();
  });

  it('«Книга мёртвых»: врагов несколько — бить выбирает игрок, а не порядок партии', () => {
    const state = buildState({
      cardInHand: 'anubis_11',
      withAmat: true,
      shroudState: 'active',
      discardCards: [
        {
          id: 'anubis_09',
          instanceId: 'anubis_09_1',
          title: 'Суд молчит',
          type: 'effect',
          bonus: 2,
        },
      ],
    });
    state.players.push(slot('2', 'Гамма', 3, [unit('gamma', 4, 10)], []));

    const opened = playEffect(state, 'anubis_11');

    // урон не уходит первому по порядку: открыто окно выбора среди героев врагов
    expect(opened.targeting).toMatchObject({
      playerId: '0',
      kind: 'fighters',
      count: 1,
      required: true,
    });
    expect(opened.targeting.candidates.map(entry => entry.fighterId).sort()).toEqual([
      'beta',
      'gamma',
    ]);
    // обе цели подсвечены на доске: кликать можно по любой
    expect(runUi(opened, '0').highlightedFighterIds.sort()).toEqual(['beta', 'gamma']);
    expect(hpOf(opened, '1', 'beta')).toBe(13);
    expect(hpOf(opened, '2', 'gamma')).toBe(10);

    const after = runAction(opened, { type: 'PICK', kind: 'fighter', id: 'gamma', playerId: '0' });

    // в сбросе был один эффект, сыгранная карта тоже эффект — 2 урона выбранному герою
    expect(hpOf(after, '2', 'gamma')).toBe(8);
    expect(hpOf(after, '1', 'beta')).toBe(13);
    expect(after.targeting ?? null).toBeNull();
  });

  it('«Книга мёртвых»: двигавшийся Анубис улики не сжигает', () => {
    const state = buildState({
      cardInHand: 'anubis_11',
      withAmat: true,
      shroudState: 'active',
      moved: true,
      discardCards: [
        {
          id: 'anubis_09',
          instanceId: 'anubis_09_1',
          title: 'Суд молчит',
          type: 'effect',
          bonus: 2,
        },
      ],
    });

    const after = playEffect(state, 'anubis_11');

    expect(hpOf(after, '1', 'beta')).toBe(13);
  });

  it('«Книга мёртвых»: сожжённую карту не вернуть «Обряд бальзамирования»', () => {
    const state = buildState({
      cardInHand: 'anubis_07',
      withAmat: false,
      discardCards: [
        {
          id: 'anubis_11',
          instanceId: 'anubis_11_1',
          title: 'Книга мёртвых',
          type: 'effect',
          bonus: 3,
          noReturn: true,
        },
      ],
    });

    // возвращать нечего: единственная карта эффекта помечена `noReturn`, окна нет
    const after = passDefense(attackWith(state, 'anubis_07_1'));

    expect(after.targeting ?? null).toBeNull();
  });

  /** Линия 1—2—3—4: песок на 1, 2 и 4, лёд на 3 — свободного песка на карте два. */
  const sandMap = {
    id: 'sand',
    nodes: [
      { id: 1, neighbors: [2], terrain: 'desert' },
      { id: 2, neighbors: [1, 3], terrain: 'desert' },
      { id: 3, neighbors: [2, 4], terrain: 'ice' },
      { id: 4, neighbors: [3], terrain: 'desert' },
    ],
  };

  const pickCell = (state, cellId, playerId = '0') =>
    runAction(state, { type: 'PICK', kind: 'cell', id: cellId, playerId });

  const placeFighter = (state, fighterId, cellId, playerId = '0') =>
    runAction(state, { type: 'PICK', kind: 'cell', id: cellId, fighterId, playerId });

  it('«Путь на закат»: описана правилами, перенос — без прохода', () => {
    expect(card('anubis_12').rules.map(rule => rule.moment)).toEqual(['effect', 'picked']);
    for (const rule of card('anubis_12').rules) expect(isMoment(rule.moment)).toBe(true);
    expect(card('anubis_12')).toMatchObject({
      type: 'effect',
      value: null,
      bonus: 1,
      quantity: 2,
      fighter: 'anubis',
    });
    expect(card('anubis_12').rules[0].when[1]).toMatchObject({
      fact: 'CELLS',
      params: { terrain: 'desert', free: true },
      var: 'cells',
    });
    // постановку без прохода помечает `teleport`: иначе перенос считался бы движением
    expect(card('anubis_12').rules[1].then[0]).toMatchObject({
      action: 'SET_FIGHTER_CELL',
      fighterId: 'anubis',
      teleport: true,
    });
  });

  it('«Путь на закат»: окно со свободными клетками пустыни', () => {
    const state = buildState({ map: sandMap, cardInHand: 'anubis_12', anubisCell: 2, foeCell: 3 });

    const after = playEffect(state, 'anubis_12');

    expect(after.targeting).toMatchObject({ playerId: '0', kind: 'cells', required: true });
    // Анубис стоит на песке 2, Бета — на льду 3: свободны 1 и 4
    expect(after.targeting.candidates.map(entry => entry.cellId).sort()).toEqual(['1', '4']);
    expect(runUi(after, '0').highlightedCellIds.sort()).toEqual(['1', '4']);
    // окно требует выбора: без клика перенос не случается
    expect(String(fighterOf(after, '0', 'anubis').currentPosition)).toBe('2');
  });

  it('«Путь на закат»: перенос на выбранный песок не считается движением и лечит на 1', () => {
    const state = buildState({ map: sandMap, cardInHand: 'anubis_12', anubisCell: 2, foeCell: 3 });
    fighterOf(state, '0', 'anubis').currentHp = 10;

    const moved = pickCell(playEffect(state, 'anubis_12'), '4');
    const anubis = fighterOf(moved, '0', 'anubis');

    expect(String(anubis.currentPosition)).toBe('4');
    // перенос — не шаг: покой хода цел, «Суд молчит» и «Кара стража» ещё работают
    expect(anubis.movedThisTurn).toBeFalsy();
    expect(moved.movement ?? null).toBeNull();
    expect(moved.targeting ?? null).toBeNull();
    // восстановление идёт за переносом
    expect(anubis.currentHp).toBe(11);
  });

  it('«Путь на закат»: единственный свободный песок движок отмечает сам', () => {
    // Амат не выставлена: на линии 1—2—3—4 свободен ровно один песок — 2
    const state = buildState({
      cardInHand: 'anubis_12',
      anubisCell: 1,
      foeCell: 4,
      withAmat: false,
    });

    const after = playEffect(state, 'anubis_12');

    expect(after.targeting ?? null).toBeNull();
    expect(String(fighterOf(after, '0', 'anubis').currentPosition)).toBe('2');
  });

  it('«Путь на закат»: на не-песок так не попасть', () => {
    const state = buildState({ map: sandMap, cardInHand: 'anubis_12', anubisCell: 2, foeCell: 3 });
    const played = playEffect(state, 'anubis_12');

    expect(() => pickCell(played, '3')).toThrow(/не среди кандидатов/);
  });

  it('«Путь на закат»: без свободного песка эффектом не предлагается — только топливом', () => {
    // на ледяной карте пустыни нет вовсе
    const state = buildState({ map: iceMap, cardInHand: 'anubis_12' });
    const ui = runUi(state, '0');

    expect(ui.playableCardIds).toEqual([]);
    expect(ui.disabledCardIds).toEqual(['anubis_12_1']);
    expect(card('anubis_12').bonus).toBe(1);
  });

  it('«Путь на закат»: замороженному перенос закрыт — карта не предлагается', () => {
    const state = buildState({
      cardInHand: 'anubis_12',
      anubisCell: 1,
      foeCell: 4,
      withAmat: false,
    });
    fighterOf(state, '0', 'anubis').frozen = true;

    const ui = runUi(state, '0');

    expect(ui.playableCardIds).toEqual([]);
    expect(ui.disabledCardIds).toEqual(['anubis_12_1']);
  });
});

describe('карты Анубиса: удар в ходу снимает суд', () => {
  it('удар картой ставит бойцу «наносил урон в этом ходу»', () => {
    const after = passDefense(attackWith(buildState(), 'anubis_01_1'));

    expect(fighterOf(after, '0', 'anubis').dealtDamageThisTurn).toBe(true);
  });

  it('начало следующего хода флаг снимает: в новом ходу суд снова работает', () => {
    const struck = passDefense(attackWith(buildState({ foeHp: 21 }), 'anubis_01_1'));
    // ход Анубиса передан дальше и вернулся к нему: флаг живёт ровно один ход
    const next = runLifecycle({ ...struck, hook: PHASES.turnStart });

    expect(fighterOf(next, '0', 'anubis').dealtDamageThisTurn).toBe(false);
  });
});

describe('карты Анубиса: весы при целой пелене', () => {
  /** Бета атакует Анубиса (её ход), Анубис отвечает картой защиты. */
  const defendBattle = (state, cardId, attackId = 'batk_1') => {
    state.turn = { ...state.turn, playerId: '1', actedRound: ['1'] };
    const opened = runAction(state, { type: 'PICK', kind: 'card', id: attackId, playerId: '1' });
    return runAction(opened, { type: 'PICK', kind: 'card', id: cardId, playerId: '0' });
  };

  it('«Печать Маат»: усиление врага не больше нашего — помилование берёт карту', () => {
    const state = buildState({
      cardInHand: 'anubis_03',
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 3, { bonus: 1 })],
    });
    player(state, '0').deck = zone([{ id: 'deck_low', title: 'Low', bonus: 1 }]);

    const after = defendWith(attackWith(state, 'anubis_03_1'), 'bdef_1');

    expect(ids(hand(player(after, '0')))).toEqual(['deck_low']);
    expect(hand(player(after, '1'))).toHaveLength(0);
    // весы — два разных свойства: несработавшее «Наказание» видно отдельной строкой со своим текстом
    const steps = after.lastCombat.effects.filter(
      step => step.side === 'attacker' && step.moment === 'afterCombat',
    );
    expect(steps.map(step => step.text)).toEqual([
      'Помилование: возьмите 1 карту.',
      'Наказание: оппонент уничтожает 1 случайную карту в своем сбросе.',
    ]);
    expect(steps.map(step => step.status)).toEqual(['applied', 'skipped']);
  });

  it('«Печать Маат»: усиление врага строго больше — наказание уничтожает карту сброса', () => {
    const state = buildState({
      cardInHand: 'anubis_03',
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 3, { bonus: 3 }), betaDefense('spare', 2, { bonus: 1 })],
      foeDiscard: [betaDefense('fallen', 2, { bonus: 1 })],
    });

    const after = defendWith(attackWith(state, 'anubis_03_1'), 'bdef_1');

    // сыгранная защита уходит в сброс при закрытии боя, старая карта сброса уничтожена;
    // рука не тронута — `spare` остаётся у соперника
    expect(ids(hand(player(after, '1')))).toEqual(['spare']);
    expect(ids(discard(player(after, '1')))).toEqual(['bdef']);
    expect(ids(player(after, '1').destroyed.cards)).toEqual(['fallen']);
  });

  it('«Печать Маат»: пелена не активна — суда нет, карта не берётся', () => {
    const state = buildState({
      cardInHand: 'anubis_03',
      shroudState: 'inactive',
      foeHand: [betaDefense('bdef', 3, { bonus: 3 }), betaDefense('spare', 2, { bonus: 1 })],
    });
    player(state, '0').deck = zone([{ id: 'deck_low', title: 'Low', bonus: 1 }]);

    const after = defendWith(attackWith(state, 'anubis_03_1'), 'bdef_1');

    expect(ids(hand(player(after, '0')))).toEqual([]);
    expect(ids(hand(player(after, '1')))).toEqual(['spare']);
  });

  it('«Чёрное зеркало»: яростная атака — наказание укрепляет копию на +2', () => {
    const state = buildState({
      map: iceMap,
      anubisCell: 2,
      foeCell: 3,
      cardInHand: 'anubis_04',
      shroudState: 'active',
      withAmat: false,
      foeHand: [betaAttack('batk', 6, 3)],
    });

    const after = defendBattle(state, 'anubis_04_1');

    // копия чужого усиления 3, +1 из текста и ещё +2 за грех нападающего: удар 6 гасится целиком
    expect(after.lastCombat.defenseValue).toBe(6);
    expect(after.lastCombat.combatDamage).toBe(0);
  });

  it('«Чёрное зеркало»: лёгкая атака — помилование приносит две карты после битвы', () => {
    const state = buildState({
      map: iceMap,
      anubisCell: 2,
      foeCell: 3,
      cardInHand: 'anubis_04',
      shroudState: 'active',
      withAmat: false,
      foeHand: [betaAttack('batk', 6, 1)],
    });
    fighterOf(state, '0', 'anubis').currentHp = 10;
    player(state, '0').deck = zone([
      { id: 'deck_top', title: 'Top', bonus: 1 },
      { id: 'deck_mid', title: 'Mid', bonus: 1 },
    ]);

    const after = defendBattle(state, 'anubis_04_1');

    // копия усиления 1 плюс 1 из текста: 4 урона, зато помилование приносит две карты в руку
    expect(after.lastCombat.defenseValue).toBe(2);
    expect(hpOf(after, '0', 'anubis')).toBe(6);
    expect(ids(hand(player(after, '0'))).sort()).toEqual(['deck_mid', 'deck_top']);
  });

  it('«Врата Дуата»: тяжёлая атака — свойства чужой карты не действуют, числа остаются', () => {
    const state = buildState({
      map: iceMap,
      anubisCell: 2,
      foeCell: 3,
      cardInHand: 'anubis_05',
      shroudState: 'active',
      withAmat: false,
      foeHand: [betaAttack('batk', 6, 3)],
    });

    const after = defendBattle(state, 'anubis_05_1');

    // отменяются тексты, а не значение: атака 6 против защиты 3
    expect(after.lastCombat.attackValue).toBe(6);
    expect(after.lastCombat.combatDamage).toBe(3);
    // Анубис получил 3 урона боем: 16 − 3
    expect(hpOf(after, '0', 'anubis')).toBe(13);
  });

  it('«Врата Дуата»: лёгкая атака — помилование обнуляет карту оппонента', () => {
    const state = buildState({
      map: iceMap,
      anubisCell: 2,
      foeCell: 3,
      cardInHand: 'anubis_05',
      shroudState: 'active',
      withAmat: false,
      foeHand: [betaAttack('batk', 6, 1)],
    });

    const after = defendBattle(state, 'anubis_05_1');

    expect(after.lastCombat.attackValue).toBe(0);
    expect(after.lastCombat.winner).toBe('defender');
    expect(after.lastCombat.combatDamage).toBe(0);
  });

  it('«Врата Дуата»: помилование обнуляет базу до бонуса защитника, а не стирает его', () => {
    // Анубис атакует, защитник играет карту с бонусом «во время битвы» +2.
    // МГНОВЕННОЕ помилование ставит базу в 0 ДО бонуса — защита 2, а не 0 (жалоба владельца)
    const state = buildState({
      cardInHand: 'anubis_05',
      shroudState: 'active',
      withAmat: false,
      foeHand: [
        betaDefense('bdef', 4, {
          bonus: 1,
          rules: [
            {
              moment: 'duringCombat',
              when: [],
              then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
            },
          ],
        }),
      ],
    });

    const after = defendWith(attackWith(state, 'anubis_05_1'), 'bdef_1');

    expect(after.lastCombat.attackValue).toBe(3);
    expect(after.lastCombat.defenseValue).toBe(2);
    expect(after.lastCombat.combatDamage).toBe(1);
  });

  it('«Немой приговор»: наказание бьёт бойца оппонента на 3', () => {
    const state = buildState({
      cardInHand: 'anubis_06',
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 1, { bonus: 3 }), betaDefense('spare', 1)],
    });

    const after = defendWith(attackWith(state, 'anubis_06_1'), 'bdef_1');

    // 3 урона картой + 4 приговором (в руке осталась 1 карта) + 3 судом = 9
    expect(hpOf(after, '1', 'beta')).toBe(4);
  });

  it('«Немой приговор»: помилование двигает Анубиса или Амат', () => {
    const state = buildState({
      cardInHand: 'anubis_06',
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 1, { bonus: 1 }), betaDefense('spare', 1)],
    });

    const after = defendWith(attackWith(state, 'anubis_06_1'), 'bdef_1');

    expect(after.movement).toMatchObject({
      playerId: '0',
      fighters: ['anubis', 'amat'],
      budget: 2,
      optional: true,
      teleport: true,
    });
  });

  it('«Немой приговор»: помилование щитом — в защиту урон боя меньше на 2', () => {
    const state = buildState({
      map: iceMap,
      anubisCell: 2,
      foeCell: 3,
      cardInHand: 'anubis_06',
      shroudState: 'active',
      withAmat: false,
      foeHand: [betaAttack('batk', 6, 1)],
    });

    const after = defendBattle(state, 'anubis_06_1');

    // печатная 3 плюс 2 от суда: 6 − 5 = 1 урон вместо 3
    expect(after.lastCombat.defenseValue).toBe(5);
    expect(after.lastCombat.combatDamage).toBe(1);
  });

  it('«Немой приговор»: щит — только в защиту, в атаку значение прежнее', () => {
    const state = buildState({
      cardInHand: 'anubis_06',
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 1, { bonus: 1 })],
    });

    const after = defendWith(attackWith(state, 'anubis_06_1'), 'bdef_1');

    expect(after.lastCombat.attackValue).toBe(3);
  });

  it('«Амат ждёт»: помилование уводит Амат на единственный свободный песок', () => {
    const pardoned = buildState({
      cardInHand: 'anubis_13',
      amatCell: 2,
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 2, { bonus: 2 }), betaDefense('spare', 1)],
    });
    fighterOf(pardoned, '0', 'amat').currentHp = 5;
    const waiting = defendWith(attackWith(pardoned, 'anubis_13_1'), 'bdef_1');

    // свободный песок один, но «можете» — окно ждёт выбора или отказа
    expect(waiting.targeting).toMatchObject({
      kind: 'cells',
      required: false,
      manual: true,
      moverFighterId: 'amat',
    });
    expect(waiting.targeting.candidates.map(entry => String(entry.cellId))).toEqual(['1']);

    const moved = runAction(waiting, { type: 'PICK', kind: 'cell', id: '1', playerId: '0' });

    expect(hpOf(moved, '0', 'amat')).toBe(7);
    expect(String(fighterOf(moved, '0', 'amat').currentPosition)).toBe('1');
    expect(moved.targeting ?? null).toBeNull();
  });

  it('«Амат ждёт»: наказание бьёт героя, когда чужой бонус выше', () => {
    const punished = buildState({
      cardInHand: 'anubis_13',
      amatCell: 2,
      shroudState: 'active',
      foeHand: [betaDefense('bdef', 2, { bonus: 4 }), betaDefense('spare', 1)],
    });
    const after = defendWith(attackWith(punished, 'anubis_13_1'), 'bdef_1');
    // 4 − 2 = 2 урона картой и 3 судом
    expect(after.lastCombat.combatDamage).toBe(2);
    expect(hpOf(after, '1', 'beta')).toBe(8);
  });
});
