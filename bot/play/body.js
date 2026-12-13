/**
 * Ценность тела (M6): сколько стоит потерять этого бойца — одной формулой для всех тел.
 *
 * `bodyValue = bodyHpWeight × hp/maxHp + bodyDeathCost_eff × P(kill) × deathCost`
 * `deathCost = clamp(1 + tied/5 − enabled/3, 0, 2)`
 * `bodyDeathCost_eff = max(0, bodyDeathCost × (1 + siblingDeath × [сестра мертва]) − compensation)`
 *
 * - `tied` — привязанные к группе карты, которые ещё в колоде и руке (`tiedCardsRemaining`);
 * - `enabled` — карты в руке, которые **усиливаются** от пустой группы (у духа «Зов пепла»), а не
 *   возвращают тело: возврат («Возрождение стаи», «Плач по Амат», «Вечность») — компенсация, не усиление;
 * - `compensation` — что пак **платит** за смерть группы (`moment: 'lost'` на `DEATH { group }`): у Снежной
 *   королевы гибель вороны сбрасывает верхнюю карту колоды и кормит её счётчик осколков.
 * - `P(kill)` — ожидаемый чужой удар против остатка hp: тело с 1 hp умирает от любого удара.
 *
 * Числа берутся из набора тела (`BODY_GENES`), а не из набора героя: у Тото и духа разные характеры.
 */
import { cardById } from './pool.js';
import { bodyGenesOf, roleOf } from './genome.js';
import { expectedAttack } from './counting.js';
import { resourceSpec } from './resources.js';
import { heroes } from '../../server/content/index.js';

/** Привязанные к группе карты, которые ещё не сыграны: рука плюс колода. */
export const tiedCardsRemaining = (state, playerId, group) => {
  const player = (state?.players ?? []).find(entry => String(entry.id) === String(playerId));
  const kind = String(group);
  const count = cards =>
    (cards ?? []).filter(card => String(cardById(card?.id)?.fighter ?? '') === kind).length;
  return count(player?.hand?.cards) + count(player?.deck?.cards);
};

/** Сколько бойцов этой группы живо на поле (для `siblingDeath`). */
export const aliveSiblings = (state, playerId, group) => {
  const player = (state?.players ?? []).find(entry => String(entry.id) === String(playerId));
  return (player?.fighters ?? []).filter(
    fighter =>
      String(fighter.type) !== 'hero' &&
      (Number(fighter.currentHp) || 0) > 0 &&
      String(fighter.group ?? fighter.id) === String(group),
  ).length;
};

/**
 * Карты в руке, которые **усиливаются** от пустой группы: правило с `FIGHTERS { group, max: 0 }`.
 * «Зов пепла» (4/3 → 6 при нуле духов) сюда входит, «Возрождение стаи» — нет.
 */
export const deathEnabledCards = (state, playerId, group) => {
  const player = (state?.players ?? []).find(entry => String(entry.id) === String(playerId));
  const kind = String(group);
  return (player?.hand?.cards ?? []).filter(card =>
    (cardById(card?.id)?.rules ?? []).some(rule =>
      [...(rule.when ?? []), ...(rule.any ?? []).flat()].some(
        fact =>
          String(fact?.fact) === 'FIGHTERS' &&
          String(fact?.params?.group ?? '') === kind &&
          Number(fact?.params?.max ?? fact?.max) === 0,
      ),
    ),
  ).length;
};

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** Правила пака, которые платят за гибель группы (`moment: 'lost'` + `DEATH { group }`). */
const deathRules = (heroId, group) => {
  const pack = heroes[String(heroId ?? '')] ?? null;
  if (pack == null) return [];
  const rules = [
    ...(pack.skill?.rules ?? []),
    ...(pack.cards ?? []).flatMap(card => card.rules ?? []),
  ];
  return rules.filter(
    rule =>
      String(rule?.moment) === 'lost' &&
      [...(rule.when ?? []), ...(rule.any ?? []).flat()].some(
        fact =>
          String(fact?.fact) === 'DEATH' &&
          String(fact?.params?.group ?? '') === String(group),
      ),
  );
};

/**
 * **Гибель кормит ресурс** («вороны как сброс», Снежная королева). Пак платит за смерть бойца: умение с
 * `lost`-правилом на `DEATH { group }` сбрасывает верхнюю карту колоды (`SET_CARDS discard from: 'deck'`).
 * Для того, чей ресурс живёт в **сбросе** (осколки королевы), это шаг счётчика вперёд, поэтому цена смерти
 * такого тела ниже на долю порога (`1 / need`).
 *
 * Колоду (`deck −1`) здесь не считаем: её цену и усталость держит лист (`deck`, `thinDeck`) и `keep`, а тут
 * только то, что пак платит за гибель. У ресурса-предмета (пелена Анубиса) счётчик так не двигается — 0.
 */
const deathCompensation = (state, playerId, group) => {
  const player = (state?.players ?? []).find(entry => String(entry.id) === String(playerId));
  const heroId = String(player?.heroId ?? '');
  const spec = resourceSpec(heroId);
  if (spec?.kind !== 'card') return 0;
  const discardsFromDeck = deathRules(heroId, group).some(rule =>
    (rule.then ?? []).some(
      action =>
        String(action?.action) === 'SET_CARDS' &&
        String(action?.op) === 'discard' &&
        String(action?.from) === 'deck',
    ),
  );
  if (!discardsFromDeck) return 0;

  return 1 / Math.max(1, Number(spec.need) || 1);
};

/** Ценность тела: одна формула на все тела (M6). */
export const bodyValueOf = (state, playerId, fighter) => {
  if (fighter == null) return 0;
  const group = String(fighter.group ?? fighter.id ?? '');
  let genes = null;
  try {
    genes = bodyGenesOf(String(roleOf(fighter)).replace(/^body:/, ''));
  } catch {
    genes = null;
  }
  const hp = Math.max(0, Number(fighter.currentHp) || 0);
  const maxHp = Math.max(1, Number(fighter.hp) || hp || 1);
  const hpWeight = Math.max(0, Number(genes?.bodyHpWeight ?? 1));
  const deathCostGene = Math.max(0, Number(genes?.bodyDeathCost ?? 1));
  const siblingGene = Math.max(0, Number(genes?.siblingDeath ?? 0));

  if (hp <= 0) return 0;
  const tied = tiedCardsRemaining(state, playerId, group);
  const enabled = deathEnabledCards(state, playerId, group);
  const deathCost = clamp(1 + tied / 5 - enabled / 3, 0, 2);
  // ожидаемый удар против остатка hp: 1 — тело умрёт от любого удара (дух, гарпия)
  const attack = Math.max(0, Number(expectedAttack(state, playerId)) || 0);
  const killChance = attack <= 0 ? 0.5 : clamp(attack / hp, 0, 1);
  const lastOne = aliveSiblings(state, playerId, group) <= 1;
  const compensation = deathCompensation(state, playerId, group);
  const deathCostEff = Math.max(
    0,
    deathCostGene * (1 + (lastOne ? siblingGene : 0)) - compensation,
  );

  return hpWeight * (hp / maxHp) + deathCostEff * killChance * deathCost;
};
