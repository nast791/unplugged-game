import { describe, expect, it } from 'vitest';
import { SET_COMBAT } from '#shared/actions/combat.js';
import { SET_MOVEMENT } from '#shared/actions/movement.js';
import { SET_TARGETING } from '#shared/actions/targeting.js';
import { advanceCombat } from '#shared/cards/run.js';
import { STATUSES } from '#shared/constants/statuses.js';
import { runAction } from '#shared/core.js';
import { runRules } from '#shared/rules/run.js';
import { runSkillMoment } from '#shared/skills/run.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import eva from '../../../server/content/heroes/eva/index.js';
import { createState, fighter, hand, player } from '../../fixtures/state.js';

/**
 * Колода Евы: пороги по потраченным жизням, Ослепление и возврат в область гибели.
 * Проверяем правила карт на собранном бое и на живом состоянии, а не «поле существует»:
 * каждая карта либо меняет числа боя, либо ставит статус, либо двигает карты.
 */

const cardOf = id => evaCards.find(entry => entry.id === id);

/**
 * Линия из пяти клеток: 8 и 9 — пустыня (её область), 10 — вода, 11 и 12 — лес.
 * Так проверяются и «в её области» (`eva_04`, `eva_10`), и «вне её области».
 */
const lineMap = {
  id: 'eva-line',
  name: 'Eva line',
  nodes: [
    { id: 8, terrain: 'desert' },
    { id: 9, terrain: 'desert' },
    { id: 10, terrain: 'water' },
    { id: 11, terrain: 'forest' },
    { id: 12, terrain: 'forest' },
  ].map((node, index, list) => ({
    ...node,
    x: index,
    y: 0,
    neighbors: [list[index - 1]?.id, list[index + 1]?.id].filter(id => id != null),
  })),
};

/**
 * Партия за Еву: она стоит на 9 (пустыня), боец противника — где скажут. Бой и его итог уже
 * записаны (`state.combat`, `state.lastCombat`): карты читают `COMBAT` и `lastCombat`.
 */
const evaState = ({
  evaCell = 9,
  betaCell = 8,
  spent = 0,
  lives = 9,
  attackValue = 3,
  winner = 'attacker',
} = {}) => {
  const state = createState({ map: lineMap });
  const me = player(state, '0');
  me.skill = structuredClone(eva.skill);
  me.fighters = [
    fighter({
      id: 'eva',
      name: 'Ева (Евлентий)',
      type: 'hero',
      currentPosition: evaCell,
      currentHp: 9,
      startHp: 9,
      move: 3,
      attackRange: 1,
    }),
  ];
  // две кучки, как в паке: `life` — активные жетоны (видимые), `life_spent` — потраченные
  me.items = [
    ...Array.from({ length: lives }, (_, index) => ({
      ...structuredClone(eva.items[0]),
      id: `life_${index + 1}`,
      group: 'life',
      copies: lives,
      state: index < spent ? 'inactive' : 'active',
    })),
    ...Array.from({ length: lives }, (_, index) => ({
      ...structuredClone(eva.items[1]),
      id: `life_spent_${index + 1}`,
      group: 'life_spent',
      copies: lives,
      state: index < spent ? 'active' : 'inactive',
    })),
  ];
  player(state, '1').fighters = [
    fighter({ id: 'beta', name: 'Beta', type: 'hero', currentPosition: betaCell, currentHp: 13 }),
  ];
  state.combat = {
    attackerPlayerId: '0',
    defenderPlayerId: '1',
    attackerFighterId: 'eva',
    targetFighterId: 'beta',
    stage: 'reveal',
    attackValue,
    defenseValue: 0,
  };
  state.lastCombat = {
    attackerPlayerId: '0',
    defenderPlayerId: '1',
    attackerFighterId: 'eva',
    targetFighterId: 'beta',
    attackerRange: 1,
    winner,
    // кто именно победил: `COMBAT { winner: 'self' }` смотрит на игрока
    winnerPlayerId: winner === 'attacker' ? '0' : '1',
  };
  return state;
};

const evaFighter = state => player(state, '0').fighters.find(entry => entry.id === 'eva');

const beta = state => player(state, '1').fighters.find(entry => entry.id === 'beta');

const play = (state, id, moment) =>
  runRules(state, cardOf(id).rules, moment, {
    playerId: '0',
    source: id,
    card: cardOf(id),
  });

const combatValue = state => state.combat?.attackValue;

/** Потраченные жетоны — это активные копии второй кучки. */
const spentLives = state =>
  player(state, '0').items.filter(item => item.group === 'life_spent' && item.state === 'active')
    .length;

/** Активные жетоны — то, чем ещё можно платить. */
const activeLives = state =>
  player(state, '0').items.filter(item => item.group === 'life' && item.state === 'active').length;

