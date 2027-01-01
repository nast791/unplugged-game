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
  it('содержит 36 бейджей с уникальными id, приоритетами и описаниями', () => {
    expect(BADGES).toHaveLength(36);
    expect(BADGES.map(item => item.id)).toEqual([
      'ghost',
      'illusionist',
      'headhunter',
      'empty_pockets',
      'unlucky',
      'double_diagnosis',
      'unscathed_win',
      'punisher',
      'duelist',
      'anti_mage',
      'second_wind',
      'spellcaster',
      'gardener',
      'diplomat',
      'marathoner',
      'jack_of_all_trades',
      'vampire',
      'last_leaf',
      'empty_hand_win',
      'untouchable',
      'titan',
      'hoarder',
      'elusive',
      'long_game',
      'reaper',
      'effect_master',
      'hammer_of_fate',
      'impenetrable',
      'stay_at_home',
      'economist',
      'on_a_razor_edge',
      'no_defense',
      'surgeon',
      'gravedigger',
      'sniper',
      'traveler',
    ]);
    expect(BADGES.map(item => item.priority)).toEqual(Array.from({ length: 36 }, (_, i) => i + 1));
    for (const item of BADGES) {
      expect(item.title.length).toBeGreaterThan(0);
      expect(item.description.length).toBeGreaterThan(0);
      expect(typeof item.check).toBe('function');
    }
  });

  it('женскому герою описания бейджей склоняются', () => {
    const players = [
      entry('a', {
        alive: true,
        gender: 'female',
        stats: { heroKills: 2, combatsAsAttacker: 1, combatsLostAsAttacker: 1 },
      }),
    ];
    const badges = badgeGroups(results(players)).get('a');

    expect(badges.find(item => item.id === 'headhunter').description).toContain('Добила');
    const unlucky = badges.find(item => item.id === 'unlucky').description;
    expect(unlucky).toContain('Проиграла');
    expect(unlucky).toContain('сама выступала');
  });

  it('фильтрует бейджи по формату партии', () => {
    const players = [
      entry('a', { alive: true, team: 'A', stats: { heroKills: 2 } }),
      entry('b', { alive: true, team: 'A' }),
      entry('c', { team: 'B' }),
      entry('d', { team: 'B' }),
    ];
    const ids = format => badgeGroups(results(players, { format })).get('a').map(item => item.id);

    expect(ids('ffa')).toContain('headhunter');
    expect(ids('teams_2v2')).not.toContain('headhunter');
  });
});

