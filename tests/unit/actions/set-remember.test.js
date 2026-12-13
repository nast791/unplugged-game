import { describe, expect, it } from 'vitest';
import { SET_REMEMBER } from '#shared/actions/remember.js';
import { createState } from '../../fixtures/state.js';

/**
 * SET_REMEMBER — записать значение в память шага, чтобы следующее окно того же свойства его увидело.
 * Двухшаговое свойство спрашивает игрока дважды, а второй клик приходит **следующим действием**:
 * переменные `var:` живут один прогон правил. Память читает слой правил как `$remembered.<ключ>`;
 * живёт она до конца прогона, а пока открыт слот эффекта — до его конца (`shared/rules/run.js`).
 */
describe('SET_REMEMBER', () => {
  it('пишет значение в служебную память шага', () => {
    const state = createState();

    SET_REMEMBER(state, { key: 'target', value: 'beta' });

    expect(state._remember).toEqual({ target: 'beta' });
  });

  it('второй вызов с тем же ключом перезаписывает значение, остальные ключи целы', () => {
    const state = createState();

    SET_REMEMBER(state, { key: 'target', value: 'beta' });
    SET_REMEMBER(state, { key: 'card', value: 'atk_0' });
    SET_REMEMBER(state, { key: 'target', value: 'gamma' });

    expect(state._remember).toEqual({ target: 'gamma', card: 'atk_0' });
  });

  it('принимает списки и объекты — их понимает `resolveVars`', () => {
    const state = createState();

    SET_REMEMBER(state, { key: 'targets', value: [{ fighterId: 'beta' }, 'gamma'] });

    expect(state._remember.targets).toEqual([{ fighterId: 'beta' }, 'gamma']);
  });

  it('хранит null как «память пуста»', () => {
    const state = createState();

    SET_REMEMBER(state, { key: 'target', value: null });

    expect(state._remember).toEqual({ target: null });
  });

  it('отклоняет вызов без ключа', () => {
    const state = createState();
    expect(() => SET_REMEMBER(state, { value: 'beta' })).toThrow(/key/);
    expect(() => SET_REMEMBER(state, { key: '' })).toThrow(/key/);
  });
});
