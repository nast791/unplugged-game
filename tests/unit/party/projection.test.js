import { describe, expect, it } from 'vitest';
import { view } from '../../../server/party.js';
import { createState, player } from '../../fixtures/state.js';

const fighterOf = (state, playerId, fighterId) =>
  player(state, playerId).fighters.find(fighter => fighter.id === fighterId);

describe('party.view: приватность хода', () => {
  it('карта атаки: видит атакующий, не видит защитник до вскрытия', () => {
    const state = createState();
    state.combat = {
      stage: 'defense',
      attackerPlayerId: '0',
      defenderPlayerId: '1',
      attackerFighterId: 'alpha',
      targetFighterId: 'beta',
      attackCard: { id: 'atk', instanceId: 'atk_0' },
      defenseCard: null,
      attackValue: 4,
    };

    const attackerView = view(state, '0');
    expect(attackerView.combat.attackCard.instanceId).toBe('atk_0');
    expect(attackerView.combat.attackValue).toBe(4);

    const defenderView = view(state, '1');
    expect(defenderView.combat.attackCard).toBeUndefined();
    expect(defenderView.combat.attackValue).toBeUndefined();
    expect(defenderView.combat.targetFighterId).toBe('beta');
    expect(defenderView.combat.stage).toBe('defense');
  });

  it('после вскрытия карты и числа видны обоим', () => {
    const state = createState();
    state.combat = {
      stage: 'reveal',
      attackerPlayerId: '0',
      defenderPlayerId: '1',
      attackCard: { id: 'atk', instanceId: 'atk_0' },
      defenseCard: { id: 'def', instanceId: 'def_0' },
      attackValue: 4,
      defenseValue: 2,
    };

    const defenderView = view(state, '1');
    expect(defenderView.combat.attackCard.instanceId).toBe('atk_0');
    expect(defenderView.combat.defenseCard.instanceId).toBe('def_0');
    expect(defenderView.combat.defenseValue).toBe(2);
  });

  it('перемещение: владелец видит черновик и позиции, чужой — нет', () => {
    const state = createState();
    fighterOf(state, '0', 'alpha').currentPosition = 9;
    state.movement = { playerId: '0', origins: { alpha: 8 }, bonus: 2 };

    const ownerView = view(state, '0');
    expect(ownerView.movement.bonus).toBe(2);
    expect(
      ownerView.players.find(p => p.id === '0').fighters.find(f => f.id === 'alpha')
        .currentPosition,
    ).toBe(9);

    const otherView = view(state, '1');
    expect(otherView.movement).toBeNull();
    expect(
      otherView.players.find(p => p.id === '0').fighters.find(f => f.id === 'alpha')
        .currentPosition,
    ).toBe(8);
  });

  it('перемещение: принудительно двинутый чужой боец у чужих тоже стоит на исходной клетке', () => {
    const state = createState();
    // «Ураган» и подобные эффекты двигают чужого бойца: носитель окна — владелец перемещения
    fighterOf(state, '1', 'beta').currentPosition = 8;
    state.movement = { playerId: '0', origins: { beta: 10 }, bonus: 0 };

    const ownerView = view(state, '0');
    expect(
      ownerView.players.find(p => p.id === '1').fighters.find(f => f.id === 'beta')
        .currentPosition,
    ).toBe(8);

    const otherView = view(state, '1');
    expect(
      otherView.players.find(p => p.id === '1').fighters.find(f => f.id === 'beta')
        .currentPosition,
    ).toBe(10);
  });

  it('перемещение: чужой не получает выбора бойца и его подсветки', () => {
    const state = createState();
    state.movement = { playerId: '0', origins: {}, bonus: 0, moves: [] };

    const ownerView = view(state, '0');
    expect(ownerView.ui.selectFighters).toBe(true);

    const otherView = view(state, '1');
    expect(otherView.movement).toBeNull();
    expect(otherView.ui.selectFighters).toBeUndefined();
    expect(otherView.ui.highlightedCellIds).toEqual([]);
    expect(otherView.ui.highlightedFighterIds).toEqual([]);
    expect(otherView.ui.moverFighterId).toBeUndefined();
  });

  it('цель: кандидатов видит только владелец выбора', () => {
    const state = createState();
    state.targeting = {
      playerId: '0',
      source: 'test_skill',
      required: false,
      candidates: [{ fighterId: 'beta', playerId: '1', position: 10 }],
    };

    expect(view(state, '0').targeting.candidates).toHaveLength(1);

    const otherView = view(state, '1');
    expect(otherView.targeting.playerId).toBe('0');
    expect(otherView.targeting.candidates).toBeUndefined();
  });

  it('окно на несколько целей: владелец видит набор и признак «собран», чужой — только что выбор идёт', () => {
    const state = createState();
    state.targeting = {
      playerId: '0',
      source: 'test_twin',
      required: true,
      kind: 'fighters',
      count: 2,
      complete: false,
      candidates: [{ fighterId: 'beta' }, { fighterId: 'gamma' }],
      picked: ['beta'],
    };

    expect(view(state, '0').targeting).toMatchObject({
      kind: 'fighters',
      count: 2,
      complete: false,
      picked: ['beta'],
    });

    // чужим видно только, что выбор идёт: ни кандидатов, ни отметок, ни признака набора
    const otherView = view(state, '1');
    expect(otherView.targeting).toMatchObject({ playerId: '0', required: true });
    expect(otherView.targeting.picked).toBeUndefined();
    expect(otherView.targeting.complete).toBeUndefined();

    // у окна на одну цель поля `complete` в проекции нет — это признак только окон на несколько целей
    state.targeting = {
      playerId: '0',
      source: 'test_skill',
      required: false,
      count: 1,
      candidates: [{ fighterId: 'beta' }],
      picked: 'beta',
    };
    expect(view(state, '0').targeting).toMatchObject({ count: 1, picked: 'beta' });
    expect('complete' in view(state, '0').targeting).toBe(false);
  });

  it('отложенное окно выбора: признак видит только тот, чьего ответа ждут, кандидатов нет', () => {
    const state = createState();
    state.pendingTargeting = [
      {
        playerId: '0',
        source: 'eva_skill',
        kind: 'cells',
        count: 1,
        required: true,
        candidates: [{ cellId: '9' }],
        picked: null,
        refresh: { fact: 'CELLS', params: { areaOfCell: '9' } },
      },
    ];

    // владельцу — только «партия ждёт моего выбора»: до открытия кандидатов ещё нет
    expect(view(state, '0').pendingTargeting).toEqual([
      { playerId: '0', source: 'eva_skill', required: true },
    ]);
    // чужое отложенное окно наружу не идёт: до открытия это ещё не случившееся событие
    expect(view(state, '1').pendingTargeting).toEqual([]);
  });

  it('окно эффекта боя: карты для усиления видит только владелец окна', () => {
    const state = createState();
    state.combat = {
      stage: 'reveal',
      attackerPlayerId: '0',
      defenderPlayerId: '1',
      attackCard: { id: 'atk', instanceId: 'atk_0' },
      defenseCard: { id: 'def', instanceId: 'def_0' },
      attackValue: 4,
      defenseValue: 2,
      effects: [
        {
          order: 1,
          moment: 'duringCombat',
          side: 'attacker',
          cardId: 'atk_0',
          playerId: '0',
          status: 'waiting',
        },
      ],
      choice: {
        playerId: '0',
        source: 'atk_0',
        side: 'attack',
        optional: true,
        candidates: [{ cardId: 'quiet_0', bonus: 2 }],
        picked: null,
      },
    };

    const ownerView = view(state, '0');
    expect(ownerView.combat.choice.candidates).toEqual([{ cardId: 'quiet_0', bonus: 2 }]);
    expect(ownerView.combat.effects[0].status).toBe('waiting');

    // противник видит, кто выбирает и что за эффект (по этому клиент передаёт ему управление),
    // но чужих карт для усиления и отметок не видит
    const otherView = view(state, '1');
    expect(otherView.combat.choice).toEqual({
      playerId: '0',
      effect: undefined,
      optional: true,
    });
    expect(otherView.combat.choice.candidates).toBeUndefined();
    expect(otherView.combat.choice.picked).toBeUndefined();
    expect(otherView.combat.effects[0].status).toBe('waiting');
  });

  it('раскрытые карты колоды видны всем: «Раскройте» значит «покажите всем»', () => {
    const state = createState();
    state.reveal = [
      {
        playerId: '1',
        source: 'alpha_09',
        cards: [{ cardId: 'beta_1', name: 'Точный выстрел', value: 4, bonus: 1 }],
      },
    ];

    for (const viewer of ['0', '1']) {
      const projected = view(state, viewer).reveal;
      expect(projected).toEqual([
        {
          playerId: '1',
          source: 'alpha_09',
          cards: [{ cardId: 'beta_1', name: 'Точный выстрел', value: 4, bonus: 1 }],
        },
      ]);
    }
  });

  it('сдавшийся игрок виден всем', () => {
    const state = createState();
    player(state, '1').resigned = true;

    const enemyView = view(state, '0');
    expect(enemyView.players.find(entry => entry.id === '1').resigned).toBe(true);
    expect(enemyView.players.find(entry => entry.id === '0').resigned).toBeFalsy();
  });

  it('павшие бойцы лежат в `lost` и видны противнику', () => {
    const state = createState();
    const owner = player(state, '0');
    const dead = fighterOf(state, '0', 'alpha');
    owner.fighters = owner.fighters.filter(fighter => fighter.id !== 'alpha');
    owner.lost = [{ ...dead, currentHp: 0, currentPosition: null }];

    const lost = view(state, '1').players.find(entry => entry.id === '0').lost;
    expect(lost.map(entry => entry.id)).toEqual(['alpha']);
    expect(lost[0].currentHp).toBe(0);
    // наружу уходят копии: правка вида не трогает состояние партии
    expect(lost[0]).not.toBe(owner.lost[0]);
  });
});
