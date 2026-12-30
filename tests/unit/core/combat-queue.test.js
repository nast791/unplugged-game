import { describe, expect, it } from 'vitest';
import { UI_BATTLE_REVEAL, UI_BATTLE_STEP } from '#shared/actions/moves.js';
import { runCombatPicked, waitingCombatCard } from '#shared/cards/run.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * Ответ в бою уходит **тому** шагу очереди, чьё окно открыто.
 *
 * Пауз в одном бою может быть несколько (своя карта и чужая). Пока движок брал «первый ждущий» шаг,
 * ответ доставался чужой карте: её правило в моменте `picked` меняло число боя уже после расчёта и
 * падало на `SET_COMBAT: шаг "reveal" недоступен на stage "close"` (находка прогона: Дороти против
 * Ифрита, сид 2). Окно хранит ключ открывшей его карты (`source`), у шага тот же ключ в `cardId`.
 */
const pickedCard = (id, delta) => ({
  id,
  instanceId: `${id}_1`,
  title: id,
  type: 'defense',
  value: 1,
  bonus: 1,
  rules: [{ moment: 'picked', then: [{ action: 'SET_HEALTH', fighterIds: ['beta'], delta }] }],
});

/** Бой с двумя ждущими шагами: первая пауза — карта атакующего, вторая — карта защитника. */
const twoPauses = () => {
  const state = createState();
  state.combat = {
    stage: 'close',
    attackCard: pickedCard('attack', -5),
    defenseCard: pickedCard('defense', -1),
    effects: [
      {
        cardId: 'attack_1',
        side: 'attacker',
        moment: 'afterCombat',
        status: 'waiting',
        playerId: '0',
      },
      {
        cardId: 'defense_1',
        side: 'defender',
        moment: 'afterCombat',
        status: 'waiting',
        playerId: '1',
      },
    ],
  };
  state.targeting = {
    playerId: '1',
    source: 'defense_1',
    kind: 'options',
    candidates: [{ optionId: 'heal' }],
    required: false,
    picked: null,
  };
  return state;
};

const betaHp = state =>
  player(state, '1').fighters.find(fighter => fighter.id === 'beta').currentHp;

describe('очередь боя: ответ адресуется окну, а не первому ждущему шагу', () => {
  it('карта окна — та, что открыла окно', () => {
    expect(waitingCombatCard(twoPauses())?.id).toBe('defense');
  });

  it('правило запускает карта окна, а не первая пауза в очереди', () => {
    const state = twoPauses();
    const before = betaHp(state);

    runCombatPicked(state);

    // сработало правило карты защитника (−1), а не карты атакующего (−5)
    expect(betaHp(state)).toBe(before - 1);
  });

  it('без открытого окна берётся первый ждущий шаг', () => {
    const state = twoPauses();
    state.targeting = null;
    const before = betaHp(state);

    runCombatPicked(state);

    expect(betaHp(state)).toBe(before - 5);
  });
});

