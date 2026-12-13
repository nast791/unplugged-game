import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { heroes } from '../../../server/content/index.js';

/**
 * Страж карт: у каждой карты колоды есть свой файл теста — `tests/unit/cards/<герой>_<NN>.test.js`.
 *
 * Правило `.docs/testing.md`: карта без теста не готова, а правка её чисел, типа или момента правит тест
 * в том же заходе. Держится это кодом, а не памятью: добавили карту без файла — тест падает. Имя
 * сравнивается без учёта `-` и `_` в герое: в папке живут и `snow-queen_01.test.js`, и
 * `snow_queen_04.test.js`, паки при этом называют карту `snow-queen_NN`.
 *
 * Общие разборы колоды (`<герой>_cards.test.js`, `effect-offer`, `text-paraphrase`) — отдельные тесты
 * колоды целиком: они не заменяют файл на карту и стражем не считаются.
 */
const CARDS_DIR = join(process.cwd(), 'tests/unit/cards');

const normalize = name => String(name).toLowerCase().replaceAll('-', '_');

const cardFiles = new Set(
  readdirSync(CARDS_DIR)
    .filter(name => name.endsWith('.test.js'))
    .map(normalize),
);

describe('карты: у каждой есть свой тест', () => {
  it('карта без файла теста — ошибка', () => {
    const missing = Object.values(heroes)
      .flatMap(pack => pack.cards ?? [])
      .map(card => `${card.id}.test.js`)
      .filter(name => !cardFiles.has(normalize(name)));

    expect(missing).toEqual([]);
  });
});
