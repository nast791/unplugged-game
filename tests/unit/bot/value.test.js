import { describe, expect, it } from 'vitest';
import { playDuel } from '../../../bot/play/duel.js';
import { mechanicLossWeight } from '../../../bot/play/axes.js';
import {
  baseFeatureNames,
  defaultWeights,
  featureNames,
  featuresOf,
  lifeOptionOf,
  lifeReserveOf,
  scoreOf,
  statusPriceOf,
  swarmPriceOf,
} from '../../../bot/play/value.js';
import { appliedStatusOf, handPressureOf, healOf, statusLossOf } from '../../../bot/play/prices.js';
import { deckCardIds } from '../../../bot/play/pool.js';
import { lethalRiskOf } from '../../../bot/play/counting.js';
import trainedWeights from '../../../bot/play/value-weights.js';
import { card, createState, player } from '../../fixtures/state.js';

/**
 * Оценка листа (`bot/play/value.js`) — то, чем поиск решает, какой лист лучше. Проверяем не «функция
 * посчиталась», а смысл: знак при перевесе, терминал, полноту обученных весов и то, что модель вообще
 * отличает выигранную партию от проигранной на настоящих позициях.
 */
const stateOf = () =>
  createState({
    turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
    _enteredHooks: { gameStart: true, turn: true },
  });

describe('признаки оценки', () => {
  it('признаки считаются в разнице «наше минус их» и в том же порядке, что веса', () => {
    const state = stateOf();
    const features = featuresOf(state, '0');
    expect(features).toHaveLength(featureNames.length);
    for (const value of features) expect(Number.isFinite(value)).toBe(true);

    // перевес по здоровью героя: у alpha 15, у beta 13 — признак положительный для игрока 0
    expect(features[0]).toBeGreaterThan(0);
    // и симметричен для противника
    expect(featuresOf(state, '1')[0]).toBeLessThan(0);
  });

  it('терминал важнее признаков: победа — это +1, поражение — −1', () => {
    const state = stateOf();
    const win = { ...state, hook: 'gameEnd', winner: '0' };
    expect(scoreOf(win, '0')).toBe(1);
    expect(scoreOf(win, '1')).toBe(-1);
  });

  it('оценка растёт, когда бойцу снимают здоровье', () => {
    const state = stateOf();
    const before = scoreOf(state, '0');
    player(state, '1').fighters[0].currentHp = 1;
    expect(scoreOf(state, '0')).toBeGreaterThan(before);
  });

  it('веса по умолчанию и обученные описывают одни и те же признаки', () => {
    for (const name of featureNames) {
      expect(Number.isFinite(defaultWeights[name]), name).toBe(true);
      // признак героя шире артефакта: `hero:eva` и `fighters@eva` появились после обучения, и до
      // переучивания их вес — ноль (`scoreOf` читает отсутствующее как 0). Остальные обязаны совпадать.
      // `pending` — признаки, добавленные после **последнего** обучения: пока список не пуст, в модели
      // их нет. После переобучения §85 (срок добавки, жизни и область возврата) список снова пуст.
      const pending = new Set(['handOverflowRisk', 'chipLoss', 'swarmGap', 'statusDamage']);
      const perHero = name.includes(':') || name.includes('@');
      if (!perHero && !pending.has(name)) {
        expect(Number.isFinite(trainedWeights[name]), name).toBe(true);
      }
    }
  });

  it('обученная модель отличает выигранные позиции от проигранных на настоящих партиях', () => {
    const scored = [];

    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]) {
      let previous = null;
      const report = playDuel({
        seed,
        heroA: 'anubis',
        heroB: 'dorothy',
        policy: 'greedy',
        onStep: ({ step, state, playerId }) => {
          if (step % 10 !== 0) return;
          previous = { score: scoreOf(state, playerId), playerId: String(playerId) };
        },
      });
      if (report.status !== 'finished' || previous == null) continue;
      scored.push({ ...previous, won: previous.playerId === String(report.state.winner) });
    }

    expect(scored.length).toBeGreaterThan(8);
    // у победителя средняя оценка выше, чем у проигравшего: модель смотрит в правильную сторону
    const winners = scored.filter(row => row.won).map(row => row.score);
    const losers = scored.filter(row => !row.won).map(row => row.score);
    const mean = list => (list.length === 0 ? 0 : list.reduce((a, b) => a + b, 0) / list.length);
    expect(mean(winners)).toBeGreaterThan(mean(losers));
  }, 120000);
});

