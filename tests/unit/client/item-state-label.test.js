import { describe, expect, it } from 'vitest';
import { itemStateLabel, itemStateView } from '../../../app/composables/game/useGameHelpers.js';

/**
 * Состояния предмета — массив объектов пака (`server/content/heroes/<hero>/index.js`): id, подпись,
 * вид ассета, цвет и `visibility` (`normal`/`muted`/`hidden`). Клиент читает их как есть.
 */
describe('состояние предмета', () => {
  const shroud = {
    state: 'active',
    states: [
      { id: 'active', label: 'активна', kind: 'icon', src: 'lucide:wind', color: '#D4B97A' },
      {
        id: 'inactive',
        label: 'не активна',
        kind: 'icon',
        src: 'lucide:wind',
        visibility: 'muted',
      },
    ],
  };

  it('подпись берётся у состояния предмета', () => {
    expect(itemStateLabel(shroud, 'active')).toBe('активна');
    expect(itemStateLabel(shroud, 'inactive')).toBe('не активна');
  });

  it('вид ассета, цвет и «погашено» тоже приходят из состояния', () => {
    expect(itemStateView(shroud)).toMatchObject({
      kind: 'icon',
      src: 'lucide:wind',
      color: '#D4B97A',
      muted: false,
    });

    expect(itemStateView({ ...shroud, state: 'inactive' })).toMatchObject({
      kind: 'icon',
      src: 'lucide:wind',
      muted: true,
    });
  });

  it('своё имя у состояния счётчика остаётся', () => {
    const shard = {
      state: 'collected',
      states: [
        {
          id: 'ice',
          label: 'во льду',
          kind: 'icon',
          src: 'lucide:snowflake',
          visibility: 'hidden',
        },
        { id: 'collected', label: 'собраны', kind: 'icon', src: 'lucide:snowflake' },
      ],
    };

    expect(itemStateLabel(shard, 'ice')).toBe('во льду');
    expect(itemStateLabel(shard, 'collected')).toBe('собраны');
    expect(itemStateView(shard).kind).toBe('icon');
    expect(itemStateView(shard).src).toBe('lucide:snowflake');
  });

  it('незнакомое и пустое состояние не ломают подпись', () => {
    expect(itemStateLabel({ states: [] }, 'charged')).toBe('charged');
    expect(itemStateLabel({ states: [] }, null)).toBe('—');
    expect(itemStateLabel(null, undefined)).toBe('—');
    expect(itemStateView(null)).toMatchObject({ kind: 'icon', src: '', muted: false });
  });
});
