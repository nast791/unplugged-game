import { describe, expect, it } from 'vitest';
import { SET_HEALTH } from '#shared/actions/health.js';
import { REVIVE_FIGHTER } from '#shared/actions/revive.js';
import { SET_RESIGNED } from '#shared/actions/base.js';
import { finishedSides } from '#shared/facts/players.js';
import { badgeGroups } from '#shared/helpers/badges.js';
import {
  matchAchievements,
  matchBadges,
  matchResults,
  resultMoodOf,
} from '#shared/helpers/results.js';
import { createState, PHASES, player } from '../../fixtures/state.js';

const heroOf = (state, playerId) =>
  [...player(state, playerId).fighters, ...(player(state, playerId).lost ?? [])].find(
    fighter => fighter.type === 'hero',
  );

const statsOf = (state, playerId) => player(state, playerId).stats;

describe('счётчики партии (SET_HEALTH)', () => {
  it('урон пишется обоим: кто нанёс и кто получил', () => {
    const state = createState({ phase: PHASES.turn });
    SET_HEALTH(state, { fighterId: 'beta', delta: -4, playerId: '0' });

    expect(statsOf(state, '0').damageDealt).toBe(4);
    expect(statsOf(state, '1').damageTaken).toBe(4);
    expect(statsOf(state, '1').damageDealt).toBe(0);
  });

  it('урон сверх здоровья считается только снятым: остаток не уходит в минус', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '1').fighters[0].currentHp = 3;
    SET_HEALTH(state, { fighterId: 'beta', delta: -10, playerId: '0' });

    expect(statsOf(state, '0').damageDealt).toBe(3);
    expect(statsOf(state, '1').damageTaken).toBe(3);
  });

  it('лечение уроном не считается', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '1').fighters[0].currentHp = 5;
    SET_HEALTH(state, { fighterId: 'beta', delta: 3, playerId: '1' });

    expect(player(state, '0').stats?.damageDealt ?? 0).toBe(0);
    expect(player(state, '1').stats?.damageTaken ?? 0).toBe(0);
  });

  it('первый чистый урон запоминает автора и раунд, повторный их не переписывает', () => {
    const state = createState({ phase: PHASES.turn });
    state.round = 3;
    SET_HEALTH(state, { fighterId: 'beta', delta: -3, playerId: '0' });
    SET_HEALTH(state, { fighterId: 'alpha', delta: -2, playerId: '1' });
    SET_HEALTH(state, { fighterId: 'alpha', delta: -1, playerId: '1' });

    expect(state.firstDamageBy).toBe('0');
    expect(statsOf(state, '1').firstDamageRound).toBe(3);
    expect(statsOf(state, '0').firstDamageRound).toBe(3);
  });

  it('убийство героя: павший получает номер выбывания, убийца — счёт', () => {
    const state = createState({ phase: PHASES.turn });
    state.round = 4;
    player(state, '1').fighters[0].currentHp = 2;
    SET_HEALTH(state, { fighterId: 'beta', delta: -5, playerId: '0' });

    const fallen = heroOf(state, '1');
    expect(fallen.outSeq).toBe(1);
    expect(fallen.diedRound).toBe(4);
    expect(fallen.diedBy).toBe('0');
    expect(statsOf(state, '0').heroKills).toBe(1);
    expect(statsOf(state, '0').kills).toBe(1);
  });

  it('свита гибнет вместе с героем: каждый боец получает свой номер выбывания', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '0').fighters.find(fighter => fighter.id === 'alpha').currentHp = 1;
    SET_HEALTH(state, { fighterId: 'alpha', delta: -5, playerId: '1' });

    const lost = player(state, '0').lost ?? [];
    expect(lost.map(entry => entry.id)).toEqual(['alpha', 'pawn']);
    expect(lost.map(entry => entry.outSeq)).toEqual([1, 2]);
    // в счёт убийцы идут обе фигуры, а героев среди них один
    expect(statsOf(state, '1').kills).toBe(2);
    expect(statsOf(state, '1').heroKills).toBe(1);
  });

  it('свой добитый дух не идёт в счёт вражеских убийств', () => {
    const state = createState({ phase: PHASES.turn });
    const pawn = player(state, '0').fighters.find(fighter => fighter.id === 'pawn');
    pawn.currentHp = 1;

    SET_HEALTH(state, { fighterId: 'pawn', delta: -5, playerId: '0' });

    expect(statsOf(state, '0')?.kills ?? 0).toBe(0);
    expect(statsOf(state, '0')?.heroKills ?? 0).toBe(0);
    expect(player(state, '0').killedFighterKeys ?? []).toEqual([]);

    // тот же боец после возврата, добитый врагом, — вот это убийство
    REVIVE_FIGHTER(state, { playerId: '0', group: 'pawn', cellId: 9 });
    player(state, '0').fighters.find(fighter => fighter.id === 'pawn').currentHp = 1;
    SET_HEALTH(state, { fighterId: 'pawn', delta: -5, playerId: '1' });

    expect(statsOf(state, '1').kills).toBe(1);
  });

  it('в командной игре добитый союзник не считается врагом', () => {
    const state = createState({ phase: PHASES.turn });
    state.settings = { format: 'teams_2v2', mode: 'teams' };
    player(state, '0').team = 'A';
    player(state, '1').team = 'A';
    player(state, '1').fighters[0].currentHp = 1;
    SET_HEALTH(state, { fighterId: 'beta', delta: -5, playerId: '0' });

    expect(statsOf(state, '0')?.kills ?? 0).toBe(0);
    expect(statsOf(state, '0')?.heroKills ?? 0).toBe(0);
  });

  it('возврат героя после гибели не делает из него две убитые головы', () => {
    const state = createState({ phase: PHASES.turn, settings: { format: 'ffa' } });
    SET_HEALTH(state, { fighterId: 'beta', delta: -20, playerId: '0' });
    REVIVE_FIGHTER(state, { playerId: '1', group: 'beta', cellId: 10 });
    SET_HEALTH(state, { fighterId: 'beta', delta: -20, playerId: '0' });

    expect(statsOf(state, '0').kills).toBe(1);
    expect(statsOf(state, '0').heroKills).toBe(1);
    const ids = badgeGroups(matchResults(state))
      .get('0')
      .map(badge => badge.id);
    expect(ids).not.toContain('headhunter');
  });
});

