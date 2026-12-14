import { describe, expect, it } from 'vitest';
import { PRICE_GATES, priceOn } from '../../../bot/play/value.js';

/**
 * Зонтик цен `BOT_GENE_PRICES=0` (§93.5). Дважды в замерах уже было «плечо пустое, а число
 * правдоподобное»: вакуумная строка `LIFEOPT=0` (§89) и переименование `matchup → matchupProbe`, из-за
 * которого замер показал 0,0% вместо 1,1% (§92.2). Один выключатель на все пять цен и проверка
 * «зонтик равен всем пяти» убирают эту ошибку по построению.
 *
 * Гены читаются из окружения при загрузке модуля, поэтому проверяется сама функция с подменённым
 * `lookup`: так тест видит все комбинации без дочерних процессов.
 */
describe('зонтик цен', () => {
  const env = (values = {}) => (name, fallback) => (name in values ? values[name] : fallback);

  it('по умолчанию включены все пять', () => {
    for (const name of PRICE_GATES) expect(priceOn(name, env())).toBe(true);
  });

  it('зонтик 0 гасит все пять сразу', () => {
    for (const name of PRICE_GATES) expect(priceOn(name, env({ prices: 0 }))).toBe(false);
  });

  it('зонтик 1 ничего не гасит, а свой ген 0 гасит только себя', () => {
    expect(priceOn('handprice', env({ prices: 1 }))).toBe(true);
    expect(priceOn('handprice', env({ prices: 1, handprice: 0 }))).toBe(false);
    expect(priceOn('swarmprice', env({ prices: 1, handprice: 0 }))).toBe(true);
  });
});
