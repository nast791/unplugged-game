import { describe, expect, it } from 'vitest';
import { effectWorth } from '../../../bot/play/cards.js';
import { actionsFor } from '../../../bot/play/duel.js';
import { weightsFor, keepPrice, KEEP_FUEL } from '../../../bot/play/policy.js';
import ifritCards from '../../../server/content/heroes/ifrit/cards.js';
import { createState, player } from '../../fixtures/state.js';

/**
 * Требование владельца: **карта вообще без свойств ценна так же, как карта со свойствами**, а вето
 * («не играть») получает только карта, у которой свойства есть, но сейчас не срабатывают.
 *
 * Проверяется в двух местах: оценка (`effectWorth`) и то, как из неё получается вес решения
 * (`bot/play/decide.js`): `known: false` → базовый вес `weights.card`, `known && fires === 0` → ноль.
 */
const weightFrom = (worth, weights) => {
  const gain = Math.max(0, (Number(worth?.value) || 0) - (Number(worth?.cost) || 0));
  const harmful = (Number(worth?.cost) || 0) > 0 && gain <= 0;
  return worth?.known && (worth.fires === 0 || harmful)
    ? 0
    : weights.card + (Number(weights.effect) || 0) * gain;
};

const stateWith = cards => {
  const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
  const owner = player(state, '0');
  owner.heroId = 'ifrit';
  owner.fighters[0].id = 'ifrit';
  owner.hand.cards = cards;
  // сосед героя (9) пуст: свойства, которым нужен боец в шаге, не срабатывают
  owner.fighters[1].currentPosition = 10;
  return state;
};

const weightOfCard = (options, cardId) =>
  Number(options.find(entry => String(entry.action?.id) === cardId)?.weight ?? 0);

describe('оценка эффекта: карта без свойств и карта с несработавшим свойством', () => {
  const weights = weightsFor('trade', { hand: 2, canDraw: true, fuel: 20, rivalFuel: 20 });

  it('карта без правил: `known: false`, вес базовый — как у карты со свойствами', () => {
    const plain = { id: 'plain', type: 'effect', value: 3, bonus: 1, rules: [] };
    const worth = effectWorth(plain, { players: [] }, '0');

    expect(worth).toEqual({ value: 0, cost: 0, fires: 0, known: false, ruleFires: [] });
    expect(weightFrom(worth, weights)).toBe(weights.card);
  });

  it('карта с правилом и невыполненным условием: `known: true`, `fires: 0`, вес ноль', () => {
    // «Вспышка гнева» требует бойца в шаге от Ифрита: в фикстуре он один на поле —
    // условие не выполняется, и карта не играется
    const jump = ifritCards.find(card => card.id === 'ifrit_09');
    const state = stateWith([{ ...jump, instanceId: 'jump_0' }]);

    const worth = effectWorth(jump, state, '0');
    expect(worth.known).toBe(true);
    expect(worth.fires).toBe(0);
    expect(weightFrom(worth, weights)).toBe(0);

    // и то же видно в живом решении
    const options = actionsFor(state, '0', { policy: 'trade' });
    expect(weightOfCard(options, 'jump_0')).toBe(0);
  });

  it('карта с выполненным условием получает вес выше базового', () => {
    // «Пепельный ветер»: шаг открывается, и карта получает ценность шага
    const storm = ifritCards.find(card => card.id === 'ifrit_10');
    const state = stateWith([{ ...storm, instanceId: 'storm_0' }]);
    const owner = player(state, '0');
    // три духа «пепла» по одному hp — рой, ради которого карта и лежит в колоде
    for (const [index, id] of ['ash_1', 'ash_2', 'ash_3'].entries()) {
      owner.fighters.push({
        ...owner.fighters[0],
        id,
        type: 'assistant',
        group: 'ash',
        currentHp: 1,
        startHp: 1,
        currentPosition: 5 + index,
      });
    }

    const worth = effectWorth(storm, state, '0');
    expect(worth.fires).toBeGreaterThan(0);
    expect(weightFrom(worth, weights)).toBeGreaterThan(weights.card);
  });

  it('карта без правил не получает вето (проверка формулы, а не отдельной ветки)', () => {
    const empty = { id: 'empty', type: 'effect', value: 1, bonus: 1, rules: [] };
    const worth = effectWorth(empty, { players: [] }, '0');

    expect(weightFrom(worth, weights)).toBeGreaterThan(0);
  });

  it('своя цена без чужой пользы: «Сжечь всех дотла» по одним своим духам не играется', () => {
    const burn = ifritCards.find(card => card.id === 'ifrit_13');
    const state = stateWith([{ ...burn, instanceId: 'burn_0' }]);
    // Ифрит на 8, свой дух на 10 — в радиусе; враг убран с поля
    player(state, '1').fighters[0].currentPosition = null;

    const worth = effectWorth(burn, state, '0');
    expect(worth.value).toBe(0);
    expect(worth.cost).toBeGreaterThan(0);
    expect(weightFrom(worth, weights)).toBe(0);

    const options = actionsFor(state, '0', { policy: 'trade' });
    expect(weightOfCard(options, 'burn_0')).toBe(0);
  });

  describe('карта как запас колоды', () => {
    const keepWeights = { ...weights, keep: 1 };

    it('при здоровой колоде карта ничего не стоит: цена нулевая', () => {
      expect(keepPrice(keepWeights, { fuel: KEEP_FUEL, rivalFuel: 10 })).toBe(0);
      expect(keepPrice(keepWeights, { fuel: 20, rivalFuel: 20 })).toBe(0);
    });

    it('тонкая колода делает трату дороже, и тем сильнее, чем она тоньше', () => {
      const middle = keepPrice(keepWeights, { fuel: 5, rivalFuel: 5 });
      const thin = keepPrice(keepWeights, { fuel: 1, rivalFuel: 1 });

      expect(middle).toBeGreaterThan(0);
      expect(thin).toBeGreaterThan(middle);
    });

    it('соперник по колоде впереди добавляет к цене карты', () => {
      const equal = keepPrice(keepWeights, { fuel: 4, rivalFuel: 4 });
      const behind = keepPrice(keepWeights, { fuel: 4, rivalFuel: 14 });

      expect(behind).toBeGreaterThan(equal);
    });

    it('ген выключен — прежнее поведение', () => {
      expect(keepPrice({ ...keepWeights, keep: 0 }, { fuel: 0, rivalFuel: 20 })).toBe(0);
    });
  });
});