describe('счётчики партии (сдача)', () => {
  it('причина сдачи и номер выбывания остаются в состоянии', () => {
    const state = createState({ phase: PHASES.turn });
    SET_RESIGNED(state, { playerId: '1', reason: 'timeout' });

    expect(player(state, '1').resignReason).toBe('timeout');
    expect(player(state, '1').outSeq).toBe(1);
    expect(player(state, '1').resigned).toBe(true);
  });

  it('сдавшийся до расстановки: герой остаётся в сводке по heroId, а не прочерком', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '1').heroId = 'beta';
    SET_RESIGNED(state, { playerId: '1', reason: 'menu' });

    const loser = matchResults(state).players.find(entry => entry.playerId === '1');
    expect(loser.resigned).toBe(true);
    // фигур на поле нет, но паспорт героя остался: имя и арт клиент достаёт из пака по heroId
    expect(loser.heroId).toBe('beta');
    expect(loser.hp).toBe(0);
  });
});

describe('правило победителя, когда живых не осталось', () => {
  it('победа за тем, кто выбыл последним', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '1').fighters[0].currentHp = 1;
    player(state, '0').fighters.find(fighter => fighter.id === 'alpha').currentHp = 1;
    player(state, '0').fighters.find(fighter => fighter.id === 'pawn').currentHp = 1;

    // сначала гибнет герой второго места, потом первый — первым выбывшим победа не достаётся
    SET_HEALTH(state, { fighterId: 'beta', delta: -5, playerId: '0' });
    SET_HEALTH(state, { fighterId: 'alpha', delta: -5, playerId: '1' });

    expect(finishedSides(state)).toEqual({ finished: true, winner: '0' });
  });

  it('если смертей не было, побеждает сдавшийся последним', () => {
    const state = createState({ phase: PHASES.turn });
    SET_RESIGNED(state, { playerId: '1', reason: 'menu' });
    SET_RESIGNED(state, { playerId: '0', reason: 'menu' });

    expect(finishedSides(state)).toEqual({ finished: true, winner: '0' });
  });

  it('пока жив хоть один герой, победа достаётся живому, а не последнему выбывшему', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '1').fighters[0].currentHp = 1;
    SET_HEALTH(state, { fighterId: 'beta', delta: -5, playerId: '0' });

    expect(finishedSides(state)).toEqual({ finished: true, winner: '0' });
  });
});

