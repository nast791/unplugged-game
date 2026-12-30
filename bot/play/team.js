import { runAction } from '#shared/publicApi.js';
import { createGame } from '../../server/create.js';
import { load, remove } from '../../server/party.js';
import { actionsFor, actorOf, pickWeighted } from './decide.js';
import { invariantViolation, signature } from './duel.js';
import { createMetrics, noteAction, noteTransition, snapshotHp } from './metrics.js';

/**
 * Партия 2×2 глазами бота: четыре места, две команды по два героя, тот же `runAction` и те же
 * политики, что у дуэли (`bot/play/duel.js`). Замер командных винрейтов идёт этим прогоном.
 *
 * Сиды чётные/нечётные меняют стороны команд, чтобы первое место не доставалось одной и той же
 * паре: состав команды от этого не меняется, меняется только сторона A/B (A ходит первой).
 * Политика `policy` — у команды A из `teamA`, `policyB` (если задана) — у команды B из `teamB`.
 */
export const DEFAULT_TEAM_MAX_STEPS = 8000;

/** Слоты 2×2: места 1–2 — команда A, 3–4 — B; сервер перемежает ход A, B, A, B. */
export const teamSlots = (teamA, teamB, { swap = false, control = 'human' } = {}) => {
  const first = swap ? teamB : teamA;
  const second = swap ? teamA : teamB;
  return [
    { heroId: first[0], team: 'A', order: 1, control },
    { heroId: first[1], team: 'A', order: 2, control },
    { heroId: second[0], team: 'B', order: 3, control },
    { heroId: second[1], team: 'B', order: 4, control },
  ];
};

export const createTeamGame = (
  seed,
  testId,
  { teamA = ['anubis', 'dorothy'], teamB = ['eva', 'ifrit'], mapId = 'generated' } = {},
) => {
  createGame(
    {
      mapId,
      mode: 'teams',
      heroes: teamSlots(teamA, teamB, { swap: (Number(seed) || 1) % 2 === 0 }),
    },
    { testId, testSeed: seed },
  );
  return load(testId);
};

export const playTeam = ({
  seed = 1,
  teamA = ['anubis', 'dorothy'],
  teamB = ['eva', 'ifrit'],
  mapId = 'generated',
  policy = 'random',
  policyB = null,
  maxSteps = DEFAULT_TEAM_MAX_STEPS,
  timeLimitMs = 0,
  onStep = null,
} = {}) => {
  const limit =
    Number.isFinite(Number(maxSteps)) && Number(maxSteps) > 0
      ? Number(maxSteps)
      : DEFAULT_TEAM_MAX_STEPS;
  const id = `team_${seed}_${teamA.join('_')}_${teamB.join('_')}`;
  const startedAt = Date.now();
  const log = [];
  const metrics = createMetrics();
  const rng = { value: (Number(seed) || 1) >>> 0 };
  const style = ((Number(seed) || 1) % 4) + 1;
  const skipAllowed = (Number(seed) || 1) % 5 === 0;
  let state = createTeamGame(seed, id, { teamA, teamB, mapId });
  let previous = signature(state);

  const report = (status, steps, extra = {}) => ({
    status,
    seed,
    steps,
    log,
    state,
    metrics,
    teamA,
    teamB,
    ...extra,
  });

  try {
    for (let step = 0; step < limit; step += 1) {
      if (Number(timeLimitMs) > 0 && Date.now() - startedAt > Number(timeLimitMs)) {
        return report('timeout', step, { detail: `лимит партии ${timeLimitMs} мс` });
      }
      if (state.hook === 'gameEnd') {
        if (state.winner == null) {
          return report('invalid', step, {
            detail: 'партия закончилась без победителя (ничьих быть не должно)',
          });
        }
        return report('finished', step);
      }

      const broken = invariantViolation(state);
      if (broken) return report('invalid', step, { detail: broken });

      const playerId = actorOf(state);
      if (playerId == null) {
        return report('deadlock', step, { detail: 'не нашёлся игрок, который действует' });
      }

      const options = actionsFor(state, playerId, {
        policy: policyB != null && teamB.includes(String(playerId)) ? policyB : policy,
        style,
        skipAllowed,
      });
      if (options.length === 0) {
        return report('deadlock', step, {
          detail: `нет легальных действий у ${playerId} (hook ${state.hook})`,
        });
      }

      const action = pickWeighted(rng, options);
      const payload = { ...action, playerId };
      if (onStep) {
        const stopped = onStep({ step, state, playerId, payload, options });
        if (stopped) return report('stopped', step, { detail: String(stopped) });
      }
      noteAction(metrics, state, payload);
      const before = snapshotHp(state);

      let next;
      try {
        next = runAction(state, payload);
      } catch (error) {
        return report('crash', step, {
          action: payload,
          detail: error instanceof Error ? error.message : String(error),
        });
      }
      const current = signature(next);
      if (current === previous) {
        return report('noop', step, {
          action: payload,
          detail: 'действие не изменило состояние',
        });
      }
      noteTransition(metrics, before, next, step);
      previous = current;
      log.push(payload);
      state = next;
    }
  } finally {
    remove(id);
  }

  return report('stuck', limit, { detail: `партия не завершилась за ${limit} шагов` });
};