describe('колода Евы: состав', () => {
  it('в начале партии один жетон уже неактивен: 8 активных, 1 потраченный', () => {
    const state = evaState();
    player(state, '0').skill = structuredClone(eva.skill);
    runSkillMoment(state, '0', 'gameStart');

    expect(activeLives(state)).toBe(8);
    expect(spentLives(state)).toBe(1);
  });

  it('14 карт, ровно 30 копий, у каждой усиление 1–4 и одна четвёрка', () => {
    expect(evaCards).toHaveLength(14);
    expect(evaCards.reduce((sum, entry) => sum + entry.quantity, 0)).toBe(30);

    const bonuses = evaCards.map(entry => entry.bonus);
    expect(Math.min(...bonuses)).toBe(1);
    expect(Math.max(...bonuses)).toBe(4);
    expect(evaCards.filter(entry => entry.bonus === 4)).toHaveLength(1);
  });

  it('типы: 4 атаки, 2 защиты, 5 гибридов, 3 эффекта; титулы уникальны', () => {
    const byType = type => evaCards.filter(entry => entry.type === type).length;

    expect(byType('attack')).toBe(4);
    expect(byType('defense')).toBe(2);
    expect(byType('hybrid')).toBe(5);
    expect(byType('effect')).toBe(3);
    expect(new Set(evaCards.map(entry => entry.title)).size).toBe(14);
  });
});

describe('пороги по потраченным жизням', () => {
  it('«Я вижу дно!» — 7 при 4 потраченных, печатная четвёрка без них', () => {
    const fresh = evaState({ attackValue: 4 });
    play(fresh, 'eva_01', 'duringCombat');
    expect(combatValue(fresh)).toBe(4);

    const spent = evaState({ attackValue: 4, spent: 4 });
    play(spent, 'eva_01', 'duringCombat');
    expect(combatValue(spent)).toBe(7);
  });

  it('«Генеральный директор» даёт +2 со второго потраченного жетона', () => {
    const one = evaState({ spent: 1 });
    play(one, 'eva_07', 'duringCombat');
    expect(combatValue(one)).toBe(3);

    const two = evaState({ spent: 2 });
    play(two, 'eva_07', 'duringCombat');
    expect(combatValue(two)).toBe(5);
  });

  it('«Мастер акупунктуры»: 1 урон в области Евы, 2 — с трёх потраченных', () => {
    const low = evaState({ spent: 2 });
    play(low, 'eva_04', 'afterCombat');
    expect(beta(low).currentHp).toBe(12);

    const high = evaState({ spent: 3 });
    play(high, 'eva_04', 'afterCombat');
    expect(beta(high).currentHp).toBe(11);
  });

  it('«Мастер акупунктуры» бьёт любого противника в её области, но не вне её', () => {
    // бета в той же пустыне — задет; второй враг в лесу — нет
    const state = evaState({ spent: 3 });
    player(state, '1').fighters.push(
      fighter({ id: 'gamma', name: 'Gamma', type: 'assistant', currentPosition: 11, currentHp: 4 }),
    );

    play(state, 'eva_04', 'afterCombat');

    expect(beta(state).currentHp).toBe(11);
    expect(player(state, '1').fighters.find(entry => entry.id === 'gamma').currentHp).toBe(4);
  });
});

describe('Ослепление', () => {
  it('«Шерсть в твоём чае» вешает статус до конца его следующего хода', () => {
    const state = evaState();
    play(state, 'eva_03', 'afterCombat');

    expect(beta(state).statuses.blinded).toEqual({ until: 'ownerTurnEnd' });
  });

  it('«Шерсть в твоём чае» платит жетоном и сбрасывает случайную карту', () => {
    const state = evaState({ spent: 1 });
    // вторая карта в чужой руке: сброс случайный, но одна карта уйти обязана
    player(state, '1').hand.cards.push({
      ...player(state, '1').hand.cards[0],
      instanceId: 'bdef_2',
    });

    play(state, 'eva_03', 'afterCombat');
    expect(state.targeting?.kind).toBe('options');

    state.targeting.picked = 'life';
    play(state, 'eva_03', 'picked');

    expect(spentLives(state)).toBe(2);
    expect(hand(player(state, '1'))).toHaveLength(1);
  });

  it('«Смертельный кусь» бьёт на 5, если цель ослеплена', () => {
    const plain = evaState();
    play(plain, 'eva_02', 'duringCombat');
    expect(combatValue(plain)).toBe(3);

    const blinded = evaState();
    beta(blinded).statuses = { blinded: { until: 'ownerTurnEnd' } };
    play(blinded, 'eva_02', 'duringCombat');
    expect(combatValue(blinded)).toBe(5);
  });

  it('ослепление ставится до конца хода владельца и режет его дальность', () => {
    const state = evaState();
    Object.assign(beta(state), { attackRange: 3 });

    play(state, 'eva_03', 'afterCombat');

    expect(beta(state).attackRange).toBe(3);
    expect(beta(state).statuses.blinded.until).toBe('ownerTurnEnd');
    expect(STATUSES.blinded.attackRange).toBe(1);
  });

  it('«Сюрприз в тапках» слепит выбранного бойца в её области и сбрасывает карту его владельцу', () => {
    const state = evaState();
    player(state, '1').hand.cards.push({
      ...player(state, '1').hand.cards[0],
      instanceId: 'bdef_2',
    });

    play(state, 'eva_13', 'effect');
    expect(state.targeting?.kind).toBe('fighters');
    expect(state.targeting.candidates.map(entry => entry.fighterId)).toEqual(['beta']);

    state.targeting.picked = 'beta';
    play(state, 'eva_13', 'picked');

    expect(beta(state).statuses.blinded.until).toBe('ownerTurnEnd');
    expect(hand(player(state, '1'))).toHaveLength(1);
  });
});

