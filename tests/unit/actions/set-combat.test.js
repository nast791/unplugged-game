import { describe, expect, it } from 'vitest';
import { SET_COMBAT } from '#shared/actions/combat.js';
import { SET_REVEAL } from '#shared/actions/reveal.js';
import { createState, discard, fighter, hand, player } from '../../fixtures/state.js';

/**
 * SET_COMBAT — бой от объявления карты до закрытия окна: атакующий, цель, защита, расчёт, итог.
 * Шаги строго по порядку (`attacker → target → defense → reveal → resolve → close`), а `lastCombat`
 * пишет то, что уже нельзя достать из состояния: типы участников, дальность, карты вскрытия.
 */
describe('SET_COMBAT', () => {
  /** alpha (attackRange 2) достаёт beta через помощника на 9. */
  const attackState = () => {
    const state = createState();
    player(state, '0').fighters[0].attackRange = 2;
    return state;
  };

  const addSwing = state => {
    player(state, '0').hand.cards.push({
      id: 'swing',
      instanceId: 'swing_0',
      type: 'attack',
      value: 3,
      bonus: 0,
    });
    return state;
  };

  /** Второй враг в радиусе: карта 11 рядом с 10, alpha с attackRange 3 достаёт обоих. */
  const addSecondTarget = state => {
    state.map.nodes.push({ id: 11, neighbors: [10], x: 3, y: 0 });
    state.map.nodes.find(node => node.id === 10).neighbors.push(11);
    player(state, '0').fighters[0].attackRange = 3;
    player(state, '1').fighters.push(fighter({ id: 'gamma', currentPosition: 11 }));
    return state;
  };

  it('open с привязанной картой сам выбирает атакующего и единственную цель', () => {
    const state = SET_COMBAT(attackState(), {
      op: 'open',
      playerId: '0',
      cardId: 'atk_0',
    });

    // цель одна — выбора нет, бой сразу ждёт защиту
    expect(state.combat.stage).toBe('defense');
    expect(state.combat.targetFighterId).toBe('beta');
    expect(state.combat.defenderPlayerId).toBe('1');
    expect(state.combat.attackerPlayerId).toBe('0');
    expect(state.combat.attackerFighterId).toBe('alpha');
    expect(state.combat.attackValue).toBe(4);
    expect(hand(player(state, '0')).map(card => card.instanceId)).toEqual(['def_0', 'fx_0']);
    expect(discard(player(state, '0'))).toHaveLength(0);
  });

  it('open при нескольких кандидатах ждёт выбора атакующего', () => {
    const state = SET_COMBAT(addSwing(attackState()), {
      op: 'open',
      playerId: '0',
      cardId: 'swing_0',
    });
    expect(state.combat.stage).toBe('attacker');
    expect(state.combat.attackerFighterId).toBeNull();

    SET_COMBAT(state, { op: 'attacker', fighterId: 'pawn' });
    expect(state.combat.attackerFighterId).toBe('pawn');
    // враг один: цель выбирается автоматически, выбора нет
    expect(state.combat.stage).toBe('defense');
    expect(state.combat.targetFighterId).toBe('beta');
  });

  it('attacker отклоняет бойца, который не может атаковать этой картой', () => {
    const state = SET_COMBAT(addSwing(attackState()), {
      op: 'open',
      playerId: '0',
      cardId: 'swing_0',
    });

    expect(() => SET_COMBAT(state, { op: 'attacker', fighterId: 'beta' })).toThrow(
      /не может атаковать/,
    );

    SET_COMBAT(state, { op: 'attacker', fighterId: 'alpha' });
    expect(() => SET_COMBAT(state, { op: 'attacker', fighterId: 'pawn' })).toThrow(/уже определён/);
  });

  it('несколько целей: выбор кликом, своего бойца взять нельзя', () => {
    const state = addSecondTarget(addSwing(attackState()));
    SET_COMBAT(state, { op: 'open', playerId: '0', cardId: 'swing_0' });
    expect(hand(player(state, '0')).map(card => card.instanceId)).toContain('swing_0');
    SET_COMBAT(state, { op: 'attacker', fighterId: 'alpha' });

    expect(state.combat.stage).toBe('target');
    expect(state.combat.targetFighterId).toBeNull();
    expect(hand(player(state, '0')).map(card => card.instanceId)).toContain('swing_0');
    expect(() => SET_COMBAT(state, { op: 'target', fighterId: 'pawn' })).toThrow(/недоступна/);

    SET_COMBAT(state, { op: 'target', fighterId: 'gamma' });

    expect(state.combat.targetFighterId).toBe('gamma');
    expect(state.combat.defenderPlayerId).toBe('1');
    expect(state.combat.stage).toBe('defense');
    expect(hand(player(state, '0')).map(card => card.instanceId)).not.toContain('swing_0');
  });

  it('open отклоняет не-атакующую карту, отсутствие кандидатов и повторный бой', () => {
    const state = attackState();
    expect(() => SET_COMBAT(state, { op: 'open', playerId: '0', cardId: 'fx_0' })).toThrow(
      /не атакует/,
    );
    expect(() => SET_COMBAT(state, { op: 'open', playerId: '0', cardId: 'nope_0' })).toThrow(
      /нет в руке/,
    );

    expect(() => SET_COMBAT(createState(), { op: 'open', playerId: '0', cardId: 'atk_0' })).toThrow(
      /не достаёт/,
    );

    const started = SET_COMBAT(state, {
      op: 'open',
      playerId: '0',
      cardId: 'atk_0',
    });
    expect(() => SET_COMBAT(started, { op: 'open', playerId: '0', cardId: 'def_0' })).toThrow(
      /уже идёт/,
    );
  });

  it('отклоняет выборы без боя и неизвестный op', () => {
    const state = createState();
    expect(() => SET_COMBAT(state, { op: 'attacker', fighterId: 'alpha' })).toThrow(/бой не идёт/);
    expect(() => SET_COMBAT(state, { op: 'target', fighterId: 'beta' })).toThrow(/бой не идёт/);
    expect(() => SET_COMBAT(state, { op: 'fly' })).toThrow(/op/);
  });

  it('замена защиты снимает снимок вскрытия, открытый заменённой картой', () => {
    const state = createState();
    player(state, '0').fighters[0].attackRange = 2;
    SET_COMBAT(state, { op: 'open', playerId: '0', cardId: 'atk_0' });
    SET_COMBAT(state, { op: 'defense', playerId: '1', cardId: 'bdef_0' });

    // карта защиты раскрыла колоду противника — снимок принадлежит именно ей
    SET_REVEAL(state, { op: 'open', of: '0', source: 'bdef_0' });
    expect(state.reveal).toHaveLength(1);

    SET_COMBAT(state, { op: 'replaceDefense', playerId: '0' });

    // заменённая карта ушла в сброс — её снимок уходит вместе с ней
    expect(state.reveal).toBeNull();
    // и карта с тем же свойством может раскрыть колоду заново (иначе «колода уже раскрыта»)
    expect(() => SET_REVEAL(state, { op: 'open', of: '0', source: 'bdef2_0' })).not.toThrow();
  });
});

