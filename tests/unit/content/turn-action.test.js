import { describe, expect, it } from 'vitest';
import { heroes } from '../../../server/content/index.js';

/**
 * Номер действия хода в контенте (`AP`): только `action: N`.
 *
 * Старая форма `spentMin`/`spentMax` описывала **потраченные** действия, и ошибка на единицу делала
 * свойство мёртвым молча: карта Евы «Шерсть в твоём стакане» объявлялась первым действием хода, а условие
 * `spentMax: 0` не совпадало никогда — игрок видел «не сработало» без причины. Факт `AP` такую запись
 * теперь отвергает, а этот сторож не пускает её в контент: правило пишется номером действия с единицы.
 */
const decks = Object.values(heroes).map(hero => ({
  owner: String(hero.id),
  cards: hero.cards ?? [],
}));

const skills = Object.values(heroes)
  .map(hero => ({ owner: String(hero.id), skill: hero.skill }))
  .filter(entry => entry.skill != null);

const rulesOfDeck = decks.flatMap(({ owner, cards }) =>
  cards.flatMap(card =>
    (card?.rules ?? []).map((rule, index) => ({ owner, source: card?.id ?? '—', rule, index })),
  ),
);

const rulesOfSkills = skills.flatMap(({ owner, skill }) =>
  // у умения подпись — его `id`, у карты — `id` карты
  (skill?.rules ?? []).map((rule, index) => ({ owner, source: skill?.id ?? '—', rule, index })),
);

const rules = [...rulesOfDeck, ...rulesOfSkills];

const label = ({ owner, source, index, rule }) =>
  `${owner}/${source}#${index} (${rule?.moment ?? '—'})`;

/** Условия правил, включая вложенные (`when` бывает списком, а не одним объектом). */
const factsOf = rule => {
  const list = [];
  const walk = value => {
    if (value == null) return;
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (typeof value !== 'object') return;
    if (value.fact != null) list.push(value);
    for (const nested of Object.values(value)) {
      if (nested !== value && typeof nested === 'object') walk(nested);
    }
  };
  walk(rule?.when);
  return list;
};

const apRules = rules.flatMap(entry => factsOf(entry.rule).map(fact => ({ ...entry, fact })));

describe('номер действия хода в контенте (факт AP)', () => {
  it('правило действия пишется номером: action, а не spentMin/spentMax', () => {
    const old = apRules.filter(
      entry => entry.fact.params?.spentMin != null || entry.fact.params?.spentMax != null,
    );
    expect(old.map(label)).toEqual([]);
  });

  it('action — целое число от единицы', () => {
    const broken = apRules
      .filter(entry => entry.fact.params?.action != null)
      .filter(entry => {
        const value = Number(entry.fact.params.action);
        return !Number.isInteger(value) || value < 1;
      });
    expect(broken.map(label)).toEqual([]);
  });

  it('в партиях контента есть хотя бы одно правило с номером действия', () => {
    expect(apRules.filter(entry => entry.fact.params?.action != null).length).toBeGreaterThan(0);
  });
});