describe('срыв темпа и отмена свойств', () => {
  it('«Пузом кверху» обнуляет остаток действий оппонента', () => {
    const state = evaState();
    state.turn = { ...state.turn, playerId: '1', actionsLeft: 2 };

    play(state, 'eva_06', 'afterCombat');

    expect(state.turn.actionsLeft).toBe(0);
  });

  it('«Пузом кверху» на нуле действий ничего не ломает', () => {
    const state = evaState();
    state.turn = { ...state.turn, playerId: '1', actionsLeft: 0 };

    expect(() => play(state, 'eva_06', 'afterCombat')).not.toThrow();
    expect(state.turn.actionsLeft).toBe(0);
  });

  /**
   * Замечание владельца: «закончите ход оппонента» закрывало бой само, а счётчик действий не
   * обнулялся — играть было нечем. Причина была в том, что `SET_ACTIONS { to: 0 }` снимал запись боя
   * (`lastCombat`) вместе с итогами действия: окно битвы оставалось без итога, и «Закрыть» взять было
   * неоткуда. Здесь проверяется весь путь: свойство обнуляет остаток, бой ждёт кнопки, а «Закрыть»
   * передаёт ход следующему игроку.
   */
  it('«Пузом кверху»: остаток обнуляется, бой ждёт «Закрыть», после неё ход уходит дальше', () => {
    const state = evaState();
    // бьёт оппонент: его ход и заканчивает карта защиты Евы
    state.turn = { ...state.turn, playerId: '1', actionsLeft: 1 };
    const defense = { ...structuredClone(cardOf('eva_06')), instanceId: 'eva_06_1' };
    player(state, '0').hand.cards.push(defense);
    player(state, '1').fighters[0].attackRange = 1;
    state.combat = {
      stage: 'defense',
      attackerPlayerId: '1',
      defenderPlayerId: '0',
      attackerFighterId: 'beta',
      targetFighterId: 'eva',
      attackCard: {
        id: 'beta_atk',
        instanceId: 'beta_atk_1',
        title: 'Удар',
        type: 'attack',
        value: 5,
        bonus: 0,
        fighter: 'beta',
      },
      attackValue: 5,
      defenseCard: null,
      defenseValue: 0,
    };

    SET_COMBAT(state, { op: 'defense', playerId: '0', cardId: 'eva_06_1' });
    advanceCombat(state);

    // ход оппонента закончен, но действие ещё не закрыто: единицу держит итог боя
    expect(state.turn.actionsLeft).toBe(0);
    expect(state.awaitingBattleClose).toMatchObject({
      attackerPlayerId: '1',
      defenderPlayerId: '0',
    });
    // запись боя на месте — по ней окно битвы показывает карты и свойства
    expect(state.lastCombat?.effects?.length).toBeGreaterThan(0);

    const after = runAction(state, { type: 'UI_CLOSE_BATTLE', playerId: '1' });

    expect(after.awaitingBattleClose).toBeUndefined();
    // «Закрыть» — конец действия, а действие было последним: ход у следующего игрока
    expect(String(after.turn.playerId)).toBe('0');
    expect(after.turn.actionsLeft).toBeGreaterThan(0);
  });

  it('«Жидкий кот» за жетон отменяет свойства карты оппонента', () => {
    const state = evaState({ spent: 1 });
    // Ева защищается: отменяется карта атакующего
    Object.assign(state.combat, {
      attackerPlayerId: '1',
      defenderPlayerId: '0',
      attackerFighterId: 'beta',
      targetFighterId: 'eva',
    });

    play(state, 'eva_08', 'duringCombat');
    expect(state.targeting?.kind).toBe('options');

    state.targeting.picked = 'life';
    play(state, 'eva_08', 'picked');

    expect(state.combat.cancelled.attacker).toBe(true);
    expect(spentLives(state)).toBe(2);
  });

  it('«Подушка безопасности»: +2 при узкой руке врага и обнуление его карты за жетон', () => {
    const state = evaState({ spent: 1 });
    state.combat.defenderPlayerId = '0';
    state.combat.attackerPlayerId = '1';
    state.combat.attackValue = 6;
    state.combat.defenseValue = 3;
    player(state, '1').hand.cards = player(state, '1').hand.cards.slice(0, 3);

    play(state, 'eva_05', 'duringCombat');
    expect(state.combat.defenseValue).toBe(5);

    state.targeting.picked = 'life';
    play(state, 'eva_05', 'picked');

    expect(state.combat.attackValue).toBe(0);
    expect(spentLives(state)).toBe(2);
  });
});

