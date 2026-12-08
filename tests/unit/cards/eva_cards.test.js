import { describe, expect, it } from 'vitest';
import { SET_COMBAT } from '#shared/actions/combat.js';
import { SET_MOVEMENT } from '#shared/actions/movement.js';
import { advanceCombat } from '#shared/cards/run.js';
import { STATUSES } from '#shared/constants/statuses.js';
import { runAction, runUi } from '#shared/core.js';
import { runRules } from '#shared/rules/run.js';
import { runSkillMoment } from '#shared/skills/run.js';
import evaCards from '../../../server/content/heroes/eva/cards.js';
import eva from '../../../server/content/heroes/eva/index.js';
import { createState, declareAction, fighter, hand, player } from '../../fixtures/state.js';

/**
 * Колода Евы: один жетон жизни, Ослепление на целый раунд, перенос чужого бойца и возврат по области.
 * Проверяем правила карт на собранном бое и на живом состоянии, а не «поле существует»:
 * каждая карта либо меняет числа боя, либо ставит статус, либо двигает карты и бойцов.
 */

const cardOf = id => evaCards.find(entry => entry.id === id);

/**
 * Линия из пяти клеток: 8 и 9 — пустыня (её область), 10 — вода, 11 и 12 — лес.
 * Так проверяются и «в её области» (`eva_04`, `eva_13`), и «вне её области».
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
 * `tokenSpent` — жетон жизни уже потрачен (тогда `life` в состоянии `inactive`).
 */
