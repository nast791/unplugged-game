import { describe, expect, it } from 'vitest';
import { CLEAR_STATUSES } from '#shared/actions/status.js';
import { SET_STATUS } from '#shared/actions/status.js';
import { hasStatus } from '#shared/constants/statuses.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * CLEAR_STATUSES — снять с бойца **все отрицательные** статусы разом («удалите все отрицательные
 * статусы со своего бойца»). Что считается отрицательным, решает реестр статусов, а не карта:
 * положительные статусы (появятся позже) действие не трогает.
 */
describe('CLEAR_STATUSES', () => {
  const fighterOf = (state, id = 'alpha') =>
    player(state, '0').fighters.find(entry => entry.id === id);

  it('снимает все отрицательные статусы бойца', () => {
    const state = createState();
    SET_STATUS(state, { fighterIds: ['alpha'], status: 'frozen' });
    SET_STATUS(state, { fighterIds: ['alpha'], status: 'blinded' });

    CLEAR_STATUSES(state, { fighterIds: ['alpha'] });

    expect(hasStatus(fighterOf(state), 'frozen')).toBe(false);
    expect(hasStatus(fighterOf(state), 'blinded')).toBe(false);
    expect(fighterOf(state).statuses).toBeUndefined();
  });

  it('положительные и чужие записи не трогает', () => {
    const state = createState();
    SET_STATUS(state, { fighterIds: ['alpha'], status: 'frozen' });
    // будущий «положительный» статус: в реестре правил его нет, но снимать его действие не должно
    fighterOf(state).statuses.lucky = { until: 'turnEnd' };

    CLEAR_STATUSES(state, { fighterIds: ['alpha'] });

    expect(fighterOf(state).statuses).toEqual({ lucky: { until: 'turnEnd' } });
  });

  it('снимает статус и со второго бойца списком, и объектом факта', () => {
    const state = createState();
    SET_STATUS(state, { fighterIds: ['alpha', 'pawn'], status: 'frozen' });

    CLEAR_STATUSES(state, { fighterIds: [{ fighterId: 'alpha' }, 'pawn'] });

    expect(hasStatus(fighterOf(state, 'alpha'), 'frozen')).toBe(false);
    expect(hasStatus(fighterOf(state, 'pawn'), 'frozen')).toBe(false);
  });

  it('чистит и старое прямое поле статуса', () => {
    const state = createState();
    fighterOf(state).frozen = true;

    CLEAR_STATUSES(state, { fighterIds: ['alpha'] });

    expect(fighterOf(state).frozen).toBeUndefined();
  });

  it('бойца без статусов пропускает без ошибки, отсутствующего — нет', () => {
    const state = createState();
    expect(() => CLEAR_STATUSES(state, { fighterIds: ['alpha'] })).not.toThrow();
    expect(() => CLEAR_STATUSES(state, { fighterIds: ['nope'] })).toThrow(/не найден/);
  });
});
