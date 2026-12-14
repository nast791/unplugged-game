import { existsSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { suggestedHeroDifficulty } from '../../shared/helpers/heroDifficulty.js';

/**
 * Сложность героев: печатает метрики пака, рекомендованную цифру и что стоит в `index.js`.
 *
 * Правило: после любой правки умения, характеристик или карт героя прогоняем этот скрипт и обновляем
 * `difficulty` в паке. Расхождение больше 1 — ошибка (её же стережёт `tests/unit/content/hero-difficulty.test.js`).
 *
 * Запуск: `node tests/support/hero-difficulty.mjs`
 */
const heroesDir = new URL('../../server/content/heroes/', import.meta.url);

const loadPacks = async () => {
  const ids = readdirSync(heroesDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .filter(
      name =>
        existsSync(new URL(`${name}/index.js`, heroesDir)) &&
        existsSync(new URL(`${name}/cards.js`, heroesDir)),
    )
    .sort();
  const packs = [];
  for (const id of ids) {
    const { default: hero } = await import(new URL(`${id}/index.js`, heroesDir).href);
    const { default: cards } = await import(new URL(`${id}/cards.js`, heroesDir).href);
    packs.push({ ...hero, cards });
  }
  return packs;
};

const pad = (value, width) => String(value).padEnd(width);
const packs = await loadPacks();

console.log(
  pad('герой', 14),
  pad('в паке', 8),
  pad('расчёт', 8),
  pad('raw', 6),
  'метрики (правил/фактов/эффектов/сверх базы/состояний/исключений/решений)',
);

let drift = 0;
for (const pack of packs) {
  const { value, metrics } = suggestedHeroDifficulty(pack);
  const delta = Math.abs((pack.difficulty ?? 0) - value);
  if (delta > 1) drift += 1;
  console.log(
    pad(pack.id, 14),
    pad(pack.difficulty ?? '—', 8),
    pad(value, 8),
    pad(metrics.raw, 6),
    `${metrics.rules}/${metrics.facts}/${metrics.actions}/${metrics.exoticFacts}+${metrics.exoticActions}` +
      `/${metrics.stateful}/${metrics.exceptions}/${metrics.choices}${delta > 1 ? '  ← пересмотри difficulty' : ''}`,
  );
}

if (drift > 0) {
  console.error(`\nрасхождение больше 1 у ${drift} героя(ев): обнови difficulty в index.js`);
  process.exitCode = 1;
} else {
  console.log('\nвсе сложности в пределах ±1 от расчёта');
}
