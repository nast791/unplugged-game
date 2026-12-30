import { describe, expect, it } from 'vitest';
import { rivalHandSize } from '../../../bot/play/features.js';
import { createMetrics, summarizeMetrics } from '../../../bot/play/metrics.js';
import { leafScore } from '../../../bot/play/search.js';
import { createState } from '../../fixtures/state.js';

/** Четверо мест: 0 и 2 — команда A, 1 и 3 — команда B. */
const teamState = () => {
  const state = createState({
    settings: { format: 'teams_2v2', mode: 'teams' },
  });
  const [left, right] = state.players;
  state.players = [
    { ...structuredClone(left), id: '0', order: 1, team: 'A' },
    { ...structuredClone(right), id: '1', order: 2, team: 'B' },
    { ...structuredClone(left), id: '2', order: 3, team: 'A' },
    { ...structuredClone(right), id: '3', order: 4, team: 'B' },
  ];
  return state;
};

describe('командная игра в боте', () => {
  it('победа союзника — победа смотрящего, а победа чужой команды — поражение', () => {
    const won = teamState();
    won.hook = 'gameEnd';
    won.winner = '2';
    expect(leafScore(won, '0')).toBe(1);

    const lost = teamState();
    lost.hook = 'gameEnd';
    lost.winner = '1';
    expect(leafScore(lost, '0')).toBe(-1);
  });

  it('здоровье союзника повышает оценку, а здоровье врага — понижает', () => {
    const score = change => {
      const state = teamState();
      // выравниваем стороны, чтобы оценка не упёрлась в clamp
      for (const player of state.players) {
        player.fighters = player.fighters.filter(fighter => fighter.type === 'hero');
      }
      change?.(state);
      return leafScore(state, '0');
    };
    const base = score();
    const allyHurt = score(state => {
      state.players.find(player => player.id === '2').fighters[0].currentHp = 2;
    });
    const foeHurt = score(state => {
      state.players.find(player => player.id === '1').fighters[0].currentHp = 2;
    });

    expect(allyHurt).toBeLessThan(base);
    expect(foeHurt).toBeGreaterThan(base);
  });

  it('чужая рука для признака — только рука врагов, не союзника', () => {
    const state = teamState();
    expect(rivalHandSize(state, '0')).toBe(
      state.players.find(player => player.id === '1').hand.cards.length +
        state.players.find(player => player.id === '3').hand.cards.length,
    );
  });

  it('победа команды в метриках засчитывается обоим её героям', () => {
    const state = teamState();
    state.hook = 'gameEnd';
    state.winner = '0';
    const stats = summarizeMetrics([
      { status: 'finished', state, steps: 10, metrics: createMetrics() },
    ]);

    expect(stats.heroes['0'].wins).toBe(1);
    expect(stats.heroes['2'].wins).toBe(1);
    expect(stats.heroes['1'].wins).toBe(0);
    expect(stats.heroes['3'].wins).toBe(0);
  });
});