/**
 * Блок героя в признаках (§18). Он появился потому, что без него общие признаки работали прокси
 * архетипа: «живых бойцов больше» и «предметы заряжены» у разных героев значат разное. Проверяем, что
 * индикаторы действительно указывают на своего героя, а взаимодействия включены только для него.
 */
describe('признаки героя', () => {
  const indexOf = name => featureNames.indexOf(name);

  const heroState = () => {
    const state = stateOf();
    player(state, '0').heroId = 'anubis';
    player(state, '1').heroId = 'dorothy';
    return state;
  };

  it('индикаторы героя показывают своего героя и чужого', () => {
    const state = heroState();
    const mine = featuresOf(state, '0');
    expect(mine[indexOf('hero:anubis')]).toBe(1);
    expect(mine[indexOf('hero:dorothy')]).toBe(0);
    expect(mine[indexOf('rival:dorothy')]).toBe(1);
    expect(mine[indexOf('rival:anubis')]).toBe(0);

    const theirs = featuresOf(state, '1');
    expect(theirs[indexOf('hero:dorothy')]).toBe(1);
    expect(theirs[indexOf('rival:anubis')]).toBe(1);
  });

  it('взаимодействие повторяет базовый признак только для своего героя', () => {
    const features = featuresOf(heroState(), '0');
    expect(features[indexOf('fighters@anubis')]).toBe(features[indexOf('fighters')]);
    expect(features[indexOf('fighters@dorothy')]).toBe(0);
  });

  it('незнакомый герой не ломает признаки: базовые остаются на месте', () => {
    const state = heroState();
    player(state, '0').heroId = 'unknown-hero';
    const features = featuresOf(state, '0');
    expect(features).toHaveLength(featureNames.length);
    expect(features.slice(0, baseFeatureNames.length)).toEqual(
      featuresOf(heroState(), '0').slice(0, baseFeatureNames.length),
    );
  });
});

/**
 * Признаки состояния (§20): покой героя, запас чужой руки, помощники отдельно от героя и заморозка.
 * Они появились из инвентаря условий всех шести паков — это то, что читают сами карты героев.
 */
describe('признаки состояния', () => {
  const indexOf = name => featureNames.indexOf(name);

  it('покой: герой не двигался; шаг помощника его не ломает', () => {
    const state = stateOf();
    expect(featuresOf(state, '0')[indexOf('stillness')]).toBe(1);

    player(state, '0').fighters.find(fighter => fighter.type === 'assistant').movedThisTurn = true;
    expect(featuresOf(state, '0')[indexOf('stillness')]).toBe(1);

    player(state, '0').fighters.find(fighter => fighter.type === 'hero').movedThisTurn = true;
    expect(featuresOf(state, '0')[indexOf('stillness')]).toBe(0);
  });

  it('чужая рука считается как запас, а не как разница', () => {
    const state = stateOf();
    player(state, '1').hand.cards = Array.from({ length: 4 }, (_, index) =>
      card({ id: `enemy_${index}` }),
    );
    expect(featuresOf(state, '0')[indexOf('rivalHand')]).toBeCloseTo(4 / 7);
  });

  it('помощники отдельно от героя и заморозка врага', () => {
    const state = stateOf();
    // у игрока 0 жив помощник с 4 hp, у игрока 1 помощников нет
    expect(featuresOf(state, '0')[indexOf('sidekickHp')]).toBeCloseTo(4 / 12);

    player(state, '1').fighters[0].frozen = true;
    expect(featuresOf(state, '0')[indexOf('frozen')]).toBeCloseTo(-0.5);
  });
});

/**
 * Жетон возврата — **опция, а не «ещё hp»** (§87): цена собирается из правил пака и подсчёта, а не
 * выучивается. Проверяем три вещи: запас берётся из `REVIVE_FIGHTER`, у смерти опция дороже (растёт
 * вероятность летального удара в его руке), без жетона опции нет.
 */
