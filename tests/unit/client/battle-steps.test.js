import { describe, expect, it } from 'vitest';
import { battleSteps } from '../../../app/composables/game/useBattleView.js';
import { statusInfo } from '../../../server/content/statuses/index.js';

/**
 * Окно битвы показывает **статус, который изменил число карты**, отдельной строкой до свойств:
 * «Анубис: ослепление — значение карты −1». Без неё игрок видит `значение карты −1` у карты и не
 * понимает, откуда оно (просьба владельца, `game_mx0fkuc1_44w11w`).
 */
const player = (id, heroId, name, fighter, extra = {}) => ({
  id,
  name,
  heroId,
  control: 'human',
  fighters: [fighter],
  lost: [],
  ...extra,
});

const attacker = {
  id: 'anubis',
  name: 'Анубис',
  type: 'hero',
  currentHp: 15,
  statuses: { blinded: { until: 'sourceTurnEnd', by: 'eva', atTurn: 20 } },
};
const defender = { id: 'snow-queen', name: 'Снежная королева', type: 'hero', currentHp: 15 };

const combat = {
  attackerPlayerId: 'anubis',
  defenderPlayerId: 'snow-queen',
  attackerFighterId: 'anubis',
  targetFighterId: 'snow-queen',
  attackCard: { id: 'anubis_06', title: 'Немой приговор', type: 'hybrid', value: 3, bonus: 2 },
  defenseCard: null,
  attackValue: 2,
  defenseValue: 0,
  effects: [],
};

const players = [
  player('anubis', 'anubis', 'Элисиф', attacker),
  player('snow-queen', 'snow-queen', '', defender, { control: 'ai' }),
];

describe('окно битвы: статус бойца до свойств', () => {
  it('ослепление атакующего — отдельная строка, а не догадка по −1 у карты', () => {
    const steps = battleSteps(combat, players, statusInfo);

    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({
      side: 'attacker',
      moment: 'status',
      status: 'status',
      property: 'Анубис: ослепление — значение карты -1',
      statusLabel: 'действует',
    });
    expect(steps[0].property).toContain('Анубис');
  });

  it('без статуса строки нет: лишнего шума в окне не появляется', () => {
    const clean = { ...players[0].fighters[0], statuses: undefined };
    const steps = battleSteps(
      combat,
      [{ ...players[0], fighters: [clean] }, players[1]],
      statusInfo,
    );

    expect(steps).toHaveLength(0);
  });
});

describe('окно битвы: бонус следующей атаки из хода', () => {
  const eva = player('eva', 'eva', 'Элисиф', {
    id: 'eva',
    name: 'Ева',
    type: 'hero',
    currentHp: 9,
  });
  const dorothy = player(
    'dorothy',
    'dorothy',
    '',
    { id: 'dorothy', name: 'Дороти', type: 'hero', currentHp: 7 },
    { control: 'ai' },
  );
  const bonusCombat = {
    attackerPlayerId: 'eva',
    defenderPlayerId: 'dorothy',
    attackerFighterId: 'eva',
    targetFighterId: 'dorothy',
    attackCard: { id: 'eva_02', title: 'Смертельный кусь', type: 'attack', value: 2, bonus: 0 },
    defenseCard: null,
    attackValue: 4,
    defenseValue: 0,
    turnAttackBonus: 2,
    effects: [],
  };

  it('применённый бонус — отдельной строкой над свойствами: видно, откуда +2', () => {
    const steps = battleSteps(
      {
        ...bonusCombat,
        effects: [
          {
            order: 1,
            side: 'attacker',
            moment: 'duringCombat',
            cardId: 'eva_02_1',
            status: 'applied',
            text: 'Если цель под Ослеплением, значение карты +2.',
          },
        ],
      },
      [eva, dorothy],
      statusInfo,
    );

    expect(steps.map(step => step.line)).toEqual([
      'Бонус следующей атаки',
      'Во время битвы · атака · «Смертельный кусь»',
    ]);
    expect(steps[0]).toMatchObject({
      side: 'attacker',
      moment: 'status',
      status: 'status',
      property: 'Ева: следующая атака — значение карты +2',
      statusLabel: 'действует',
      statusTone: 'text-success',
    });
  });

  it('без применённого бонуса строки нет', () => {
    const steps = battleSteps({ ...bonusCombat, turnAttackBonus: 0 }, [eva, dorothy], statusInfo);

    expect(steps.find(step => step.line === 'Бонус следующей атаки')).toBeUndefined();
  });
});

describe('окно битвы: результат шага', () => {
  it('скрытый выбор из колоды: только количество, без названий', () => {
    const withHidden = {
      ...combat,
      effects: [
        {
          order: 1,
          side: 'attacker',
          moment: 'afterCombat',
          cardId: 'anubis_06_1',
          status: 'applied',
          pickedHiddenCount: 2,
        },
      ],
    };

    const steps = battleSteps(withHidden, players, statusInfo);
    const step = steps.find(entry => entry.moment === 'afterCombat');

    expect(step.result).toContain('выбрано 2 карты');
    expect(step.result).not.toContain('выбрана карта');
  });

  it('выбранная и сразу сброшенная карта печатается одной строкой', () => {
    const card = {
      id: 'eva_01',
      instanceId: 'eva_01_1',
      title: 'Я вижу дно!',
      type: 'attack',
      value: 4,
      bonus: 4,
      text: 'ВО ВРЕМЯ БИТВЫ: Если у Евы 6 или меньше здоровья, значение карты становится 7.',
    };
    const withPick = {
      ...combat,
      effects: [
        {
          order: 1,
          side: 'defender',
          moment: 'afterCombat',
          cardId: 'snow-queen_03_1',
          status: 'applied',
          text: 'Если ворона победила, посмотрите руку игрока из этой битвы и выберите из неё 1 карту — оппонент сбрасывает её.',
          pickedCards: [
            { ...card, cardId: 'eva_01_1', optionId: 'eva_01_1', zone: 'hand' },
          ],
          discarded: [{ ...card, key: 'eva_01_1', playerId: 'anubis' }],
        },
      ],
    };

    const steps = battleSteps(withPick, players, statusInfo);
    const step = steps.find(entry => entry.moment === 'afterCombat');

    expect(step.result).toContain('выбрана карта «Я вижу дно!»');
    expect(step.result).not.toContain('в сброс ушла карта');
  });
});
