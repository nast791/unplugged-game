import { describe, expect, it } from 'vitest';
import { actionsFor } from '../../../bot/play/decide.js';
import { pickedCandidateWorth } from '../../../bot/play/cards.js';
import ifrit from '../../../server/content/heroes/ifrit/index.js';
import { card, createState, fighter } from '../../fixtures/state.js';

/**
 * Окно способности оценивается по её же правилам `picked`: «Пламя преисподней» платит духом и даёт
 * дополнительное действие. Раньше окно стоило как один клик по бойцу (1), и при трёх духах бот жёг их
 * подбросом, а при одном — почти никогда (`.docs/tasks.md`, «значимость дополнительного действия»).
 */
const zone = cards => ({ visibility: [], cards: [...cards] });

const ash = (id, cell = null) => ({
  ...fighter({
    id,
    name: id,
    type: 'assistant',
    currentHp: 1,
    currentPosition: cell,
    group: 'ash',
  }),
  startHp: 1,
});

const ifritState = (spirits = ['ash_1', 'ash_2', 'ash_3']) =>
  createState({
    players: [
      {
        id: '0',
        name: 'Ифрит',
        order: 1,
        team: 'A',
        heroId: 'ifrit',
        placementReady: true,
        skill: ifrit.skill,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [
          {
            ...fighter({ id: 'ifrit', type: 'hero', currentHp: 15, currentPosition: 2 }),
            startHp: 15,
          },
          ...spirits.map(id => ash(id, 3)),
        ],
      },
      {
        id: '1',
        name: 'Враг',
        order: 2,
        team: 'B',
        heroId: 'anubis',
        placementReady: true,
        deck: zone([]),
        hand: zone([]),
        discard: zone([]),
        fighters: [
          {
            ...fighter({ id: 'rival', type: 'hero', currentHp: 15, currentPosition: 8 }),
            startHp: 15,
          },
        ],
      },
    ],
  });

/** Окно способности: клик по своему духу, окно необязательное (есть «Завершить умение»). */
const spiritWindow = state => ({
  ...state,
  hook: 'turnStart',
  targeting: {
    playerId: '0',
    kind: 'fighters',
    source: 'ifrit_skill',
    required: false,
    candidates: state.players[0].fighters
      .filter(entry => entry.group === 'ash')
      .map(entry => ({ fighterId: entry.id })),
  },
});

const weightsOf = state =>
  actionsFor(state, '0', { policy: 'trade' }).reduce(
    (acc, entry) => {
      if (entry.action.type === 'UI_OK') acc.decline = entry.weight;
      if (entry.action.type === 'PICK' && entry.action.kind === 'fighter') {
        acc.picks[entry.action.id] = entry.weight;
      }
      return acc;
    },
    { picks: {}, decline: 0 },
  );

describe('окно способности: польза по правилам `picked`', () => {
  it('плата духом за действие считается по правилам умения', () => {
    const worth = pickedCandidateWorth(ifrit.skill, { side: 'self' });

    // дух (−1 hp) против действия (+3): польза 3, цена 1
    expect(worth).toMatchObject({ value: 3, cost: 1, known: true });
  });

  it('при трёх духах бот жжёт духа: отказ снят, клики остаются', () => {
    const { picks, decline } = weightsOf(spiritWindow(ifritState()));

    // держать двух духов и не тратить их на действие — потерянный темп (правило владельца, m00010 п.5)
    expect(decline).toBe(0);
    for (const spirit of ['ash_1', 'ash_2', 'ash_3']) {
      expect(picks[spirit]).toBeGreaterThan(0);
    }
  });

  it('при двух духах отказ тоже снят: один дух всегда лишний', () => {
    const { picks, decline } = weightsOf(spiritWindow(ifritState(['ash_1', 'ash_2'])));

    expect(decline).toBe(0);
    expect(picks.ash_1).toBeGreaterThan(0);
  });

  it('последнего духа берегут: клик дешевле отказа', () => {
    const { picks, decline } = weightsOf(spiritWindow(ifritState(['ash_1'])));

    expect(decline).toBe(1);
    expect(picks.ash_1).toBeLessThan(decline);
  });

  it('с «Зовом пепла» в руке последний дух — топливо, а не охраняемый ресурс', () => {
    // карта стоит 6 именно на пепелище, поэтому её смерть оплачивает и действие, и удар
    const state = ifritState(['ash_1']);
    state.players[0].hand = zone([card({ id: 'ifrit_04', title: 'Зов пепла' })]);

    const { picks, decline } = weightsOf(spiritWindow(state));

    expect(picks.ash_1).toBeGreaterThan(decline);
  });

  it('окно карты по-прежнему стоит как клик: ген работает только на умение', () => {
    const spell = card({
      id: 'spell_1',
      title: 'Своя карта',
      rules: [
        {
          moment: 'picked',
          when: [{ fact: 'PICKED', var: 'picked' }],
          then: [
            { action: 'SET_HEALTH', fighterIds: '$picked', delta: -1 },
            { action: 'SET_ACTIONS', delta: 1 },
          ],
        },
      ],
    });
    const state = ifritState();
    state.players[0].hand = zone([spell]);
    const windowed = {
      ...state,
      targeting: {
        playerId: '0',
        kind: 'fighters',
        source: spell.instanceId,
        required: false,
        candidates: [{ fighterId: 'ash_1' }, { fighterId: 'ash_2' }, { fighterId: 'ash_3' }],
      },
    };

    const { picks } = weightsOf(windowed);

    expect(picks.ash_1).toBe(1);
  });
});