describe('сводка партии (matchResults)', () => {
  it('отдаёт победителя, порядок выбывания и цифры по героям', () => {
    const state = createState({ phase: PHASES.gameEnd });
    state.round = 6;
    state.winner = '0';
    state.settings = { mode: 'battle' };
    player(state, '1').fighters[0].currentHp = 1;
    SET_HEALTH(state, { fighterId: 'beta', delta: -5, playerId: '0' });

    const results = matchResults(state);
    const winner = results.players.find(entry => entry.playerId === '0');
    const loser = results.players.find(entry => entry.playerId === '1');

    expect(results.winner).toBe('0');
    expect(results.finished).toBe(true);
    expect(results.round).toBe(6);
    expect(results.mode).toBe('battle');
    expect(results.cells).toBe(3);
    expect(results.lastOut).toBe('1');

    expect(winner.heroName).toBe('Alpha');
    expect(winner.alive).toBe(true);
    // у Beta было 1 hp, удар на 5 снял одно здоровье — урон сверх остатка не считается
    expect(winner.stats.damageDealt).toBe(1);
    expect(winner.stats.heroKills).toBe(1);

    expect(loser.alive).toBe(false);
    expect(loser.hp).toBe(0);
    expect(loser.diedRound).toBe(6);
    expect(loser.diedBy).toBe('0');
    expect(loser.stats.damageTaken).toBe(1);
    expect(loser.outSeq).toBe(1);
  });

  it('всего карт — колода, рука, сброс и уничтоженные', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '0').destroyed = { visibility: [], cards: [{ id: 'gone' }] };

    const entry = matchResults(state).players.find(item => item.playerId === '0');
    expect(entry.cardsTotal).toBe(6);
    expect(entry.destroyedCount).toBe(1);
  });

  it('ничья порядка: у тех, кто ещё в партии, номер выбывания нулевой', () => {
    const state = createState({ phase: PHASES.turn });

    const results = matchResults(state);
    expect(results.finished).toBe(false);
    expect(results.players.every(entry => entry.outSeq === 0)).toBe(true);
    expect(results.players.every(entry => entry.alive)).toBe(true);
  });

  it('в 2 на 2 победа стороны возможна при обоих живых героях победившей команды', () => {
    const state = createState({ phase: PHASES.turn });
    state.settings = { format: 'teams_2v2', mode: 'teams' };
    state.winner = '0';
    player(state, '0').team = 'A';
    player(state, '1').team = 'A';

    const results = matchResults(state);
    expect(results.format).toBe('teams_2v2');
    expect(results.finished).toBe(true);
  });
});

describe('лучшая карта (bestCard)', () => {
  it('выбирает карту с наибольшим уроном', () => {
    const state = createState({ phase: PHASES.turn });
    SET_HEALTH(state, {
      fighterId: 'beta',
      delta: -3,
      playerId: '0',
      playedCard: { id: 'fx', title: 'Fx', type: 'effect' },
    });
    SET_HEALTH(state, {
      fighterId: 'beta',
      delta: -2,
      playerId: '0',
      playedCard: { id: 'atk', title: 'Atk', type: 'attack' },
    });

    const result = matchResults(state).players.find(entry => entry.playerId === '0');
    expect(result.bestCard).toMatchObject({
      id: 'fx',
      title: 'Fx',
      type: 'effect',
      value: 3,
      kind: 'damage',
    });
  });

  it('карта, спасшая от летального удара, показывается как спасение', () => {
    const state = createState({ phase: PHASES.turn });
    player(state, '0').cardStats = {
      shield: { id: 'shield', title: 'Shield', type: 'defense', damage: 0, save: 4 },
    };

    const result = matchResults(state).players.find(entry => entry.playerId === '0');
    expect(result.bestCard).toMatchObject({
      id: 'shield',
      title: 'Shield',
      type: 'defense',
      value: 4,
      kind: 'save',
    });
  });
});

describe('достижения партии (matchAchievements)', () => {
  it('отдаёт не больше трёх бейджей и сортирует их по приоритету', () => {
    const achievements = matchAchievements({
      finished: true,
      winner: 'a',
      format: 'ffa',
      round: 6,
      firstDamageBy: 'a',
      players: [
        {
          playerId: 'a',
          alive: true,
          hp: 2,
          handLeft: 0,
          outSeq: 0,
          diedBy: null,
          stats: {
            firstDamageRound: 1,
            damageTaken: 0,
            maxHit: 7,
            cardsPlayedAttack: 1,
            cardsPlayedDefense: 1,
            cardsPlayedHybrid: 1,
            cardsPlayedEffect: 1,
          },
        },
        { playerId: 'b', alive: false, hp: 0, outSeq: 1, diedBy: 'a', stats: {} },
      ],
    });

    expect(achievements.a).toHaveLength(3);
    expect(achievements.a.map(entry => entry.id)).toEqual([
      'unscathed_win',
      'empty_hand_win',
      'hammer_of_fate',
    ]);
    expect(achievements.a[0]).toMatchObject({
      id: 'unscathed_win',
      priority: 7,
    });
    expect(achievements.b).toEqual([]);
  });
});

