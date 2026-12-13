import { describe, expect, it } from 'vitest';
import { SET_ITEM } from '#shared/actions/items.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * SET_ITEM — состояние предметов игрока. Предметы лежат копиями: у каждой свой id и общая группа,
 * а `state` — состояние именно этой копии. Так работают пелена Анубиса (порвана/активна), жетон жизни
 * Евы и катушки. `from` переводит ровно `count` подходящих копий, без `from` — все, что ещё не в `to`:
 * повторный вызов ничего не ломает («выполняй ту часть свойства, которую можно выполнить»).
 */
describe('SET_ITEM', () => {
  /** Два предмета группы `coil`: один активен, второй нет. */
  const withCoils = () => {
    const state = createState();
    player(state, '0').items = [
      { id: 'coil_1', group: 'coil', name: 'Катушка', count: 1, state: 'active' },
      { id: 'coil_2', group: 'coil', name: 'Катушка', count: 1, state: 'inactive' },
    ];
    return state;
  };

  const statesOf = state => player(state, '0').items.map(item => item.state);

  it('без `from` переводит в `to` все копии группы, которые ещё не в нём', () => {
    const state = withCoils();

    SET_ITEM(state, { playerId: '0', group: 'coil', to: 'active' });

    expect(statesOf(state)).toEqual(['active', 'active']);
  });

  it('с `from` и `count` переводит ровно названное число копий', () => {
    const state = withCoils();

    SET_ITEM(state, { playerId: '0', group: 'coil', from: 'active', to: 'inactive', count: 1 });

    expect(statesOf(state)).toEqual(['inactive', 'inactive']);
  });

  it('повторное «верните в неактивное» ничего не ломает', () => {
    const state = withCoils();

    SET_ITEM(state, { playerId: '0', group: 'coil', to: 'inactive' });
    SET_ITEM(state, { playerId: '0', group: 'coil', to: 'inactive' });

    expect(statesOf(state)).toEqual(['inactive', 'inactive']);
  });

  it('предмет ищется и по своему id, и по группе', () => {
    const state = withCoils();
    state.players[0].items.push({ id: 'life_1', group: 'life', name: 'Жизнь', state: 'active' });

    SET_ITEM(state, { playerId: '0', itemId: 'coil_2', to: 'active' });
    expect(statesOf(state)).toEqual(['active', 'active', 'active']);

    SET_ITEM(state, { playerId: '0', itemId: 'life_1', to: 'inactive' });
    expect(player(state, '0').items.find(item => item.id === 'life_1').state).toBe('inactive');
  });

  it('`until` пишет временное состояние: вернуть к началу названного хука', () => {
    const state = withCoils();

    SET_ITEM(state, {
      playerId: '0',
      group: 'coil',
      from: 'active',
      to: 'inactive',
      until: 'turnStart',
    });

    expect(player(state, '0').items[0]).toMatchObject({
      state: 'inactive',
      temporary: { until: 'turnStart', restore: 'active' },
    });
  });

  it('`from`, которого нет, — ошибка: правило звало то, чего у игрока не осталось', () => {
    const state = withCoils();

    expect(() =>
      SET_ITEM(state, { playerId: '0', group: 'shroud', from: 'active', to: 'inactive' }),
    ).toThrow(/нет предметов/);
  });

  it('отклоняет отсутствие `to` и группы', () => {
    const state = withCoils();
    expect(() => SET_ITEM(state, { playerId: '0', group: 'coil' })).toThrow(/нужен to/);
    expect(() => SET_ITEM(state, { playerId: '0', to: 'inactive' })).toThrow(/group/);
  });
});
