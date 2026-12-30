import { describe, expect, it } from 'vitest';
import { runFact } from '#shared/core.js';
import { attackCandidates, attackTargets } from '#shared/helpers/combat.js';
import { createState, hand, player } from '../../fixtures/state.js';

/** Двое мест в команде A: alpha и beta стоят рядом (8—9), помощник ушёл на 10. */
const teamState = (teamB = false) => {
  const state = createState({ settings: { format: 'teams_2v2', mode: 'teams' } });
  state.players[0].team = 'A';
  state.players[1].team = teamB ? 'B' : 'A';
  player(state, '0').fighters.find(fighter => fighter.id === 'pawn').currentPosition = 10;
  player(state, '1').fighters[0].currentPosition = 9;
  return state;
};

describe('командная игра: союзник — не цель', () => {
  it('атака не находит цель в союзнике, а в другой команде — находит', () => {
    const ally = teamState();
    expect(attackTargets(ally, '0', 'alpha')).toEqual([]);
    const allyCard = hand(player(ally, '0')).find(card => card.id === 'atk');
    expect(attackCandidates(ally, '0', allyCard)).toEqual([]);

    const enemy = teamState(true);
    expect(attackTargets(enemy, '0', 'alpha').map(entry => entry.fighterId)).toEqual(['beta']);
    const enemyCard = hand(player(enemy, '0')).find(card => card.id === 'atk');
    expect(attackCandidates(enemy, '0', enemyCard).map(entry => entry.fighterId)).toEqual(['alpha']);
  });

  it('PLAYERS { side: "opponent" } в команде — только чужая команда, не союзник', () => {
    expect(runFact(teamState(), 'PLAYERS', { side: 'opponent' }, { playerId: '0' }).value).toEqual(
      [],
    );
    expect(
      runFact(teamState(true), 'PLAYERS', { side: 'opponent' }, { playerId: '0' }).value.map(
        entry => entry.playerId,
      ),
    ).toEqual(['1']);
  });
});