describe('жетон возврата как опция', () => {
  const indexOf = name => featureNames.indexOf(name);

  const evaState = ({ hp = 9, token = true } = {}) => {
    const state = stateOf();
    player(state, '0').heroId = 'eva';
    player(state, '1').heroId = 'dorothy';
    player(state, '0').fighters = [player(state, '0').fighters[0]];
    player(state, '0').fighters[0].currentHp = hp;
    player(state, '0').fighters[0].attackRange = 1;
    // у Дороти в остатке есть удары на 3–5: при 1 hp любая карта летальна, при 9 hp — ни одна
    player(state, '1').deck = {
      visibility: [],
      cards: [
        { id: 'dorothy_01', instanceId: 'd1' },
        { id: 'dorothy_02', instanceId: 'd2' },
        { id: 'dorothy_03', instanceId: 'd3' },
      ],
    };
    player(state, '1').hand = {
      visibility: [],
      cards: [
        { id: 'dorothy_04', instanceId: 'h1' },
        { id: 'dorothy_05', instanceId: 'h2' },
      ],
    };
    if (token) player(state, '0').items = [{ id: 'life', group: 'life', state: 'active', count: 1 }];
    return state;
  };

  it('запас — жетоны × hp возврата из правил пака', () => {
    expect(lifeReserveOf(player(evaState(), '0'))).toBe(9);
    expect(lifeReserveOf(player(evaState({ token: false }), '0'))).toBe(0);
  });

  it('у смерти жетон дороже по вероятности; по умолчанию цена плоская (§87)', () => {
    const full = evaState({ hp: 9 });
    const nearlyDead = evaState({ hp: 1 });

    // вероятность летального удара в его руке растёт, когда мой hp падает — это вычисляемый вход цены
    expect(lethalRiskOf(nearlyDead, '0')).toBeGreaterThan(lethalRiskOf(full, '0'));
    // а форма по умолчанию — плоская: запас по цене hp, без множителя (гейт `BOT_GENE_LIFEOPT`)
    expect(lifeOptionOf(nearlyDead, player(nearlyDead, '0'))).toBe(
      lifeOptionOf(full, player(full, '0')),
    );
  });

  it('опция входит в признак heroHp, а без жетона её нет', () => {
    const withToken = evaState({ hp: 9 });
    const without = evaState({ hp: 9, token: false });
    const heroHp = indexOf('heroHp');

    expect(lifeOptionOf(without, player(without, '0'))).toBe(0);
    expect(featuresOf(withToken, '0')[heroHp]).toBeGreaterThan(
      featuresOf(without, '0')[heroHp],
    );
  });
});

/**
 * Угрозы соперника — **цены**, а не признаки (§88): рой стоит столько действий, сколько нужно сверх
 * одного, статусы — сколько действий они у меня отнимают. Знак фиксирован, вес не учится, поэтому от
 * переобучения цена не переворачивается (у признаков `swarmGap`/`statusDamage` это случалось трижды).
 */
