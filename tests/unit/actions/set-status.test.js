import { describe, expect, it } from 'vitest';
import { SET_STATUS } from '#shared/actions/status.js';
import { hasStatus } from '#shared/constants/statuses.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * SET_STATUS — статус бойца и срок его жизни. Срок хранится на экземпляре (`fighter.statuses[id].until`),
 * потому что один и тот же «заморожен» живёт по-разному: «Оцепенение» ставит его в тот же ход, который
 * и заканчивает, а заклинание «до конца следующего хода наложившего» должно пережить конец своего хода.
 * Для `sourceTurnEnd` запоминаются кто наложил (`by`) и номер хода (`atTurn`) — без них статус снялся бы
 * тем же ходом.
 */
describe('SET_STATUS', () => {
  const fighterOf = (state, id = 'alpha') =>
    player(state, '0').fighters.find(entry => entry.id === id);

  it('ставит статус со сроком по умолчанию и читается фактом', () => {
    const state = createState();

    SET_STATUS(state, { playerId: '0', fighterIds: ['alpha'], status: 'frozen', value: true });

    expect(hasStatus(fighterOf(state), 'frozen')).toBe(true);
    expect(fighterOf(state).statuses.frozen).toEqual({ until: 'turnEnd' });
  });

  it('`value: false` снимает статус и чистит пустой список статусов', () => {
    const state = createState();
    SET_STATUS(state, { fighterIds: ['alpha'], status: 'frozen', value: true });

    SET_STATUS(state, { fighterIds: ['alpha'], status: 'frozen', value: false });

    expect(hasStatus(fighterOf(state), 'frozen')).toBe(false);
    expect(fighterOf(state).statuses).toBeUndefined();
  });

  it('`sourceTurnEnd` запоминает наложившего и номер хода', () => {
    const state = createState();
    state.turn.index = 4;

    SET_STATUS(state, {
      playerId: '1',
      fighterIds: ['alpha'],
      status: 'blinded',
      until: 'sourceTurnEnd',
    });

    expect(fighterOf(state).statuses.blinded).toEqual({
      until: 'sourceTurnEnd',
      by: '1',
      atTurn: 4,
    });
  });

  it('у разыгранной карты владелец эффекта важнее «кто сейчас кликает»', () => {
    const state = createState();
    state.effect = { playerId: '1', openedTurn: 2 };

    SET_STATUS(state, {
      playerId: '0',
      fighterIds: ['alpha'],
      status: 'blinded',
      until: 'sourceTurnEnd',
    });

    expect(fighterOf(state).statuses.blinded).toMatchObject({ by: '1', atTurn: 2 });
  });

  it('второй статус не затирает первый', () => {
    const state = createState();

    SET_STATUS(state, { fighterIds: ['alpha'], status: 'frozen' });
    SET_STATUS(state, { fighterIds: ['alpha'], status: 'blinded' });

    expect(Object.keys(fighterOf(state).statuses).sort()).toEqual(['blinded', 'frozen']);
  });

  it('считает наложенные и полученные статусы', () => {
    const state = createState();

    SET_STATUS(state, { playerId: '0', fighterIds: ['beta'], status: 'frozen' });
    SET_STATUS(state, { playerId: '1', fighterIds: ['alpha'], status: 'blinded' });

    expect(player(state, '0').statusesApplied).toEqual({ frozen: 1 });
    expect(player(state, '1').statusesReceived).toEqual({ frozen: 1 });
    expect(player(state, '1').statusesApplied).toEqual({ blinded: 1 });
    expect(player(state, '0').statusesReceived).toEqual({ blinded: 1 });
  });

  it('бьёт список бойцов и объекты факта FIGHTERS', () => {
    const state = createState();

    SET_STATUS(state, {
      fighterIds: [{ fighterId: 'alpha' }, 'pawn'],
      status: 'frozen',
    });

    expect(hasStatus(fighterOf(state, 'alpha'), 'frozen')).toBe(true);
    expect(hasStatus(fighterOf(state, 'pawn'), 'frozen')).toBe(true);
  });

  it('старое прямое поле статуса убирается при постановке', () => {
    const state = createState();
    fighterOf(state).frozen = true;

    SET_STATUS(state, { fighterIds: ['alpha'], status: 'frozen' });

    expect(fighterOf(state).frozen).toBeUndefined();
    expect(fighterOf(state).statuses.frozen).toBeTruthy();
  });

  it('отклоняет неизвестный статус, неизвестный срок и отсутствующего бойца', () => {
    const state = createState();
    expect(() => SET_STATUS(state, { fighterIds: ['alpha'], status: 'hexed' })).toThrow(
      /неизвестный статус/,
    );
    expect(() =>
      SET_STATUS(state, { fighterIds: ['alpha'], status: 'frozen', until: 'forever' }),
    ).toThrow(/неизвестный срок/);
    expect(() => SET_STATUS(state, { fighterIds: ['nope'], status: 'frozen' })).toThrow(
      /не найден/,
    );
  });
});