const evaState = ({
  evaCell = 9,
  betaCell = 8,
  tokenSpent = false,
  evaHp = 9,
  attackValue = 3,
  winner = 'attacker',
  actionsLeft = 2,
} = {}) => {
  const state = createState({ map: lineMap, turn: { playerId: '0', actionsLeft } });
  // ход уже открыт: иначе `runAction` заново входит в хук `turn` и снимает моменты (окно, бой)
  state._enteredHooks = { gameStart: true, turn: true };
  const me = player(state, '0');
  me.skill = structuredClone(eva.skill);
  me.fighters = [
    fighter({
      id: 'eva',
      name: 'Ева (Евлентий)',
      type: 'hero',
      currentPosition: evaCell,
      currentHp: evaHp,
      startHp: 9,
      move: 3,
      attackRange: 1,
    }),
  ];
  // один жетон жизни, как в паке: активен — возврат доступен, потрачен — погас
  me.items = [
    {
      ...structuredClone(eva.items[0]),
      id: 'life_1',
      group: 'life',
      copies: 1,
      state: tokenSpent ? 'inactive' : 'active',
    },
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

/** Жетон жизни: `active` — возврат ещё доступен, `inactive` — потрачен. */
const tokenState = state => player(state, '0').items.find(item => item.group === 'life')?.state;

const attackDefends = (state, values = {}) =>
  Object.assign(state.combat, {
    attackerPlayerId: '1',
    defenderPlayerId: '0',
    attackerFighterId: 'beta',
    targetFighterId: 'eva',
    attackValue: values.attack ?? 6,
    defenseValue: values.defense ?? 3,
  });

describe('колода Евы: состав', () => {
  it('один жетон жизни, активен с начала партии', () => {
    expect(eva.items).toHaveLength(1);
    expect(eva.items[0]).toMatchObject({ id: 'life', count: 1, state: 'active' });
    expect(eva.items[0].display).toBeUndefined();
    expect(eva.items[0].states.some(state => state.visibility === 'hidden')).toBe(false);

    const state = evaState();
    expect(tokenState(state)).toBe('active');
  });

  it('умение не тратит жетон в начале партии: правила на gameStart нет', () => {
    expect(eva.skill.rules.some(rule => rule.moment === 'gameStart')).toBe(false);

    const state = evaState();
    runSkillMoment(state, '0', 'gameStart');

    expect(tokenState(state)).toBe('active');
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

describe('пороги считают здоровье и жетон, а не число потраченных жизней', () => {
  it('«Я вижу дно!» — 7 при 6 и меньше здоровья, печатная четвёрка выше', () => {
    const healthy = evaState({ attackValue: 4, evaHp: 9 });
    play(healthy, 'eva_01', 'duringCombat');
    expect(combatValue(healthy)).toBe(4);

    const wounded = evaState({ attackValue: 4, evaHp: 7 });
    play(wounded, 'eva_01', 'duringCombat');
    expect(combatValue(wounded)).toBe(4);

    const cornered = evaState({ attackValue: 4, evaHp: 6 });
    play(cornered, 'eva_01', 'duringCombat');
    expect(combatValue(cornered)).toBe(7);
  });

  it('«Генеральный директор» даёт +2, только если Ева не шагала', () => {
    const stayed = evaState();
    play(stayed, 'eva_07', 'duringCombat');
    expect(combatValue(stayed)).toBe(5);

    const walked = evaState();
    evaFighter(walked).movedThisTurn = true;
    play(walked, 'eva_07', 'duringCombat');
    expect(combatValue(walked)).toBe(3);
  });

  it('«Мастер акупунктуры»: 1 урон в области Евы, 2 — если жетон уже потрачен', () => {
    const fresh = evaState();
    play(fresh, 'eva_04', 'afterCombat');
    expect(beta(fresh).currentHp).toBe(12);

    const spent = evaState({ tokenSpent: true });
    play(spent, 'eva_04', 'afterCombat');
    expect(beta(spent).currentHp).toBe(11);
  });

  it('«Мастер акупунктуры» бьёт любого противника в её области, но не вне её', () => {
    // бета в той же пустыне — задет; второй враг в лесу — нет
    const state = evaState({ tokenSpent: true });
    player(state, '1').fighters.push(
      fighter({ id: 'gamma', name: 'Gamma', type: 'assistant', currentPosition: 11, currentHp: 4 }),
    );

    play(state, 'eva_04', 'afterCombat');

    expect(beta(state).currentHp).toBe(11);
    expect(player(state, '1').fighters.find(entry => entry.id === 'gamma').currentHp).toBe(4);
  });
});

describe('Ослепление на целый раунд', () => {
  it('«Шерсть в твоём стакане» вешает статус до конца следующего хода Евы', () => {
    const state = evaState();
    play(state, 'eva_03', 'afterCombat');

    expect(beta(state).statuses.blinded.until).toBe('sourceTurnEnd');
    expect(beta(state).statuses.blinded.by).toBe('0');
  });

  it('«Шерсть в твоём стакане» сбрасывает карту только в первое действие хода', () => {
    // первое действие: движок держит маркер действия, а остаток списывает его конец
    const first = declareAction(evaState({ actionsLeft: 2 }));
    player(first, '1').hand.cards.push({
      ...player(first, '1').hand.cards[0],
      instanceId: 'bdef_2',
    });
    play(first, 'eva_03', 'afterCombat');
    expect(hand(player(first, '1'))).toHaveLength(1);

    // второе действие хода: карту уже объявляли раньше, свойства со сбросом нет
    const second = declareAction(evaState({ actionsLeft: 2 }), 2);
    player(second, '1').hand.cards.push({
      ...player(second, '1').hand.cards[0],
      instanceId: 'bdef_2',
    });
    play(second, 'eva_03', 'afterCombat');
    expect(hand(player(second, '1'))).toHaveLength(2);
    // Ослепление при этом всё равно ложится: оно безусловное
    expect(beta(second).statuses.blinded.until).toBe('sourceTurnEnd');
  });

  it('«Смертельный кусь» бьёт на 5, если цель ослеплена', () => {
    const plain = evaState();
    play(plain, 'eva_02', 'duringCombat');
    expect(combatValue(plain)).toBe(3);

    const blinded = evaState();
    beta(blinded).statuses = { blinded: { until: 'sourceTurnEnd', by: '0', atTurn: 1 } };
    play(blinded, 'eva_02', 'duringCombat');
    expect(combatValue(blinded)).toBe(5);
  });

  it('ослепление режет чужую дальность через реестр статусов', () => {
    const state = evaState();
    Object.assign(beta(state), { attackRange: 3 });

    play(state, 'eva_03', 'afterCombat');

    expect(beta(state).attackRange).toBe(3);
    expect(beta(state).statuses.blinded.until).toBe('sourceTurnEnd');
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

    expect(beta(state).statuses.blinded.until).toBe('sourceTurnEnd');
    expect(hand(player(state, '1'))).toHaveLength(1);
  });

  it('«Тыгыдык в три ночи» слепит всех, через кого прошла', () => {
    const state = evaState({ evaCell: 8, betaCell: 9 });
    play(state, 'eva_11', 'effect');

    expect(state.movement?.statusOnPass).toEqual({
      status: 'blinded',
      until: 'sourceTurnEnd',
    });
    // проход сквозь врагов — пошаговый: шаг на соседнюю клетку, а не перенос в радиус (m02680)
    expect(state.movement?.throughEnemies).toBe(true);
    expect(state.movement?.stepwise).toBe(true);

    SET_MOVEMENT(state, { op: 'step', playerId: '0', fighterId: 'eva', cellId: 9 });

    expect(beta(state).statuses.blinded.until).toBe('sourceTurnEnd');
  });

  /**
   * Замечание владельца: «нет подсветки клеток с врагами, не могу пройти через них». Подсветку строит
   * движок: боец выбран — клетка чужого бойца обязана быть среди целей шага, иначе проход сквозь него
   * кликнуть нечем.
   */
  it('«Тыгыдык»: после выбора Евы клетка врага подсвечена как цель шага', () => {
    const state = evaState({ evaCell: 8, betaCell: 9 });
    play(state, 'eva_11', 'effect');

    const ui = runUi(state, '0', { selectedFighterId: 'eva' });

    expect(ui.phase).toBe('movement');
    expect(ui.selectFighters).toBe(true);
    expect(ui.highlightedCellIds).toContain('9');
    expect(ui.hint).toContain('сквозь бойцов противника');
  });

  /**
   * Замечание владельца: «использовала все доступные шаги, а действие не закончилось — должно
   * заканчиваться, если пойти уже некуда». Подсвеченных клеток нет — эффект закрывается сам.
   */
  it('«Тыгыдык»: шаги кончились — эффект закрывается сам', () => {
    const done = evaState({ evaCell: 9, betaCell: 12 });
    play(done, 'eva_11', 'effect');
    done.movement.budget = 1;

    SET_MOVEMENT(done, { op: 'step', playerId: '0', fighterId: 'eva', cellId: 10 });

    expect(done.movement).toBe(null);

    // пока шаги остались, эффект ждёт игрока: закрывать его раньше времени нельзя
    const busy = evaState({ evaCell: 9, betaCell: 12 });
    play(busy, 'eva_11', 'effect');

    SET_MOVEMENT(busy, { op: 'step', playerId: '0', fighterId: 'eva', cellId: 10 });

    expect(busy.movement).not.toBe(null);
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

  it('«Жидкий кот» отменяет свойства карты оппонента без условий', () => {
    const one = evaState();
    attackDefends(one);
    play(one, 'eva_08', 'immediately');
    expect(one.combat.cancelled.attacker).toBe(true);

    // и при двух чужих бойцах в области — тоже: условие снято, отмена безусловная
    const two = evaState();
    attackDefends(two);
    player(two, '1').fighters.push(
      fighter({ id: 'gamma', name: 'Gamma', type: 'assistant', currentPosition: 9, currentHp: 4 }),
    );
    play(two, 'eva_08', 'immediately');
    expect(two.combat.cancelled.attacker).toBe(true);
  });

  it('«Подушка безопасности» обнуляет карту оппонента, если он бьёт с дальней дистанции', () => {
    // Ева на 9, бета на 11 — дистанция 2, удар дальней
    const far = evaState({ betaCell: 11 });
    attackDefends(far);
    play(far, 'eva_05', 'immediately');
    expect(far.combat.attackValue).toBe(0);

    // сосед бьёт вплотную — свойства нет, число оппонента как было
    const close = evaState({ betaCell: 8 });
    attackDefends(close);
    play(close, 'eva_05', 'immediately');
    expect(close.combat.attackValue).toBe(6);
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
    beta(state).statuses = { blinded: { until: 'sourceTurnEnd', by: '0', atTurn: 1 } };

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

  /**
   * Двухшаговое свойство: сначала боец противника (подсвечен), потом клетка рядом с Евой. Оба клика
   * приходят **разными действиями**, поэтому проверяем живой путь: окно бойцов → окно клеток (замена
   * отвеченного окна) → перенос. Память шага (`SET_REMEMBER`) переживает переход между окнами.
   */
  it('«Инвентаризация поверхностей» переносит выбранного бойца на клетку рядом с Евой', () => {
    // два чужих бойца в радиусе — движок спрашивает, какого именно тянуть
    const state = evaState({ evaCell: 9, betaCell: 11 });
    state.combat = null;
    player(state, '1').fighters.push(
      fighter({ id: 'gamma', name: 'Gamma', type: 'assistant', currentPosition: 12, currentHp: 4 }),
    );
    player(state, '0').hand.cards.push({
      ...structuredClone(cardOf('eva_12')),
      instanceId: 'eva_12_1',
      type: 'effect',
    });

    const played = runAction(state, { type: 'PICK', kind: 'card', id: 'eva_12_1', playerId: '0' });
    expect(played.targeting).toMatchObject({ kind: 'fighters', required: true, playerId: '0' });
    expect(played.targeting.candidates.map(entry => entry.fighterId).sort()).toEqual([
      'beta',
      'gamma',
    ]);

    // первый шаг: выбран боец — окно меняется на клетки рядом с Евой (8 и 10 пусты)
    const pickedFighter = runAction(played, {
      type: 'PICK',
      kind: 'fighter',
      id: 'beta',
      playerId: '0',
    });
    expect(pickedFighter.targeting).toMatchObject({ kind: 'cells', required: true });
    expect(pickedFighter.targeting.candidates.map(entry => entry.cellId).sort()).toEqual([
      '10',
      '8',
    ]);

    // второй шаг: клетка рядом с Евой; боец встаёт туда
    const moved = runAction(pickedFighter, {
      type: 'PICK',
      kind: 'cell',
      id: '10',
      playerId: '0',
    });
    expect(String(beta(moved).currentPosition)).toBe('10');
    expect(moved.targeting).toBeFalsy();
  });

  it('«Инвентаризация поверхностей» ставит бойца только на свободную клетку рядом с Евой', () => {
    // 8 занята самим бетой, 10 свободна: выбирать можно только 10
    const state = evaState({ evaCell: 9, betaCell: 8 });
    state.combat = null;
    player(state, '0').hand.cards.push({
      ...structuredClone(cardOf('eva_12')),
      instanceId: 'eva_12_1',
      type: 'effect',
    });

    const played = runAction(state, { type: 'PICK', kind: 'card', id: 'eva_12_1', playerId: '0' });
    expect(played.targeting).toMatchObject({ kind: 'fighters' });

    const picked = runAction(played, { type: 'PICK', kind: 'fighter', id: 'beta', playerId: '0' });
    expect(picked.targeting.candidates.map(entry => entry.cellId)).toEqual(['10']);

    const moved = runAction(picked, { type: 'PICK', kind: 'cell', id: '10', playerId: '0' });
    expect(String(beta(moved).currentPosition)).toBe('10');
    // Ева остаётся на месте: переносили чужого бойца, не её
    expect(String(evaFighter(moved).currentPosition)).toBe('9');
  });

  it('«Инвентаризация поверхностей» не трогает замороженного бойца', () => {
    const state = evaState({ evaCell: 9, betaCell: 11 });
    state.combat = null;
    beta(state).statuses = { frozen: { until: 'turnEnd' } };
    player(state, '0').hand.cards.push({
      ...structuredClone(cardOf('eva_12')),
      instanceId: 'eva_12_1',
      type: 'effect',
    });

    const played = runAction(state, { type: 'PICK', kind: 'card', id: 'eva_12_1', playerId: '0' });

    // свойство не срабатывает: выбирать некого, окно не открывается
    expect(played.targeting).toBeFalsy();
  });

  it('«Инвентаризация поверхностей» не открывает окно, когда рядом с Евой нет места', () => {
    // вокруг 9 занято: 8 — бета, 10 — второй враг
    const state = evaState({ evaCell: 9, betaCell: 8 });
    state.combat = null;
    player(state, '1').fighters.push(
      fighter({ id: 'gamma', name: 'Gamma', type: 'assistant', currentPosition: 10, currentHp: 4 }),
    );
    player(state, '0').hand.cards.push({
      ...structuredClone(cardOf('eva_12')),
      instanceId: 'eva_12_1',
      type: 'effect',
    });

    const played = runAction(state, { type: 'PICK', kind: 'card', id: 'eva_12_1', playerId: '0' });

    expect(played.targeting).toBeFalsy();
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

  it('«Внезапный огурец» добавляет 2 урона ослеплённому бойцу из битвы', () => {
    const state = evaState({ evaCell: 9, betaCell: 10 });
    beta(state).statuses = { blinded: { until: 'sourceTurnEnd', by: 'eva', atTurn: 1 } };

    play(state, 'eva_10', 'afterCombat');

    // урон идёт своим правилом того же момента, перенос — окном клеток
    expect(beta(state).currentHp).toBe(11);
    expect(state.targeting?.kind).toBe('cells');
  });

  it('«Внезапный огурец» не бьёт, если боец из битвы не ослеплён', () => {
    const state = evaState({ evaCell: 9, betaCell: 10 });

    play(state, 'eva_10', 'afterCombat');

    expect(beta(state).currentHp).toBe(13);
  });

  it('«Бригадир песчаного карьера» снимает с Евы все отрицательные статусы, положительные не трогает', () => {
    const state = evaState();
    // `blessing` в реестре нет: неизвестный тон не отрицательный, значит снятие его не касается
    evaFighter(state).statuses = {
      frozen: { until: 'turnEnd' },
      blinded: { until: 'sourceTurnEnd', by: '1', atTurn: 3 },
      blessing: { until: 'turnEnd' },
    };
    // прямое поле старого вида живёт отдельно от `statuses` и тоже должно сниматься
    evaFighter(state).frozen = true;

    play(state, 'eva_14', 'immediately');

    expect(evaFighter(state).statuses).toEqual({ blessing: { until: 'turnEnd' } });
    expect(evaFighter(state).frozen).toBeUndefined();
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
});

describe('свойства окна', () => {
  it('первое окно «Инвентаризации» подсвечивает бойцов, второе — клетки', () => {
    // двое в радиусе: первое окно спрашивает бойца, второе — клетку рядом с Евой
    const state = evaState({ evaCell: 9, betaCell: 11 });
    state.combat = null;
    player(state, '1').fighters.push(
      fighter({ id: 'gamma', name: 'Gamma', type: 'assistant', currentPosition: 12, currentHp: 4 }),
    );
    player(state, '0').hand.cards.push({
      ...structuredClone(cardOf('eva_12')),
      instanceId: 'eva_12_1',
      type: 'effect',
    });

    const played = runAction(state, { type: 'PICK', kind: 'card', id: 'eva_12_1', playerId: '0' });
    const firstUi = runUi(played, '0');
    expect(firstUi.highlightedFighterIds.sort()).toEqual(['beta', 'gamma']);

    const picked = runAction(played, { type: 'PICK', kind: 'fighter', id: 'beta', playerId: '0' });
    const secondUi = runUi(picked, '0');
    expect(secondUi.highlightedCellIds.slice().sort()).toEqual(['10', '8']);
  });
});