describe('цены угроз: рой и статусы', () => {
  const harpies = (state, count) => {
    const rival = player(state, '1');
    rival.fighters = rival.fighters.filter(fighter => String(fighter.type) === 'hero');
    for (let index = 0; index < count; index += 1) {
      rival.fighters.push({
        id: `harpy_${index}`,
        name: 'Гарпия',
        type: 'assistant',
        group: 'harpies',
        currentHp: 1,
        currentPosition: 10,
      });
    }
    return state;
  };

  it('рой: у героя с площадью цена ниже, чем у одиночки', () => {
    const state = harpies(stateOf(), 2);
    player(state, '0').heroId = 'anubis'; // площадь 0, удар 4,4
    const anubis = swarmPriceOf(state, player(state, '0'));
    player(state, '0').heroId = 'dorothy'; // площадь 1, удар 3,8
    const dorothy = swarmPriceOf(state, player(state, '0'));

    expect(anubis).toBeLessThan(0);
    expect(dorothy).toBe(0);
  });

  it('рой: без тел цена ноль, и она не зависит от обучения', () => {
    const state = stateOf();
    player(state, '0').heroId = 'anubis';
    expect(swarmPriceOf(state, player(state, '0'))).toBe(0);
  });

  it('статусы: цена из реестра, а не из формулы «дальность и шаг»', () => {
    const state = stateOf();
    player(state, '1').heroId = 'snow-queen';
    // у снежной королевы в остатке есть карты статусов (её статус — заморозка)
    const deck = deckCardIds('snow-queen');
    player(state, '1').deck = {
      visibility: [],
      cards: deck.map((id, index) => ({ id, instanceId: `${id}_${index}` })),
    };
    player(state, '1').hand = {
      visibility: [],
      cards: deck.slice(0, 3).map((id, index) => ({ id, instanceId: `h${index}` })),
    };

    player(state, '0').fighters = [player(state, '0').fighters[0]];
    player(state, '0').fighters[0].move = 2;
    player(state, '0').fighters[0].attackRange = 3;
    const ranged = statusPriceOf(state, player(state, '0'));

    player(state, '0').fighters[0].attackRange = 1;
    const melee = statusPriceOf(state, player(state, '0'));

    // заморозка забирает шаг у любого героя: цена есть и у дальника, и у ближника
    expect(ranged).toBeLessThan(0);
    expect(melee).toBeLessThan(0);
  });

  it('цена статуса читается из реестра, а не из паспорта героя', () => {
    // запрет движения (`frozen.forbids`) есть у всех: шаг теряют и Дороти (`move: 2`), и Снежная
    const dorothy = { heroId: 'dorothy', fighters: [{ type: 'hero', attackRange: 1, move: 2 }], hand: { cards: [] } };
    const snowQueen = { heroId: 'snow-queen', fighters: [{ type: 'hero', attackRange: 3, move: 2 }], hand: { cards: [] } };
    const frozen = statusLossOf(dorothy, dorothy.fighters[0], 'frozen');
    expect(frozen).toBe(1);
    // у дальней королевы заморозка стоит столько же: это тоже потерянный шаг, а не «move > 2»
    expect(statusLossOf(snowQueen, snowQueen.fighters[0], 'frozen')).toBe(1);
    // ослепление у ближней Дороти без боевых карт в руке — ноль, у дальней — шаг сближения
    expect(statusLossOf(dorothy, dorothy.fighters[0], 'blinded')).toBe(0);
    expect(statusLossOf(snowQueen, snowQueen.fighters[0], 'blinded')).toBe(1);
  });

  it('применённый статус — цена, которой раньше не было вовсе', () => {
    const state = stateOf();
    player(state, '1').heroId = 'ifrit';
    const before = appliedStatusOf(player(state, '0'));
    player(state, '0').fighters[0].statuses = { frozen: { until: 'turnEnd' } };
    const after = appliedStatusOf(player(state, '0'));
    expect(before).toBe(0);
    expect(after).toBeGreaterThan(0);
  });

  it('лечение соперника отменяет мои действия', () => {
    // у Снежной королевы лечение в паке есть — цена считается из досье, а не из веса
    const state = stateOf();
    player(state, '0').heroId = 'anubis';
    player(state, '1').heroId = 'snow-queen';
    const deck = deckCardIds('snow-queen');
    player(state, '1').deck = {
      visibility: [],
      cards: deck.map((id, index) => ({ id, instanceId: `${id}_${index}` })),
    };
    player(state, '1').hand = {
      visibility: [],
      cards: deck.slice(0, 4).map((id, index) => ({ id, instanceId: `h${index}` })),
    };
    expect(healOf(state, player(state, '0'))).toBeGreaterThan(0);
    // у пака без лечения (`healPower` 0 — Ева) цена нулевая
    player(state, '1').heroId = 'eva';
    expect(healOf(state, player(state, '0'))).toBe(0);
  });

  it('давление на руку — цена карт сверх порога, а не признак', () => {
    const state = stateOf();
    player(state, '0').heroId = 'dorothy';
    player(state, '1').heroId = 'snow-queen';
    const deck = deckCardIds('snow-queen');
    player(state, '1').deck = {
      visibility: [],
      cards: deck.map((id, index) => ({ id, instanceId: `${id}_${index}` })),
    };
    player(state, '1').hand = {
      visibility: [],
      cards: deck.slice(0, 5).map((id, index) => ({ id, instanceId: `h${index}` })),
    };
    const cardsOf = count =>
      Array.from({ length: count }, (_, index) => ({ id: 'dorothy_02', instanceId: `m${index}` }));
    player(state, '0').hand = { visibility: [], cards: cardsOf(1) };
    const thin = handPressureOf(state, player(state, '0'));
    player(state, '0').hand = { visibility: [], cards: cardsOf(6) };
    const wide = handPressureOf(state, player(state, '0'));
    expect(wide).toBeGreaterThan(thin);
  });
});

