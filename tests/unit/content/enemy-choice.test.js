import { describe, expect, it } from 'vitest';
import { combatMoments } from '#shared/constants/moments.js';
import { heroes } from '../../../server/content/index.js';

/**
 * Правило выбора чужой стороны (решение владельца): среди нескольких врагов движок **никогда** не
 * выбирает одного сам. Цель — либо участник этой битвы, либо выбор игрока в окне; один-единственный
 * вариант движок отмечает сам (`SET_TARGETING { auto: true }`).
 *
 * Машинно проверяется то, что видно в правилах: роль `'opponent'`/`'enemy'` для **одного игрока**
 * (`playerByRole`, `shared/helpers/base.js`) вне битвы — это не «тот, на кого напали», а «первый враг
 * партии». Так «Книга мёртвых» Анубиса бил Дороти при стоявшей рядом Снежной королеве, и выбора у владельца
 * карты не было (`.docs/pitfalls.md`). В открытом бою роль однозначна, поэтому там она разрешена;
 * но контент всё равно называет участника битвы переменной (`COMBAT { player: 'opponent' }` → `$enemy`):
 * «Клёв в темноте» и «Ледяное зеркало» сбрасывали карту по роли, и держалось это только на том, что
 * окно выбора живёт внутри боя.
 *
 * `playerByRole` — единственное место, где роль превращается в одного игрока: `of` у действий и фактов
 * `CARDS`/`HAND`/`FIGHTERS`, `over` у `HAND`. `side: 'opponent'` — это НЕ роль одного игрока, а все
 * враги (`FIGHTERS`), поэтому она здесь не проверяется: окно выбора или «все» решает текст карты.
 */
const SIDES = new Set(['opponent', 'enemy']);
const isSide = value => typeof value === 'string' && SIDES.has(value);

const factsOf = rule => [...(rule.when ?? []), ...(rule.any ?? []).flat()];

/** Какие ссылки правила разрешаются в одного игрока по роли. */
const sideRefs = rule => {
  const refs = [];

  for (const step of rule.then ?? []) {
    if (isSide(step?.of)) refs.push(`${step.action}: of: '${step.of}'`);
    if (isSide(step?.playerId)) refs.push(`${step.action}: playerId: '${step.playerId}'`);
  }

  for (const fact of factsOf(rule)) {
    // у `COMBAT` роль — сторона этой битвы, и это ровно то, что разрешено
    if (String(fact?.fact) === 'COMBAT') continue;
    if (isSide(fact?.params?.of)) refs.push(`${fact.fact}: of: '${fact.params.of}'`);
    if (isSide(fact?.params?.over)) refs.push(`${fact.fact}: over: '${fact.params.over}'`);
  }

  return refs;
};

/** Правило решается в открытом бою: `COMBAT` в условиях или сам момент — боевой. */
const inBattle = rule =>
  factsOf(rule).some(fact => String(fact?.fact) === 'COMBAT') ||
  combatMoments.includes(String(rule?.moment));

/** Правила пака: карты и умение героя — обязаны подчиняться одному правилу. */
const rulesOfPacks = () =>
  Object.values(heroes).flatMap(pack => [
    ...(pack.cards ?? []).map(card => ({ pack: pack.id, id: card.id, rules: card.rules ?? [] })),
    ...(pack.skill?.rules?.length
      ? [{ pack: pack.id, id: pack.skill.id, rules: pack.skill.rules }]
      : []),
  ]);

const brokenRefs = (entries = rulesOfPacks()) => {
  const found = [];
  for (const entry of entries) {
    entry.rules.forEach((rule, index) => {
      const refs = sideRefs(rule);
      if (refs.length === 0 || inBattle(rule)) return;
      found.push(
        `${entry.pack}/${entry.id}, правило ${index + 1} (${rule.moment}): ${refs.join(', ')} — ` +
          'вне битвы это первый враг партии, а не выбранный игрок',
      );
    });
  }
  return found;
};

/**
 * Цель, которую правила берут у чужой стороны без окна выбора. Нужна, чтобы поймать и второй вид той
 * же ошибки: «бьёт героя оппонента» через `FIGHTERS { of: <роль> }` в правиле эффекта (так было у
 * «Зала суда» до правки). Враги перечислены фактом — значит, выбор есть, и он за игроком.
 */
const autoTargets = (entries = rulesOfPacks()) => {
  const found = [];
  for (const entry of entries) {
    entry.rules.forEach((rule, index) => {
      if (rule.moment !== 'effect') return;
      if (inBattle(rule)) return;

      const vars = new Set(
        factsOf(rule)
          .filter(fact => isSide(fact?.params?.of) && fact?.var != null)
          .map(fact => String(fact.var)),
      );
      if (vars.size === 0) return;

      const opens = (rule.then ?? []).some(step => String(step?.action) === 'SET_TARGETING');
      if (opens) return;
      found.push(
        `${entry.pack}/${entry.id}, правило ${index + 1}: ступень ${[...vars]
          .map(name => `$${name}`)
          .join(', ')} уходит в действия без окна выбора`,
      );
    });
  }
  return found;
};

describe('чужую сторону движок не выбирает сам', () => {
  it('роль «противник» для одного игрока — только в правилах этой битвы', () => {
    expect(brokenRefs()).toEqual([]);
  });

  it('герои нескольких врагов уходят в окно выбора, а не в действие', () => {
    expect(autoTargets()).toEqual([]);
  });

  it('сторож ловит обе прежние ошибки: роль вне битвы и урон «герою оппонента» без окна', () => {
    // «Клёв в темноте» и «Ледяное зеркало» до правки: сброс по роли в правиле `picked`
    const byRole = {
      pack: 'test',
      id: 'by_role',
      rules: [
        {
          moment: 'picked',
          when: [{ fact: 'PICKED', var: 'choice' }],
          then: [{ action: 'SET_CARDS', of: 'opponent', op: 'discard', cardIds: '$choice' }],
        },
      ],
    };
    // «Книга мёртвых» до правки: урон герою «оппонента» без окна выбора
    const hitFirst = {
      pack: 'test',
      id: 'hit_first',
      rules: [
        {
          moment: 'effect',
          when: [
            { fact: 'FIGHTERS', params: { of: 'opponent', type: 'hero' }, min: 1, var: 'hero' },
          ],
          then: [{ action: 'SET_HEALTH', fighterIds: '$hero', damage: 2 }],
        },
      ],
    };

    expect(brokenRefs([byRole])).toHaveLength(1);
    expect(autoTargets([hitFirst])).toHaveLength(1);
  });
});