describe('SET_COMBAT: защита и расчёт', () => {
  const battle = (patch = {}) => {
    const state = createState();
    player(state, '0').fighters[0].attackRange = 2;
    if (patch.defenderHp != null) {
      player(state, '1').fighters[0].currentHp = patch.defenderHp;
    }
    if (patch.defenderCard) {
      player(state, '1').hand.cards.push(patch.defenderCard);
    }

    SET_COMBAT(state, { op: 'open', playerId: '0', cardId: 'atk_0' });
    return state;
  };

  const finish = state => {
    SET_COMBAT(state, { op: 'reveal' });
    SET_COMBAT(state, { op: 'resolve' });
    return SET_COMBAT(state, { op: 'close' });
  };

  it('карта защиты уменьшает урон, lastCombat заполнен, карты уходят в сброс', () => {
    const state = battle();
    SET_COMBAT(state, { op: 'defense', playerId: '1', cardId: 'bdef_0' });

    expect(state.combat.defenseValue).toBe(3);
    expect(state.combat.defendedWithCard).toBe(true);
    expect(state.combat.stage).toBe('reveal');
    expect(hand(player(state, '1'))).toHaveLength(0);

    finish(state);

    expect(state.lastCombat).toEqual({
      attackerPlayerId: '0',
      defenderPlayerId: '1',
      attackerFighterId: 'alpha',
      targetFighterId: 'beta',
      // типы участников пишутся в итог: погибшего бойца из состояния уже не достать
      attackerType: 'hero',
      targetType: 'hero',
      // дальность атакующего — в итоге боя: свойство «после битвы» спросит её, когда боец уже мог погибнуть
      attackerRange: 2,
      attackValue: 4,
      defenseValue: 3,
      // бонус следующей атаки из хода: к этой битве он не применялся
      turnAttackBonus: 0,
      combatDamage: 1,
      winner: 'attacker',
      winnerPlayerId: '0',
      defendedWithCard: true,
      attackCardId: 'atk_0',
      defenseCardId: 'bdef_0',
      // вскрытие — публичный факт: запись боя несёт сами карты, а не только их ключи
      attackCard: discard(player(state, '0'))[0],
      defenseCard: discard(player(state, '1'))[0],
      // отчёт боя хранит разрешённую очередь свойств (у этих карт её нет)
      effects: [],
      // снимок здоровья на закрытии боя: по нему подсказки и журнал пишут остаток
      health: {
        alpha: { hp: 15 },
        pawn: { hp: 4 },
        beta: { hp: 12 },
      },
    });
    expect(player(state, '1').fighters[0].currentHp).toBe(12);
    expect(discard(player(state, '0')).map(card => card.instanceId)).toEqual(['atk_0']);
    expect(discard(player(state, '1')).map(card => card.instanceId)).toEqual(['bdef_0']);
    expect(state.combat).toBeNull();
  });

  it('пишет макс. урон атаки, блок и типы разыгранных карт', () => {
    const state = battle();
    SET_COMBAT(state, { op: 'defense', playerId: '1', cardId: 'bdef_0' });
    finish(state);

    expect(player(state, '0').stats.maxAttackDamage).toBe(1);
    expect(player(state, '0').stats.cardsPlayedAttack).toBe(1);
    expect(player(state, '0').stats.cardsPlayed).toBe(1);
    expect(player(state, '0').cardStats.atk).toMatchObject({
      title: 'Atk',
      type: 'attack',
      damage: 1,
    });

    expect(player(state, '1').stats.maxBlocked).toBe(3);
    expect(player(state, '1').stats.maxDamageTakenBattle).toBe(1);
    expect(player(state, '1').stats.cardsPlayedDefense).toBe(1);
    expect(player(state, '1').stats.cardsPlayed).toBe(1);
    expect(player(state, '1').cardStats?.bdef?.save ?? 0).toBe(0);
  });

  it('защита, спасшая от смертельного удара, отмечается в карте', () => {
    const state = battle({ defenderHp: 2 });
    SET_COMBAT(state, { op: 'defense', playerId: '1', cardId: 'bdef_0' });
    finish(state);

    expect(player(state, '1').fighters[0].currentHp).toBe(1);
    expect(player(state, '1').stats.maxBlocked).toBe(3);
    expect(player(state, '1').cardStats.bdef.save).toBe(3);
    expect(player(state, '0').stats.maxAttackDamage).toBe(1);
  });

  it('гибридная карта в бою считается универсальной', () => {
    const state = createState();
    player(state, '0').fighters[0].attackRange = 2;
    player(state, '0').hand.cards.push({
      id: 'hyb',
      title: 'Hyb',
      type: 'hybrid',
      value: 4,
      bonus: 1,
      fighter: 'alpha',
      instanceId: 'hyb_0',
    });

    SET_COMBAT(state, { op: 'open', playerId: '0', cardId: 'hyb_0' });
    SET_COMBAT(state, { op: 'defense', playerId: '1' });
    SET_COMBAT(state, { op: 'reveal' });
    SET_COMBAT(state, { op: 'resolve' });
    SET_COMBAT(state, { op: 'close' });

    expect(player(state, '0').stats.cardsPlayedHybrid).toBe(1);
    expect(player(state, '0').stats.cardsPlayedAttack).toBe(0);
    expect(player(state, '0').stats.cardsPlayed).toBe(1);
  });

  it('победа защитой считается отдельно от общей победы в бою', () => {
    const state = battle({
      defenderCard: {
        id: 'bdef_strong',
        title: 'Strong defense',
        type: 'defense',
        value: 5,
        bonus: 1,
        fighter: 'beta',
        instanceId: 'bdef_strong_0',
      },
    });
    SET_COMBAT(state, { op: 'defense', playerId: '1', cardId: 'bdef_strong_0' });
    SET_COMBAT(state, { op: 'reveal' });
    SET_COMBAT(state, { op: 'resolve' });

    expect(player(state, '1').stats.combatsWon).toBe(1);
    expect(player(state, '1').stats.defensesWon).toBe(1);
    expect(player(state, '1').stats.maxDefenseStreak).toBe(1);
    expect(player(state, '0').stats.combatsLost).toBe(1);
    expect(player(state, '0').stats.defensesWon).toBe(0);
    expect(player(state, '0').stats.combatsAsAttacker).toBe(1);
    expect(player(state, '0').stats.combatsLostAsAttacker).toBe(1);
  });

  it('swapValues меняет местами значения выложенных карт боя', () => {
    const state = battle();
    SET_COMBAT(state, { op: 'defense', playerId: '1', cardId: 'bdef_0' });

    SET_COMBAT(state, { op: 'swapValues', playerId: '0' });

    expect(state.combat.attackValue).toBe(3);
    expect(state.combat.defenseValue).toBe(4);
  });

  it('swapValues без второй карты боя — ошибка', () => {
    const state = battle();
    SET_COMBAT(state, { op: 'defense', playerId: '1' });

    expect(() => SET_COMBAT(state, { op: 'swapValues', playerId: '0' })).toThrow(/обе карты/);
  });

  it('пас: защита 0 и весь урон по цели', () => {
    const state = battle();
    SET_COMBAT(state, { op: 'defense', playerId: '1' });

    expect(state.combat.defenseValue).toBe(0);
    expect(state.combat.defendedWithCard).toBe(false);

    finish(state);

    expect(state.lastCombat.combatDamage).toBe(4);
    expect(state.lastCombat.winner).toBe('attacker');
    expect(state.lastCombat.defendedWithCard).toBe(false);
    expect(player(state, '1').fighters[0].currentHp).toBe(9);
    expect(player(state, '1').stats.maxDamageTakenBattle).toBe(4);
    expect(player(state, '0').stats.rangedDamageDealt).toBe(4);
    expect(player(state, '0').stats.combatsAsAttacker).toBe(1);
    expect(player(state, '0').stats.combatsLostAsAttacker).toBe(0);
    expect(discard(player(state, '1'))).toHaveLength(0);
  });

  it('защита не своей роли, чужой картой и не тем типом — ошибка', () => {
    const state = battle();
    expect(() => SET_COMBAT(state, { op: 'defense', playerId: '0' })).toThrow(/защищается игрок/);
    expect(() => SET_COMBAT(state, { op: 'defense', playerId: '1', cardId: 'nope_0' })).toThrow(
      /нет в руке защитника/,
    );

    const withAttackCard = battle({
      defenderCard: {
        id: 'bswing',
        instanceId: 'bswing_0',
        type: 'attack',
        value: 2,
      },
    });
    expect(() =>
      SET_COMBAT(withAttackCard, {
        op: 'defense',
        playerId: '1',
        cardId: 'bswing_0',
      }),
    ).toThrow(/не защищает/);
  });

  it('шаги боя идут строго по порядку', () => {
    const state = battle();
    expect(() => SET_COMBAT(state, { op: 'reveal' })).toThrow(/недоступен/);
    expect(() => SET_COMBAT(state, { op: 'resolve' })).toThrow(/недоступен/);
    expect(() => SET_COMBAT(state, { op: 'close' })).toThrow(/недоступен/);

    SET_COMBAT(state, { op: 'defense', playerId: '1' });
    expect(() => SET_COMBAT(state, { op: 'defense', playerId: '1' })).toThrow(/недоступен/);

    SET_COMBAT(state, { op: 'reveal' });
    expect(() => SET_COMBAT(state, { op: 'reveal' })).toThrow(/недоступен/);

    SET_COMBAT(state, { op: 'resolve' });
    expect(() => SET_COMBAT(state, { op: 'resolve' })).toThrow(/недоступен/);

    SET_COMBAT(state, { op: 'close' });
    expect(state.combat).toBeNull();
  });

  it('смертельный урон убирает бойца с поля', () => {
    const state = battle({ defenderHp: 1 });
    SET_COMBAT(state, { op: 'defense', playerId: '1' });
    finish(state);

    expect(player(state, '1').fighters).toHaveLength(0);
    expect(state.lastCombat.combatDamage).toBe(4);
    expect(discard(player(state, '0')).map(card => card.instanceId)).toEqual(['atk_0']);
  });

  it('cancel снимает бой на любой стадии, карты — в сброс, урона нет', () => {
    const state = battle();
    SET_COMBAT(state, { op: 'cancel', playerId: '0' });

    expect(state.combat).toBeNull();
    expect(state.lastCombat).toBeNull();
    expect(player(state, '1').fighters[0].currentHp).toBe(13);
    expect(discard(player(state, '0')).map(card => card.instanceId)).toEqual(['atk_0']);

    const withDefense = battle();
    SET_COMBAT(withDefense, {
      op: 'defense',
      playerId: '1',
      cardId: 'bdef_0',
    });
    SET_COMBAT(withDefense, { op: 'cancel', playerId: '1' });

    expect(withDefense.combat).toBeNull();
    expect(discard(player(withDefense, '1')).map(card => card.instanceId)).toEqual(['bdef_0']);
    expect(player(withDefense, '1').fighters[0].currentHp).toBe(13);
  });

  it('cancel без боя ничего не делает, чужому игроку отказывает', () => {
    const empty = createState();
    expect(SET_COMBAT(empty, { op: 'cancel', playerId: '0' }).combat).toBeNull();

    const state = battle();
    expect(() => SET_COMBAT(state, { op: 'cancel', playerId: 'nope' })).toThrow(
      /только его участник/,
    );
  });
});