/**
 * Хрупкая механика пака (§72): пелена Анубиса гаснет **навсегда**, когда мертва Амат. Это не «ресурс убыл»,
 * а выключенный двигатель пака (весы на пяти картах), поэтому потеря обязана опускать оценку, а не поднимать.
 */
describe('хрупкая механика пака', () => {
  const indexOf = name => featureNames.indexOf(name);
  const shroud = state => {
    player(state, '0').items = [{ id: 'shroud', group: 'shroud', state: 'active', count: 1 }];
    return state;
  };
  const alive = () => {
    const state = stateOf();
    player(state, '0').heroId = 'anubis';
    player(state, '1').heroId = 'ifrit';
    return shroud(state);
  };
  const broken = () => {
    const state = alive();
    player(state, '0').items = [{ id: 'shroud', group: 'shroud', state: 'inactive', count: 1 }];
    return state;
  };

  it('потеря пелены опускает оценку Анубиса и поднимает оценку соперника', () => {
    expect(scoreOf(broken(), '0')).toBeLessThan(scoreOf(alive(), '0'));
    expect(scoreOf(broken(), '1')).toBeGreaterThan(scoreOf(alive(), '1'));
  });

  it('пелена не считается запасом: признак ресурса от неё не зависит', () => {
    const resource = indexOf('resource');
    const on = indexOf('resourceOn');
    expect(featuresOf(broken(), '0')[resource]).toBeCloseTo(featuresOf(alive(), '0')[resource]);
    expect(featuresOf(broken(), '0')[on]).toBeCloseTo(featuresOf(alive(), '0')[on]);
  });

  it('цену задаёт пак: у Дороти хрупкой механики нет', () => {
    expect(mechanicLossWeight('anubis')).toBeGreaterThan(0);
    expect(mechanicLossWeight('dorothy')).toBe(0);
  });
});

describe('рука: нужна, хватает, наказывают (M10)', () => {
  const zone = cards => ({ visibility: [], cards });
  const indexOf = name => baseFeatureNames.indexOf(name);
  const handState = (handIds, rivalDeck = [], rivalHero = 'snow-queen') =>
    createState({
      turn: { index: 1, playerId: '0', actedRound: ['0'], actionsLeft: 2 },
      _enteredHooks: { gameStart: true, turn: true },
      players: [
        {
          id: '0',
          order: 1,
          heroId: 'dorothy',
          hand: zone(handIds.map(id => ({ id }))),
        },
        {
          id: '1',
          order: 2,
          heroId: rivalHero,
          deck: zone(rivalDeck.map(id => ({ id }))),
        },
      ],
    });

  it('handNeed — порог по своим картам, handSlack — запас над ним', () => {
    const need = indexOf('handNeed');
    const slack = indexOf('handSlack');
    // «Грызёт за пятки» требует руку ≥ 4, а в руке две карты
    const thin = featuresOf(handState(['dorothy_06', 'dorothy_02']), '0');
    expect(thin[need]).toBeGreaterThan(0);
    expect(thin[slack]).toBeLessThan(0);
    // рука шире порога — запас положительный
    const wide = featuresOf(
      handState(['dorothy_06', 'dorothy_02', 'dorothy_03', 'dorothy_04', 'dorothy_05']),
      '0',
    );
    expect(wide[slack]).toBeGreaterThan(0);
  });

  it('признака handRisk больше нет: давление на руку — цена, а не вес', () => {
    expect(featureNames).not.toContain('handRisk');
    expect(featuresOf(handState(['dorothy_02'], [], 'snow-queen'), '0')).toHaveLength(
      featureNames.length,
    );
  });
});