describe('сбросы и доборы', () => {
  it('«Пирожочек с начинкой» выбивает выбранную карту и даёт добор', () => {
    const state = evaState();
    player(state, '1').hand.cards = [
      {
        id: 'beta_def',
        instanceId: 'beta_def_0',
        title: 'BDef',
        type: 'defense',
        value: 3,
        bonus: 1,
        fighter: 'beta',
      },
    ];

    play(state, 'eva_09', 'afterCombat');
    expect(state.targeting?.kind).toBe('options');
    expect(state.targeting.candidates.map(entry => entry.optionId)).toEqual(['beta_def_0']);

    state.targeting.picked = 'beta_def_0';
    play(state, 'eva_09', 'picked');

    expect(hand(player(state, '1'))).toHaveLength(0);
    expect(hand(player(state, '0'))).toHaveLength(4);
  });

  it('«Пирожочек с начинкой» работает и без победы, если цель ослеплена', () => {
    const state = evaState({ winner: 'defender' });
    beta(state).statuses = { blinded: { until: 'ownerTurnEnd' } };

    play(state, 'eva_09', 'afterCombat');

    expect(state.targeting?.kind).toBe('options');
  });

  it('«Инвентаризация поверхностей» берёт две карты', () => {
    const state = evaState();
    player(state, '0').deck.cards.push({
      ...player(state, '0').deck.cards[0],
      instanceId: 'extra_1',
    });

    play(state, 'eva_12', 'effect');

    expect(hand(player(state, '0'))).toHaveLength(5);
  });

  it('«Инвентаризация поверхностей»: платно сброс у владельца выбранного бойца', () => {
    const state = evaState({ spent: 1 });
    player(state, '1').hand.cards = [
      {
        id: 'beta_def',
        instanceId: 'beta_def_0',
        title: 'BDef',
        type: 'defense',
        value: 3,
        bonus: 1,
        fighter: 'beta',
      },
    ];

    // «можете» — необязательное окно по бойцам: закрыл кнопкой — не заплатил
    play(state, 'eva_12', 'effect');
    expect(state.targeting?.kind).toBe('fighters');
    expect(state.targeting.required).toBe(false);

    state.targeting.picked = 'beta';
    play(state, 'eva_12', 'picked');

    expect(spentLives(state)).toBe(2);
    expect(hand(player(state, '1'))).toHaveLength(0);
  });
});

describe('движение Евы', () => {
  it('«Внезапный огурец» переносит в её область', () => {
    const state = evaState({ evaCell: 9, betaCell: 10 });
    play(state, 'eva_10', 'afterCombat');

    // свободная клетка пустыни одна — соседняя 8
    expect(state.targeting?.candidates.map(entry => entry.cellId)).toEqual(['8']);

    state.targeting.picked = '8';
    play(state, 'eva_10', 'picked');

    expect(String(evaFighter(state).currentPosition)).toBe('8');
  });

  it('«Бригадир песчаного карьера» меняет Еву и бойца противника местами', () => {
    const state = evaState({ evaCell: 9, betaCell: 8 });
    play(state, 'eva_14', 'afterCombat');

    expect(state.targeting?.kind).toBe('fighters');
    state.targeting.picked = 'beta';
    play(state, 'eva_14', 'picked');

    expect(String(evaFighter(state).currentPosition)).toBe('8');
    expect(String(beta(state).currentPosition)).toBe('9');
  });

  it('«Тыгыдык в три ночи» слепит всех, через кого прошла', () => {
    const state = evaState({ evaCell: 8, betaCell: 9 });
    play(state, 'eva_11', 'effect');

    expect(state.movement?.statusOnPass).toEqual({
      status: 'blinded',
      until: 'ownerTurnEnd',
    });

    SET_MOVEMENT(state, { op: 'step', playerId: '0', fighterId: 'eva', cellId: 9 });

    expect(beta(state).statuses.blinded.until).toBe('ownerTurnEnd');
  });
});