describe('проверки бейджей', () => {
  it('Призрак — победа без шага, но с телепортом', () => {
    expect(
      check('ghost', entry('a', { alive: true, stats: { cellsMoved: 0, teleports: 1 } }), [], {}),
    ).toBe(true);
    expect(
      check('ghost', entry('a', { alive: true, stats: { cellsMoved: 1, teleports: 1 } }), [], {}),
    ).toBe(false);
    expect(
      check('ghost', entry('a', { alive: true, stats: { cellsMoved: 0, teleports: 0 } }), [], {}),
    ).toBe(false);
  });

  it('Иллюзионист — 10 и более телепортаций', () => {
    expect(check('illusionist', entry('a', { stats: { teleports: 10 } }), [], {})).toBe(true);
    expect(check('illusionist', entry('a', { stats: { teleports: 9 } }), [], {})).toBe(false);
  });

  it('Охотник за головами — два убитых героя в FFA', () => {
    expect(
      check('headhunter', entry('a', { alive: true, stats: { heroKills: 2 } }), [], {
        format: 'ffa',
      }),
    ).toBe(true);
  });

  it('Пустые карманы — три хода без карт в руке', () => {
    expect(
      check('empty_pockets', entry('a', { alive: true, stats: { emptyHandTurns: 3 } }), [], {}),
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

  it('Двойной диагноз — два разных статуса', () => {
    expect(
      check(
        'double_diagnosis',
        entry('a', { statusesReceived: { frozen: 1, blinded: 1 } }),
        [],
        {},
      ),
    ).toBe(true);
    expect(
      check('double_diagnosis', entry('a', { statusesReceived: { frozen: 2 } }), [], {}),
    ).toBe(false);
  });

  it('Без единой царапины — победа без полученного урона', () => {
    expect(
      check('unscathed_win', entry('a', { alive: true, stats: { damageTaken: 0 } }), [], {}),
    ).toBe(true);
    expect(
      check('unscathed_win', entry('a', { alive: true, stats: { damageTaken: 1 } }), [], {}),
    ).toBe(false);
    expect(
      check(
        'unscathed_win',
        entry('b', { alive: true, stats: { damageTaken: 0 } }),
        [entry('a')],
        {},
      ),
    ).toBe(false);
  });

  it('Каратель — 30 и более нанесённого урона', () => {
    expect(check('punisher', entry('a', { stats: { damageDealt: 30 } }), [], {})).toBe(true);
    expect(check('punisher', entry('a', { stats: { damageDealt: 29 } }), [], {})).toBe(false);
  });

  it('Дуэлянт — 13 и более атак в качестве атакующего', () => {
    expect(check('duelist', entry('a', { stats: { combatsAsAttacker: 13 } }), [], {})).toBe(true);
    expect(check('duelist', entry('a', { stats: { combatsAsAttacker: 12 } }), [], {})).toBe(false);
  });

  it('Антимаг — победа без карт эффектов', () => {
    expect(
      check(
        'anti_mage',
        entry('a', { alive: true, stats: { cardsPlayedEffect: 0 } }),
        [],
        {},
      ),
    ).toBe(true);
    expect(
      check(
        'anti_mage',
        entry('a', { alive: true, stats: { cardsPlayedEffect: 1 } }),
        [],
        {},
      ),
    ).toBe(false);
  });

  it('Второе дыхание — 6 и более восстановленного здоровья', () => {
    expect(check('second_wind', entry('a', { alive: true, stats: { healed: 6 } }), [], {})).toBe(
      true,
    );
    expect(check('second_wind', entry('a', { alive: true, stats: { healed: 5 } }), [], {})).toBe(
      false,
    );
  });

  it('Заклинатель — 5 и более наложенных статусов', () => {
    expect(
      check(
        'spellcaster',
        entry('a', { statusesApplied: { burn: 2, freeze: 3 } }),
        [],
        {},
      ),
    ).toBe(true);
    expect(
      check(
        'spellcaster',
        entry('a', { statusesApplied: { burn: 2, freeze: 2 } }),
        [],
        {},
      ),
    ).toBe(false);
  });

  it('Садовник — 3 и более созданных клеток временной земли', () => {
    expect(
      check('gardener', entry('a', { terrainsCreated: { forest: 2, lava: 1 } }), [], {}),
    ).toBe(true);
    expect(
      check('gardener', entry('a', { terrainsCreated: { forest: 2 } }), [], {}),
    ).toBe(false);
  });

  it('Дипломат — победа без карт атаки', () => {
    expect(
      check(
        'diplomat',
        entry('a', { alive: true, stats: { cardsPlayedAttack: 0 } }),
        [],
        {},
      ),
    ).toBe(true);
    expect(
      check(
        'diplomat',
        entry('a', { alive: true, stats: { cardsPlayedAttack: 1 } }),
        [],
        {},
      ),
    ).toBe(false);
  });

  it('Марафонец — победа с пустой колодой', () => {
    expect(
      check('marathoner', entry('a', { alive: true, deckLeft: 0 }), [], {}),
    ).toBe(true);
  });

  it('Мастер на все руки — 10 и более гибридных карт', () => {
    expect(
      check('jack_of_all_trades', entry('a', { stats: { cardsPlayedHybrid: 10 } }), [], {}),
    ).toBe(true);
    expect(
      check('jack_of_all_trades', entry('a', { stats: { cardsPlayedHybrid: 9 } }), [], {}),
    ).toBe(false);
  });

  it('Вампир — 20 и более урона и 4 и более восстановленного здоровья', () => {
    expect(
      check(
        'vampire',
        entry('a', { stats: { damageDealt: 20, healed: 4 } }),
        [],
        {},
      ),
    ).toBe(true);
    expect(
      check(
        'vampire',
        entry('a', { stats: { damageDealt: 19, healed: 4 } }),
        [],
        {},
      ),
    ).toBe(false);
    expect(
      check(
        'vampire',
        entry('a', { stats: { damageDealt: 20, healed: 3 } }),
        [],
        {},
      ),
    ).toBe(false);
  });

  it('На дне — 5 и более урона от истощения', () => {
    expect(check('last_leaf', entry('a', { stats: { exhaustionDamage: 5 } }), [], {})).toBe(true);
    expect(check('last_leaf', entry('a', { stats: { exhaustionDamage: 4 } }), [], {})).toBe(false);
  });

  it('С пустыми руками — победа с пустой рукой', () => {
    expect(
      check('empty_hand_win', entry('a', { alive: true, handLeft: 0 }), [], {}),
    ).toBe(true);
    expect(
      check('empty_hand_win', entry('a', { alive: true, handLeft: 1 }), [], {}),
    ).toBe(false);
    expect(
      check('empty_hand_win', entry('b', { alive: true, handLeft: 0 }), [entry('a')], {}),
    ).toBe(false);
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

  it('Титан — победа с полным здоровьем', () => {
    expect(
      check('titan', entry('a', { alive: true, hp: 14, maxHp: 14 }), [], {}),
    ).toBe(true);
    expect(
      check('titan', entry('a', { alive: true, hp: 13, maxHp: 14 }), [], {}),
    ).toBe(false);
  });

  it('Барахольщик — 9 и более карт в руке', () => {
    expect(check('hoarder', entry('a', { stats: { maxHand: 9 } }), [], {})).toBe(true);
    expect(check('hoarder', entry('a', { stats: { maxHand: 8 } }), [], {})).toBe(false);
  });

  it('Мастер кайта — 100 и более пройденных клеток', () => {
    expect(check('elusive', entry('a', { alive: true, stats: { cellsMoved: 100 } }), [], {})).toBe(
      true,
    );
    expect(check('elusive', entry('a', { alive: true, stats: { cellsMoved: 99 } }), [], {})).toBe(
      false,
    );
  });

  it('Вечный бой — победа в партии длиной 17 и более раундов', () => {
    expect(check('long_game', entry('a', { alive: true }), [], { round: 17 })).toBe(true);
    expect(check('long_game', entry('a', { alive: true }), [], { round: 16 })).toBe(false);
    expect(check('long_game', entry('b', { alive: true }), [entry('a')], { round: 17 })).toBe(
      false,
    );
  });

  it('Жнец — 5 и более добитых бойцов', () => {
    expect(check('reaper', entry('a', { stats: { kills: 5 } }), [], {})).toBe(true);
    expect(check('reaper', entry('a', { stats: { kills: 4 } }), [], {})).toBe(false);
  });

  it('Мастер эффектов — 6 и более карт эффектов', () => {
    expect(
      check('effect_master', entry('a', { alive: true, stats: { cardsPlayedEffect: 6 } }), [], {}),
    ).toBe(true);
    expect(
      check('effect_master', entry('a', { alive: true, stats: { cardsPlayedEffect: 5 } }), [], {}),
    ).toBe(false);
  });

  it('Молот судьбы — 7 и более урона одним действием', () => {
    expect(check('hammer_of_fate', entry('a', { stats: { maxHit: 7 } }), [], {})).toBe(true);
    expect(check('hammer_of_fate', entry('a', { stats: { maxHit: 6 } }), [], {})).toBe(false);
  });

  it('Непробиваемый — 6 и более заблокированного урона в одной битве', () => {
    expect(check('impenetrable', entry('a', { stats: { maxBlocked: 6 } }), [], {})).toBe(true);
    expect(check('impenetrable', entry('a', { stats: { maxBlocked: 5 } }), [], {})).toBe(false);
  });

  it('Домосед — победа с не более чем 10 пройденными клетками', () => {
    expect(
      check('stay_at_home', entry('a', { alive: true, stats: { cellsMoved: 10 } }), [], {}),
    ).toBe(true);
    expect(
      check('stay_at_home', entry('a', { alive: true, stats: { cellsMoved: 11 } }), [], {}),
    ).toBe(false);
  });

  it('Экономист — победа с не более чем 9 сыгранными картами', () => {
    expect(
      check('economist', entry('a', { alive: true, stats: { cardsPlayed: 9 } }), [], {}),
    ).toBe(true);
    expect(
      check('economist', entry('a', { alive: true, stats: { cardsPlayed: 10 } }), [], {}),
    ).toBe(false);
  });

  it('На волоске — победитель с здоровьем меньше 3', () => {
    expect(check('on_a_razor_edge', entry('a', { hp: 2 }), [], {})).toBe(true);
    expect(check('on_a_razor_edge', entry('a', { hp: 3 }), [], {})).toBe(false);
  });

  it('Без страховки — победа без карт защиты', () => {
    expect(
      check('no_defense', entry('a', { alive: true, stats: { cardsPlayedDefense: 0 } }), [], {}),
    ).toBe(true);
    expect(
      check('no_defense', entry('a', { alive: true, stats: { cardsPlayedDefense: 1 } }), [], {}),
    ).toBe(false);
  });

  it('Хирург — 5 и более атак без проигранных', () => {
    expect(
      check(
        'surgeon',
        entry('a', { stats: { combatsAsAttacker: 5, combatsLostAsAttacker: 0 } }),
        [],
        {},
      ),
    ).toBe(true);
    expect(
      check(
        'surgeon',
        entry('a', { stats: { combatsAsAttacker: 4, combatsLostAsAttacker: 0 } }),
        [],
        {},
      ),
    ).toBe(false);
    expect(
      check(
        'surgeon',
        entry('a', { stats: { combatsAsAttacker: 5, combatsLostAsAttacker: 1 } }),
        [],
        {},
      ),
    ).toBe(false);
  });

  it('Могильщик — 6 и более сброшенных карт', () => {
    expect(check('gravedigger', entry('a', { stats: { cardsDiscarded: 6 } }), [], {})).toBe(true);
    expect(check('gravedigger', entry('a', { stats: { cardsDiscarded: 5 } }), [], {})).toBe(false);
  });

  it('Снайпер — 13 и более урона с дистанции', () => {
    expect(
      check('sniper', entry('a', { alive: true, stats: { rangedDamageDealt: 13 } }), [], {}),
    ).toBe(true);
    expect(
      check('sniper', entry('a', { alive: true, stats: { rangedDamageDealt: 12 } }), [], {}),
    ).toBe(false);
  });

  it('Путешественник — восемь разных земель', () => {
    expect(
      check(
        'traveler',
        entry('a', { alive: true, visitedTerrains: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] }),
        [],
        {},
      ),
    ).toBe(true);
    expect(
      check(
        'traveler',
        entry('a', { alive: true, visitedTerrains: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }),
        [],
        {},
      ),
    ).toBe(false);
  });
});
