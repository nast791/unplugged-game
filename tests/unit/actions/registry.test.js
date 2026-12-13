import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { actions } from '#shared/actions/index.js';

/**
 * Страж экшенов: у каждого действия из реестра `shared/actions/index.js` есть свой файл теста.
 * Новый экшен без файла роняет этот тест — так правило «новый action покрывается тестами» держится
 * кодом, а не памятью (`.docs/testing.md`). Файлов два не по экшену: `moves.test.js` — общие moves
 * клиента (это вход в фазу, а не действие) и сам этот страж.
 */
const ACTIONS_DIR = join(process.cwd(), 'tests/unit/actions');
const GUARD = 'registry.test.js';
const EXTRA = ['moves.test.js'];

/** Имя файла экшена: `SET_HAND_LIMIT` → `set-hand-limit.test.js`. */
const fileNameOf = name => `${name.toLowerCase().replaceAll('_', '-')}.test.js`;

describe('экшены: реестр и файлы тестов', () => {
  it('на каждое действие есть файл, лишних файлов нет', () => {
    const files = readdirSync(ACTIONS_DIR)
      .filter(name => name.endsWith('.test.js') && name !== GUARD)
      .sort();
    const expected = [...Object.keys(actions).map(fileNameOf), ...EXTRA].sort();

    expect(files).toEqual(expected);
  });
});
