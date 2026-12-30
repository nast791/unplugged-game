import { isEnemyPlayer } from '#shared/helpers/base.js';

/** Чужие игроки: в FFA — все, кроме своего, в команде — только чужая команда. */
export const enemyPlayersOf = (state, playerId) =>
  (state?.players ?? []).filter(player => isEnemyPlayer(state, playerId, player));

/** Своя сторона: сам игрок и его союзники (в FFA — только он). */
export const teamPlayersOf = (state, playerId) => {
  const players = state?.players ?? [];
  const me = players.find(player => String(player.id) === String(playerId)) ?? null;
  if (me == null) return [];
  return players.filter(
    player =>
      String(player.id) === String(playerId) ||
      (me.team != null && player.team != null && String(me.team) === String(player.team)),
  );
};

/** Партия окончена победой моей стороны (в команде победа союзника — общая). */
export const teamWon = (state, playerId) =>
  teamPlayersOf(state, playerId).some(player => String(player.id) === String(state?.winner));
