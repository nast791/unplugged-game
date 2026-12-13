/**
 * Колода героя для вкладки «Колода»: статистика карт и фильтры. Чистые функции — их же проверяет
 * `tests/unit/client/hero-deck.test.js`.
 *
 * Средние считаются **взвешенно по копиям**, как в сводке колод (`.docs/hero-balance.md` §8):
 * карта в трёх копиях весит втрое. Атака — по атакам и гибридам, защита — по защитам и гибридам;
 * значение берётся из `value` карты.
 */
const qty = card => Math.max(1, Number(card.quantity) || 1);

const weighted = (cards, pick) => {
  let sum = 0;
  let weight = 0;
  for (const card of cards) {
    const value = pick(card);
    if (value == null || Number.isNaN(Number(value))) continue;
    sum += Number(value) * qty(card);
    weight += qty(card);
  }
  return weight === 0 ? null : sum / weight;
};

const valueOf = card => (card.value == null ? null : Number(card.value));

const isAttack = card => card.type === 'attack' || card.type === 'hybrid';
const isDefense = card => card.type === 'defense' || card.type === 'hybrid';

const list = value => {
  if (Array.isArray(value)) return value.map(String);
  return value == null || value === '' ? [] : [String(value)];
};

const includes = (value, active) => {
  const values = list(value);
  const wanted = list(active);
  return wanted.length === 0 || wanted.some(item => values.includes(item));
};

/**
 * @param {Array<object>} cards карты сводки пака
 * @returns {{total:number, unique:number, attack:number|null, defense:number|null}}
 */
export const deckStats = (cards = []) => ({
  total: (cards ?? []).reduce((sum, card) => sum + qty(card), 0),
  unique: (cards ?? []).length,
  attack: weighted((cards ?? []).filter(isAttack), valueOf),
  defense: weighted((cards ?? []).filter(isDefense), valueOf),
});

/** Сколько копий карт подходит под предикат: счётчик в фильтре считает копии, а не уникальные карты. */
export const deckCopiesWhere = (cards = [], predicate) =>
  (cards ?? []).reduce((sum, card) => (predicate(card) ? sum + qty(card) : sum), 0);

/**
 * Фильтр колоды: в каждой группе можно выбрать несколько значений (чекбоксы), между группами — «И».
 * Пустой список — группа не фильтрует; внутри группы значения складываются по «ИЛИ».
 */
export const matchesDeckFilters = (card, active = {}) => {
  if (!includes(card.type, active.type)) return false;
  if (!includes((card.tags ?? []).map(String), active.tag)) return false;
  if (!includes((card.terrains ?? []).map(String), active.terrain)) return false;
  if (!includes((card.statuses ?? []).map(String), active.status)) return false;
  // боец: `fighter` может отсутствовать — это карта «любой», как и явный `any`
  if (!includes(String(card.fighter ?? 'any'), active.fighter)) return false;
  return true;
};

/** Карты под фильтром в порядке типов; внутри типа — порядок пака. */
export const filterDeckCards = (cards = [], active = {}, order = []) => {
  const rank = card => {
    const index = order.indexOf(card.type);
    return index === -1 ? order.length : index;
  };
  return (cards ?? [])
    .map((card, index) => ({ card, index }))
    .filter(({ card }) => matchesDeckFilters(card, active))
    .sort((left, right) => rank(left.card) - rank(right.card) || left.index - right.index)
    .map(({ card }) => card);
};

export default deckStats;