describe('бейджи партии (matchBadges)', () => {
  it('выдаёт до двух id по приоритету и не добавляет участника без повода', () => {
    const badges = matchBadges({
      finished: true,
      winner: 'a',
      format: 'ffa',
      round: 6,
      firstDamageBy: 'a',
      players: [
        {
          playerId: 'a',
          alive: true,
          hp: 2,
          outSeq: 0,
          diedBy: null,
          stats: {
            firstDamageRound: 1,
            damageTaken: 5,
            maxHit: 7,
            cardsPlayed: 10,
            cardsPlayedAttack: 1,
            cardsPlayedDefense: 1,
            cardsPlayedEffect: 1,
            cellsMoved: 20,
          },
        },
        {
          playerId: 'b',
          alive: false,
          hp: 0,
          outSeq: 1,
          diedBy: 'a',
          stats: { firstDamageRound: 1, damageTaken: 0 },
        },
      ],
    });

    expect(badges.a).toEqual(['hammer_of_fate', 'on_a_razor_edge']);
    expect(badges.a.length).toBeLessThanOrEqual(2);
    expect(badges.b).toEqual([]);
  });

  it('уважает формат партии: FFA-бейджи не выдаются в командной игре', () => {
    const badges = matchBadges({
      finished: true,
      winner: 'a',
      format: 'teams_2v2',
      players: [
        { playerId: 'a', alive: true, team: 'A', stats: { heroKills: 2 } },
        { playerId: 'b', alive: false, team: 'A', stats: {} },
        { playerId: 'c', alive: false, team: 'B', stats: {} },
        { playerId: 'd', alive: false, team: 'B', stats: {} },
      ],
    });

    expect(badges.a).not.toContain('headhunter');
  });
});

describe('места в командной игре (2×2)', () => {
  /**
   * Четверо мест: 0 и 2 — команда A (порядок хода 1 и 3), 1 и 3 — команда B (2 и 4).
   * `alive` — у кого жив герой; у остальных герой с нулём здоровья.
   */
  const teamState = ({ alive = ['0', '2'], winner = '0' } = {}) => {
    const state = createState({
      phase: PHASES.turn,
      settings: { format: 'teams_2v2', mode: 'teams' },
    });
    const template = state.players[0];
    const seats = [
      ['0', 1, 'A'],
      ['1', 2, 'B'],
      ['2', 3, 'A'],
      ['3', 4, 'B'],
    ];
    state.players = seats.map(([id, order, team]) => {
      const next = structuredClone(template);
      next.id = id;
      next.order = order;
      next.team = team;
      next.fighters = next.fighters
        .filter(fighter => fighter.type === 'hero')
        .map(fighter => ({
          ...fighter,
          id: `${id}-hero`,
          name: `Hero ${id}`,
          currentHp: alive.includes(id) ? 10 : 0,
        }));
      return next;
    });
    state.winner = winner;
    return state;
  };

  it('оба игрока победившей команды получают 1-е место, оба проигравшей — 2-е', () => {
    const results = matchResults(teamState());
    const places = Object.fromEntries(
      results.players.map(entry => [entry.playerId, entry.place]),
    );

    expect(places).toEqual({ '0': 1, '1': 2, '2': 1, '3': 2 });
  });

  it('внутри команды живой выше выбывшего, и победа засчитывается обоим', () => {
    const results = matchResults(teamState({ alive: ['2'], winner: '2' }));

    expect(results.players.map(entry => entry.playerId)).toEqual(['2', '0', '1', '3']);
    expect(resultMoodOf(results, results.players.find(entry => entry.playerId === '0'))).toBe(
      'victory',
    );
    expect(resultMoodOf(results, results.players.find(entry => entry.playerId === '1'))).toBe(
      'defeat',
    );
  });

  it('если живы оба, порядок внутри команды — по тому, кто первый ходил', () => {
    const results = matchResults(teamState());

    expect(results.players.map(entry => entry.playerId)).toEqual(['0', '2', '1', '3']);
  });
});

describe('настроение героя в окне итогов', () => {
  it('в оконченной партии победитель — victory, остальные — defeat', () => {
    const results = { finished: true, winner: 'eva' };

    expect(resultMoodOf(results, { playerId: 'eva' })).toBe('victory');
    expect(resultMoodOf(results, { playerId: 'anubis' })).toBe('defeat');
  });

  it('в идущей партии открытые вкладки — только выбывшие, им defeat', () => {
    const results = { finished: false, winner: null };

    expect(resultMoodOf(results, { playerId: 'eva', alive: false })).toBe('defeat');
  });
});
