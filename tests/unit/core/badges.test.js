import { describe, expect, it } from 'vitest';
import { BADGES, badgeGroups } from '#shared/helpers/badges.js';

const badge = id => BADGES.find(entry => entry.id === id);
const entry = (id, extra = {}) => ({
  playerId: id,
  alive: false,
  hp: 0,
  outSeq: 0,
  team: null,
  deckLeft: 1,
  visitedTerrains: [],
  diedRound: null,
  stats: {},
  ...extra,
});
const results = (players, extra = {}) => ({
  finished: true,
  winner: 'a',
  format: 'ffa',
  round: 4,
  firstDamageBy: null,
  players,
  ...extra,
});
const check = (id, player, others, extra) =>
  badge(id).check(player, results([player, ...others], extra));

describe('каталог бейджей', () => {
  it('содержит 20 бейджей с уникальными id, приоритетами и описаниями', () => {
    expect(BADGES).toHaveLength(20);
    expect(BADGES.map(item => item.id)).toEqual([
      'on_a_razor_edge',
      'last_hero',
      'united_front',
      'marathoner',
      'untouchable',
      'against_all_odds',
      'warmup_king',
      'headhunter',
      'sniper',
      'all_rounder',
      'unlucky',
      'punching_bag',
      'first_blood',
      'empty_pockets',
      'effect_master',
      'bookworm',
      'second_wind',
      'elusive',
      'traveler',
      'tourist',
    ]);
    expect(BADGES.map(item => item.priority)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    for (const item of BADGES) {
      expect(item.title.length).toBeGreaterThan(0);
      expect(item.description.length).toBeGreaterThan(0);
      expect(typeof item.check).toBe('function');
    }
  });

  it('фильтрует бейджи по формату партии', () => {
    const players = [
      entry('a', { alive: true, team: 'A' }),
      entry('b', { alive: true, team: 'A' }),
      entry('c', { team: 'B' }),
      entry('d', { team: 'B' }),
    ];
    const ids = format => badgeGroups(results(players, { format })).get('a').map(item => item.id);

    expect(ids('ffa')).not.toContain('last_hero');
    expect(ids('ffa')).not.toContain('united_front');
    expect(ids('teams_2v2')).toContain('united_front');
  });
});

describe('проверки бейджей', () => {
  it('На волоске — победитель с здоровьем меньше 3', () => {
    expect(check('on_a_razor_edge', entry('a', { hp: 2 }), [], {})).toBe(true);
    expect(check('on_a_razor_edge', entry('a', { hp: 3 }), [], {})).toBe(false);
  });

  it('Последний герой — победа в 2 на 2 без напарника', () => {
    const partner = entry('b', { alive: false, team: 'A' });
    const extra = { format: 'teams_2v2' };
    expect(check('last_hero', entry('a', { alive: true, team: 'A' }), [partner], extra)).toBe(true);
  });

  it('Единый фронт — победила вся команда', () => {
    const partner = entry('b', { alive: true, team: 'A' });
    expect(
      check(
        'united_front',
        entry('a', { alive: true, team: 'A' }),
        [partner],
        { format: 'teams_2v2' },
      ),
    ).toBe(true);
  });

  it('Марафонец — победа с пустой колодой', () => {
    expect(
      check('marathoner', entry('a', { alive: true, deckLeft: 0 }), [], {}),
    ).toBe(true);
  });

  it('Неприкасаемый — три раунда без урона по здоровью', () => {
    expect(
      check('untouchable', entry('a', { alive: true, stats: { firstDamageRound: 4 } }), [], {
        round: 4,
      }),
    ).toBe(true);
    expect(
      check('untouchable', entry('a', { alive: true, stats: { firstDamageRound: 2 } }), [], {
        round: 4,
      }),
    ).toBe(false);
  });

  it('Вопреки всему — победитель с наибольшим полученным уроном', () => {
    const rival = entry('b', { stats: { damageTaken: 2 } });
    expect(
      check('against_all_odds', entry('a', { alive: true, stats: { damageTaken: 8 } }), [rival], {}),
    ).toBe(true);
  });

  it('Король разминки — первый удар и первое выбывание', () => {
    const rival = entry('b', { outSeq: 2 });
    expect(
      check('warmup_king', entry('a', { outSeq: 1 }), [rival], { firstDamageBy: 'a' }),
    ).toBe(true);
  });

  it('Охотник за головами — два убитых героя в FFA', () => {
    expect(
      check('headhunter', entry('a', { alive: true, stats: { heroKills: 2 } }), [], {
        format: 'ffa',
      }),
    ).toBe(true);
  });

  it('Снайпер — наибольший урон с дистанции', () => {
    const rival = entry('b', { stats: { rangedDamageDealt: 2 } });
    expect(
      check('sniper', entry('a', { alive: true, stats: { rangedDamageDealt: 9 } }), [rival], {}),
    ).toBe(true);
  });

  it('Универсал — все четыре типа карт и победа', () => {
    expect(
      check(
        'all_rounder',
        entry('a', {
          alive: true,
          stats: {
            cardsPlayedAttack: 1,
            cardsPlayedDefense: 1,
            cardsPlayedHybrid: 1,
            cardsPlayedEffect: 1,
          },
        }),
        [],
        {},
      ),
    ).toBe(true);
  });

  it('Невезучий — все атаки проиграны', () => {
    expect(
      check(
        'unlucky',
        entry('a', { alive: true, stats: { combatsAsAttacker: 2, combatsLostAsAttacker: 2 } }),
        [],
        {},
      ),
    ).toBe(true);
  });

  it('Магнит для тумаков — первый выбывший с наибольшим уроном', () => {
    const rival = entry('b', { outSeq: 2, stats: { damageTaken: 2 } });
    expect(
      check(
        'punching_bag',
        entry('a', { outSeq: 1, stats: { damageTaken: 9 } }),
        [rival],
        {},
      ),
    ).toBe(true);
  });

  it('Первая кровь — первый чистый урон по здоровью', () => {
    expect(check('first_blood', entry('a', { alive: true }), [], { firstDamageBy: 'a' })).toBe(
      true,
    );
  });

  it('Пустые карманы — три хода без карт в руке', () => {
    expect(
      check('empty_pockets', entry('a', { alive: true, stats: { emptyHandTurns: 3 } }), [], {}),
    ).toBe(true);
  });

  it('Мастер эффектов — больше всех карт эффектов', () => {
    const rival = entry('b', { stats: { cardsPlayedEffect: 1 } });
    expect(
      check('effect_master', entry('a', { alive: true, stats: { cardsPlayedEffect: 4 } }), [rival], {}),
    ).toBe(true);
  });

  it('Книжный червь — больше всех добранных карт', () => {
    const rival = entry('b', { stats: { cardsDrawnExtra: 1 } });
    expect(
      check('bookworm', entry('a', { alive: true, stats: { cardsDrawnExtra: 4 } }), [rival], {}),
    ).toBe(true);
  });

  it('Второе дыхание — больше всех лечения', () => {
    const rival = entry('b', { stats: { healed: 1 } });
    expect(check('second_wind', entry('a', { alive: true, stats: { healed: 4 } }), [rival], {})).toBe(
      true,
    );
  });

  it('Неуловимый — больше всех пройденных клеток', () => {
    const rival = entry('b', { stats: { cellsMoved: 1 } });
    expect(check('elusive', entry('a', { alive: true, stats: { cellsMoved: 4 } }), [rival], {})).toBe(
      true,
    );
  });

  it('Путешественник — шесть разных земель', () => {
    expect(
      check(
        'traveler',
        entry('a', { alive: true, visitedTerrains: ['a', 'b', 'c', 'd', 'e', 'f'] }),
        [],
        {},
      ),
    ).toBe(true);
  });

  it('Турист — больше всех клеток, разные земли, меньше всех урона', () => {
    const rival = entry('b', {
      stats: { cellsMoved: 2, damageDealt: 6 },
      visitedTerrains: ['a'],
    });
    expect(
      check(
        'tourist',
        entry('a', {
          alive: true,
          visitedTerrains: ['a', 'b'],
          stats: { cellsMoved: 4, damageDealt: 1 },
        }),
        [rival],
        {},
      ),
    ).toBe(true);
  });
});
