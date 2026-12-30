import { describe, expect, it } from 'vitest';
import { playTeam } from '../../bot/play/team.js';

const TEAM_A = ['anubis', 'dorothy'];
const TEAM_B = ['eva', 'ifrit'];

const sidesOf = report => ({
  A: report.state.players
    .filter(player => player.team === 'A')
    .map(player => String(player.heroId ?? player.id))
    .sort(),
  B: report.state.players
    .filter(player => player.team === 'B')
    .map(player => String(player.heroId ?? player.id))
    .sort(),
});

describe('командная партия бота 2×2', () => {
  it('доигрывается до конца, а победитель — участник одной из команд', () => {
    const report = playTeam({
      seed: 1,
      teamA: TEAM_A,
      teamB: TEAM_B,
      policy: 'random',
      maxSteps: 3000,
    });

    expect(report.status, report.detail ?? '').toBe('finished');
    expect(report.state.settings.format).toBe('teams_2v2');
    expect(new Set(report.state.players.map(player => player.team))).toEqual(new Set(['A', 'B']));
    expect(report.state.players.some(player => String(player.id) === String(report.state.winner))).toBe(
      true,
    );
  });

  it('чётный сид меняет стороны составов, не меняя сами составы', () => {
    const even = playTeam({
      seed: 2,
      teamA: TEAM_A,
      teamB: TEAM_B,
      policy: 'random',
      maxSteps: 3000,
    });
    const sides = sidesOf(even);

    expect(sides.A).toEqual([...TEAM_B].sort());
    expect(sides.B).toEqual([...TEAM_A].sort());
  });
});