describe('показ битвы по шагам: свойство не срабатывает до своей строки', () => {
  const revealState = () => {
    const state = createState();
    state.combat = {
      stage: 'reveal',
      attackerPlayerId: '0',
      defenderPlayerId: '1',
      attackerFighterId: 'alpha',
      targetFighterId: 'beta',
      attackCard: {
        id: 'reveal',
        instanceId: 'reveal_1',
        title: 'Reveal',
        type: 'attack',
        value: 1,
        bonus: 0,
        rules: [
          {
            moment: 'duringCombat',
            text: 'Первый',
            then: [{ action: 'SET_HEALTH', fighterIds: ['beta'], delta: -1 }],
          },
          {
            moment: 'duringCombat',
            text: 'Второй',
            then: [{ action: 'SET_HEALTH', fighterIds: ['beta'], delta: -2 }],
          },
        ],
      },
      defenseCard: null,
      attackValue: 1,
      defenseValue: 0,
      revealMode: true,
      awaitingReveal: true,
      effects: [
        {
          order: 0,
          cardId: 'reveal_1',
          side: 'attacker',
          moment: 'duringCombat',
          status: 'pending',
          playerId: '0',
        },
        {
          order: 1,
          cardId: 'reveal_1',
          side: 'attacker',
          moment: 'duringCombat',
          status: 'pending',
          playerId: '0',
        },
      ],
    };
    return state;
  };

  const betaHp = state =>
    player(state, '1').fighters.find(fighter => fighter.id === 'beta').currentHp;

  it('переворот готовит строку, но не применяет свойство', () => {
    const state = revealState();
    const before = betaHp(state);

    UI_BATTLE_REVEAL(state);

    expect(state.combat.awaitingReveal).toBeUndefined();
    expect(state.combat.awaitingStep?.text).toBe('Первый');
    expect(betaHp(state)).toBe(before);
  });

  it('после строки шаг применяется и готовится следующий', () => {
    const state = revealState();
    const before = betaHp(state);
    UI_BATTLE_REVEAL(state);

    UI_BATTLE_STEP(state);

    expect(betaHp(state)).toBe(before - 1);
    expect(state.combat.awaitingStep?.text).toBe('Второй');
  });

  it('окно выбора цели не открывается до строки свойства и её шага', () => {
    const state = createState();
    state.combat = {
      stage: 'reveal',
      attackerPlayerId: '0',
      defenderPlayerId: '1',
      attackerFighterId: 'alpha',
      targetFighterId: 'beta',
      attackCard: {
        id: 'target',
        instanceId: 'target_1',
        title: 'Target',
        type: 'attack',
        value: 1,
        bonus: 0,
        rules: [
          {
            moment: 'afterCombat',
            text: 'Выберите одно свойство',
            then: [
              {
                action: 'SET_TARGETING',
                op: 'open',
                kind: 'options',
                count: 1,
                required: true,
                candidates: ['heal', 'draw'],
              },
            ],
          },
        ],
      },
      defenseCard: null,
      attackValue: 1,
      defenseValue: 0,
      revealMode: true,
      awaitingReveal: true,
      effects: [
        {
          order: 0,
          cardId: 'target_1',
          side: 'attacker',
          moment: 'afterCombat',
          status: 'pending',
          playerId: '0',
        },
      ],
    };

    UI_BATTLE_REVEAL(state);
    expect(state.targeting == null).toBe(true);
    expect(state.combat.awaitingStep?.text).toBe('Выберите одно свойство');

    UI_BATTLE_STEP(state);
    expect(state.targeting?.kind).toBe('options');
  });
});

describe('выбор карт в логе боя: из колоды в руку скрыт, сброс открыт', () => {
  const cardWithPick = (id, then) => ({
    id,
    instanceId: `${id}_1`,
    title: id,
    type: 'attack',
    value: 1,
    bonus: 1,
    rules: [{ moment: 'picked', when: [{ fact: 'PICKED', var: 'picked' }], then }],
  });

  const pickState = ({ card, candidates, picked, count }) => {
    const state = createState();
    state.combat = {
      stage: 'close',
      attackCard: card,
      defenseCard: null,
      effects: [
        {
          cardId: `${card.id}_1`,
          side: 'attacker',
          moment: 'afterCombat',
          status: 'waiting',
          playerId: '0',
        },
      ],
    };
    state.targeting = {
      playerId: '0',
      source: `${card.id}_1`,
      kind: 'options',
      count,
      required: true,
      candidates,
      picked,
    };
    return state;
  };

  it('колода в руку: в шаг пишется только количество, без названий и снимков', () => {
    const state = pickState({
      card: cardWithPick('drawer', [
        { action: 'SET_CARDS', op: 'move', from: 'deck', to: 'hand', cardIds: '$picked' },
      ]),
      candidates: [
        { optionId: 'deck_a_0', zone: 'deck', ownerId: '0', title: 'DeckA' },
        { optionId: 'deck_b_0', zone: 'deck', ownerId: '0', title: 'DeckB' },
      ],
      picked: ['deck_a_0', 'deck_b_0'],
      count: 2,
    });

    runCombatPicked(state);

    const step = state.combat.effects[0];
    expect(step.pickedHiddenCount).toBe(2);
    expect(step.picked).toBeUndefined();
    expect(step.pickedCards).toBeUndefined();
    expect(player(state, '0').hand.cards.map(card => card.instanceId)).toEqual(
      expect.arrayContaining(['deck_a_0', 'deck_b_0']),
    );
  });

  it('выбор из руки в сброс по-прежнему показывает карту', () => {
    const state = pickState({
      card: cardWithPick('discarder', [
        { action: 'SET_CARDS', op: 'move', from: 'hand', to: 'discard', cardIds: '$picked' },
      ]),
      candidates: [{ optionId: 'atk_0', zone: 'hand', ownerId: '0', title: 'Atk' }],
      picked: ['atk_0'],
      count: 1,
    });

    runCombatPicked(state);

    const step = state.combat.effects[0];
    expect(step.pickedHiddenCount).toBeUndefined();
    expect(step.picked).toEqual(['Atk']);
    expect(step.pickedCards?.[0]?.optionId).toBe('atk_0');
  });
});
