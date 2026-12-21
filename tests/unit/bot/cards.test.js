import { describe, expect, it } from 'vitest';
import {
  cardPromise,
  cardTags,
  effectWorth,
  handContext,
  optionWorth,
} from '../../../bot/play/cards.js';
import { cardById, resourceTags } from '../../../bot/play/pool.js';
import { bonusOutcomes } from '../../../bot/play/counting.js';
import { genesOf } from '../../../bot/play/policy.js';
import { card as fixtureCard, createState, fighter, player } from '../../fixtures/state.js';

/**
 * Оценка своих карт и умений: сколько свойство стоит и что даёт. Проверяем на **реальном контенте** —
 * варианты «Трёх обещаний» Ифрита, пороги и метки Снежной королевы: если числа карты поменяют, тест это
 * увидит. Плюс синтетические правила: так проверены ветки таблицы, которых у героев пула пока нет.
 */
const worth = (cardId, optionId) => optionWorth(cardById(cardId), optionId);

/** Карта-заготовка: правила момента `picked` для одного варианта свойства. */
const card = (then, when = [{ fact: 'PICKED', params: { is: 'pick' } }]) => ({
  id: 'test_01',
  options: [{ id: 'pick', text: 'вариант' }],
  rules: [{ moment: 'picked', when, then }],
});

describe('оценка свойства: контент', () => {
  it('Ифрит: «Три обещания» — добор двух карт дороже лечения и шага', () => {
    expect(worth('ifrit_11', 'draw')).toMatchObject({ value: 3, cost: 0, known: true });
    expect(worth('ifrit_11', 'heal')).toMatchObject({ value: 2, cost: 0, known: true });
    expect(worth('ifrit_11', 'step').value).toBeLessThan(worth('ifrit_11', 'draw').value);
  });

  it('Дороти: «Распутье» после битвы — варианты стоят по-разному', () => {
    expect(worth('dorothy_04', 'heal')).toMatchObject({ value: 2, cost: 0, known: true });
    expect(worth('dorothy_04', 'push').value).toBeGreaterThan(worth('dorothy_04', 'draw').value);
  });

  it('незнакомый вариант не оценивается: политика сыграет его как раньше', () => {
    expect(worth('ifrit_11', 'нет-такого')).toEqual({ value: 0, cost: 0, known: false });
    expect(optionWorth(null, 'draw')).toEqual({ value: 0, cost: 0, known: false });
  });
});

describe('оценка свойства: таблица действий', () => {
  it('польза: действие, добор, урон чужому и лечение своего', () => {
    expect(optionWorth(card([{ action: 'SET_ACTIONS', delta: 1 }]), 'pick').value).toBe(3);
    expect(
      optionWorth(card([{ action: 'SET_TURN_BONUS', key: 'attack', delta: 2 }]), 'pick').value,
    ).toBe(1);
    expect(optionWorth(card([{ action: 'SET_CARDS', op: 'draw', count: 2 }]), 'pick').value).toBe(
      3,
    );
    expect(optionWorth(card([{ action: 'SET_MOVEMENT', op: 'open' }]), 'pick').value).toBe(1.5);
    // длинный шаг, проход сквозь строй и проход с уроном/кражей оценка читает из самого действия
    expect(
      optionWorth(
        card([
          {
            action: 'SET_MOVEMENT',
            op: 'open',
            budget: 4,
            throughEnemies: true,
            damageOnPass: 1,
            healOnPass: 1,
          },
        ]),
        'pick',
      ).value,
    ).toBe(4.75);
    expect(optionWorth(card([{ action: 'REVIVE_FIGHTER', group: 'crow' }]), 'pick').value).toBe(4);
    // урон чужому бойцу: сторона выведена из переменной факта FIGHTERS
    expect(
      optionWorth(
        card(
          [{ action: 'SET_HEALTH', fighterIds: '$foes', delta: -2 }],
          [
            { fact: 'PICKED', params: { is: 'pick' } },
            { fact: 'FIGHTERS', params: { side: 'opponent' }, var: 'foes' },
          ],
        ),
        'pick',
      ).value,
    ).toBe(4);
    // лечение своего героя
    expect(
      optionWorth(
        card(
          [{ action: 'SET_HEALTH', fighterIds: '$heroes', delta: 2 }],
          [
            { fact: 'PICKED', params: { is: 'pick' } },
            { fact: 'FIGHTERS', params: { side: 'self' }, var: 'heroes' },
          ],
        ),
        'pick',
      ).value,
    ).toBe(2);
  });

  it('цена: трата ресурса, своя карта, свой боец и сброс с колоды', () => {
    expect(
      optionWorth(
        card([{ action: 'SET_ITEM', group: 'coil', from: 'active', to: 'inactive', count: 2 }]),
        'pick',
      ).cost,
    ).toBe(2);
    expect(optionWorth(card([{ action: 'SET_CARDS', op: 'discard', count: 1 }]), 'pick').cost).toBe(
      1.5,
    );
    // с колоды дешевле: верхняя карта и так ушла бы
    expect(
      optionWorth(card([{ action: 'SET_CARDS', op: 'discard', from: 'deck', count: 1 }]), 'pick')
        .cost,
    ).toBe(0.5);
    expect(
      optionWorth(card([{ action: 'SET_HEALTH', fighterIds: '$mine', delta: -1 }]), 'pick').cost,
    ).toBe(1);
    // сброс чужой руки — польза, а не цена
    expect(
      optionWorth(
        card([{ action: 'SET_CARDS', op: 'discard', side: 'opponent', count: 1 }]),
        'pick',
      ),
    ).toMatchObject({ value: 1.5, cost: 0 });
  });

  it('уничтожение чужой карты из сброса считается по discardWorth, а не константой', () => {
    const destroy = card([
      { action: 'SET_CARDS', op: 'destroy', side: 'opponent', from: 'discard', count: 1 },
    ]);
    // без контекста — базовая цена, с геном — та же цена, что у сброса из руки
    expect(optionWorth(destroy, 'pick').value).toBe(1.5);
    expect(optionWorth(destroy, 'pick', { genes: { discardWorth: 2 } }).value).toBe(3);
  });

  it('обмен значениями сохраняет знак: слабая чужая карта — не повод меняться', () => {
    const swap = card([{ action: 'SET_COMBAT', op: 'swapValues' }]);
    // чужая карта 5 против нашей 2 → +3, половина в шкалу; обратный размен — минус
    expect(optionWorth(swap, 'pick', { combatMine: 2, combatTheirs: 5 }).value).toBeCloseTo(1.5);
    expect(optionWorth(swap, 'pick', { combatMine: 5, combatTheirs: 2 }).value).toBeCloseTo(-1.5);
  });

  it('незнакомое действие даёт ноль: оценка не выдумывается', () => {
    expect(optionWorth(card([{ action: 'SET_TARGETING', op: 'open' }]), 'pick')).toMatchObject({
      value: 0,
      cost: 0,
      known: false,
    });
  });
});

describe('ресурсы героя', () => {
  it('метки карты совпадают с ресурсом героя: у Снежной королевы это осколок', () => {
    expect([...resourceTags('snow-queen')]).toEqual(['shard']);
    expect([...cardTags(cardById('snow-queen_06'))]).toEqual(['shard']);
    // у Анубиса ресурс — предмет «пелена» и тег весов; в Set обязан попасть id тега, а не `[object Object]`
    expect([...resourceTags('anubis')]).toContain('shroud');
    expect([...resourceTags('anubis')]).toContain('scales');
    expect([...resourceTags('anubis')]).not.toContain('[object Object]');
    expect(cardTags(cardById('anubis_01')).size).toBe(0);
  });
});

/**
 * Обещание карты (`cardPromise`): условия проверяет **движок** (`runConditions`), поэтому проверяем не
 * пересказ текста карты, а совпадение с тем, что исполнит движок. Цели боя подставляются заранее —
 * до объявления карты факты `COMBAT` проверить нечем.
 */
describe('обещание карты: условия её же правил', () => {
  const stateOf = () => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const anubis = player(state, '0');
    anubis.heroId = 'anubis';
    anubis.fighters[0].id = 'anubis'; // в фикстуре герой зовётся alpha
    return state;
  };
  const target = { fighterId: 'beta', playerId: '1' };

  it('Анубис: «Кара стража» — 6 в покое и 4 после шага', () => {
    const state = stateOf();
    const card = cardById('anubis_01');
    expect(card.value).toBe(4);
    expect(cardPromise(card, state, '0').strength).toBe(6);

    player(state, '0').fighters[0].movedThisTurn = true;
    expect(cardPromise(card, state, '0').strength).toBe(4);
  });

  it('Анубис: «Печать Маат» больше не зависит от размера чужой руки', () => {
    const state = stateOf();
    const spell = cardById('anubis_03');
    const thin = cardPromise(spell, state, '0').worth;

    player(state, '1').hand.cards = [
      ...player(state, '1').hand.cards,
      fixtureCard({ id: 'b1' }),
      fixtureCard({ id: 'b2' }),
      fixtureCard({ id: 'b3' }),
    ];
    const fat = cardPromise(spell, state, '0').worth;

    expect(fat).toBe(thin);
  });

  it('Анубис: «Немой приговор» бьёт на 7 при руке врага 2 и меньше, при трёх — только 3', () => {
    const state = stateOf();
    const verdict = cardById('anubis_06');
    // одна карта в руке врага — приговор срабатывает: 3 карты + 4 урона герою
    expect(cardPromise(verdict, state, '0').strength).toBe(7);

    player(state, '1').hand.cards = [
      ...player(state, '1').hand.cards,
      fixtureCard({ id: 'b1' }),
    ];
    // две карты — новый порог: приговор всё ещё срабатывает
    expect(cardPromise(verdict, state, '0').strength).toBe(7);

    player(state, '1').hand.cards = [
      ...player(state, '1').hand.cards,
      fixtureCard({ id: 'b2' }),
    ];
    expect(cardPromise(verdict, state, '0').strength).toBe(3);
  });

  it('Анубис: «Амат разрывает» дороже, когда ответить нечем', () => {
    const state = stateOf();
    const rend = cardById('anubis_14');
    const thin = cardPromise(rend, state, '0').worth;

    player(state, '1').hand.cards = [
      ...player(state, '1').hand.cards,
      fixtureCard({ id: 'b1' }),
      fixtureCard({ id: 'b2' }),
      fixtureCard({ id: 'b3' }),
    ];
    // вторая защита почти наверняка есть: защитник теряет карту, но бой не проигрывает
    expect(thin).toBeGreaterThan(cardPromise(rend, state, '0').worth);
  });

  it('Анубис: «Чёрное зеркало» копирует усиление врага из остатка его колоды', () => {
    const state = stateOf();
    player(state, '1').heroId = 'ifrit';
    const mirror = cardById('anubis_04');
    // сила = ожидаемое усиление чужой карты + своя надбавка 1, а не голая единица
    const mean = bonusOutcomes(state, '0').reduce((sum, entry) => sum + entry.value * entry.chance, 0);
    expect(cardPromise(mirror, state, '0').strength).toBeCloseTo(mean + 1, 5);
  });

  it('Анубис: «Зыбучая западня» бьёт на 7, если цель стоит на песке', () => {
    const state = stateOf();
    state.map.nodes.find(node => node.id === 10).terrain = 'desert';
    const storm = cardById('anubis_02');
    expect(storm.value).toBe(5);

    // 5 картой + 2 урона свойством: цель считается задетой, поэтому число карты растёт на урон
    expect(cardPromise(storm, state, '0', { target }).strength).toBe(7);
    state.map.nodes.find(node => node.id === 10).terrain = 'forest';
    expect(cardPromise(storm, state, '0', { target }).strength).toBe(5);
  });

  it('Анубис: «Обряд бальзамирования» обещает возврат карты эффекта из сброса', () => {
    const state = stateOf();
    const card = cardById('anubis_07'); // карта без привязки: играется и за Анубиса, и за Амат
    expect(card.title).toBe('Обряд бальзамирования');
    expect(card.value).toBe(3);
    // возврат карты из сброса числа боя не меняет: обещание равно напечатанному значению
    expect(cardPromise(card, state, '0').strength).toBe(3);

    // карта эффекта в сбросе — свойство срабатывает: это и есть «не впустую» (`effectWorth.fires`)
    const dry = effectWorth(card, state, '0', { target });
    player(state, '0').discard.cards = [fixtureCard({ id: 'anubis_09', type: 'effect' })];
    const ready = effectWorth(card, state, '0', { target });

    expect(ready.fires).toBeGreaterThan(dry.fires);
  });

  it('чужую карту боя обещание не подглядывает: «Чёрное зеркало» без вскрытия обещает только свой +1', () => {
    const state = stateOf();
    state.combat = {
      stage: 'defense',
      attackerPlayerId: '1',
      defenderPlayerId: '0',
      attackCard: { id: 'hidden', value: 3, bonus: 4 },
      defenseCard: null,
    };
    // копию усиления чужой карты защитник ещё не видит (§13) — иначе обещание было бы 4 + 1;
    // но «+1» из текста известен всегда, его и обещаем
    expect(cardPromise(cardById('anubis_04'), state, '0', { open: true }).strength).toBe(1);
  });

  it('незнакомая или пустая карта обещаний не даёт', () => {
    const state = stateOf();
    expect(cardPromise(null, state, '0')).toEqual({ strength: 0, worth: 0, deferred: 0 });
    // `ifrit_01` — карта без свойств: её число остаётся напечатанным
    const plain = cardById('ifrit_01');
    expect(cardPromise(plain, state, '0')).toEqual({
      strength: plain.value,
      worth: 0,
      deferred: 0,
    });
  });
});

/**
 * Польза эффектной карты (`effectWorth`): «кинуть впустую» — это сыграть карту, у которой ни одно
 * правило не выполняется. Такую карту политика получает с весом 0 (вето), поэтому она остаётся в руке
 * до момента, когда свойство сработает.
 */
describe('польза эффекта: карта впустую не играется', () => {
  const stateOf = () => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const hero = player(state, '0');
    hero.heroId = 'ifrit';
    hero.fighters[0].id = 'ifrit'; // в фикстуре герой зовётся alpha
    return state;
  };

  it('Ифрит: «Пепельный ветер» горит на пепле — без духов шаг длиннее, чем с роем', () => {
    const state = stateOf();
    const card = cardById('ifrit_10');

    // духов нет: мёртвых трое, «мёртвых + 2» упирается в потолок 4 — карта не впустую
    const empty = effectWorth(card, state, '0');
    expect(empty.known).toBe(true);
    expect(empty.fires).toBeGreaterThan(0);
    expect(empty.value).toBeGreaterThan(0);

    // три живых духа — мёртвых ноль: шаг короче (2 клетки), и оценка это видит — бюджет читается
    // из самого действия (`SET_MOVEMENT`), как и проход сквозь строй с уроном и кражей
    for (const id of ['ash_1', 'ash_2', 'ash_3']) {
      player(state, '0').fighters.push(
        fighter({
          id,
          name: id,
          type: 'assistant',
          group: 'ash',
          currentPosition: 5,
          currentHp: 1,
        }),
      );
    }

    const swarm = effectWorth(card, state, '0');
    expect(swarm.fires).toBeGreaterThan(0);
    expect(swarm.value).toBeLessThan(empty.value);
  });

  it('Снежная королева: карта не срабатывает, пока герой заморожен', () => {
    const state = stateOf();
    const card = cardById('snow-queen_11');
    player(state, '0').fighters[0].id = 'snow-queen';

    expect(effectWorth(card, state, '0').fires).toBeGreaterThan(0);

    player(state, '0').fighters[0].frozen = true;
    expect(effectWorth(card, state, '0').fires).toBe(0);
  });

  it('Ифрит: «Сжечь всех дотла» считает урон по владельцу каждого бойца в радиусе', () => {
    const state = stateOf();
    const card = cardById('ifrit_13');
    // фикстура: свой боец на 9, чужой на 10, герой-Ифрит на 8 — оба в двух шагах
    const worth = effectWorth(card, state, '0');

    expect(worth.fires).toBeGreaterThan(0);
    // чужому 2 урона — по 2 за здоровье, своему 2 — цена по 1: польза и цена порознь,
    // поэтому своя часть не прячется за чужой
    expect(worth.value).toBe(4);
    expect(worth.cost).toBe(2);
  });

  it('карта без правил не наказывается: `known: false` — оценка не выдумывается', () => {
    const state = stateOf();
    expect(effectWorth({ id: 'unknown', type: 'effect' }, state, '0')).toEqual({
      value: 0,
      cost: 0,
      fires: 0,
      known: false,
      ruleFires: [],
    });
    expect(effectWorth(cardById('ifrit_01'), state, '0').known).toBe(false);
  });

  it('Дороти: «Зелёные очки» видят соседнего Тото и дают урон только с ним', () => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const hero = player(state, '0');
    hero.heroId = 'dorothy';
    hero.fighters[0].id = 'dorothy';
    hero.fighters[0].currentPosition = 8;
    hero.fighters = [hero.fighters[0]];
    const glasses = cardById('dorothy_09');

    const alone = effectWorth(glasses, state, '0');
    hero.fighters.push(
      fighter({
        id: 'toto',
        name: 'Тото',
        type: 'assistant',
        group: 'toto',
        currentPosition: 9,
        currentHp: 6,
      }),
    );
    const paired = effectWorth(glasses, state, '0');

    expect(paired.value).toBeGreaterThan(alone.value);
  });
});

/**
 * Экономика руки: добор — не всегда польза.
 *
 * Карта сверх лимита руки уходит в сброс в конце хода, то есть колода сожжена, а карта не сыграна. Добор
 * **противнику** — подарок (его карты его и усиливают), и только перебор его руки или пустая его колода
 * превращают принудительный добор в мой плюс: за карту, которой не нашлось, все его бойцы получают
 * `rules.exhaustionDamage`. Сторона берётся из самого действия: `side`, `of: 'opponent'` или переменная
 * факта `FIGHTERS { side }` — без этого знак пользы зависел от того, как правило записано.
 */
describe('экономика руки: чья рука наполняется и что с лишними картами', () => {
  const ruleCard = then => ({
    id: 'test_02',
    options: [{ id: 'pick', text: 'вариант' }],
    rules: [{ moment: 'picked', when: [{ fact: 'PICKED', params: { is: 'pick' } }], then }],
  });
  const economy = (patch = {}) => ({
    hand: 3,
    limit: 7,
    rivalHand: 2,
    rivalLimit: 7,
    rivalDeck: 4,
    rivalMaterial: 1,
    exhaust: 2,
    ...patch,
  });

  it('добор себе: польза только той части, что влезает в лимит руки', () => {
    const draw = ruleCard([{ action: 'SET_CARDS', op: 'draw', count: 2 }]);

    expect(optionWorth(draw, 'pick', economy())).toMatchObject({ value: 3, cost: 0 });
    // рука 6 из 7: одна карта влезет, вторая сгорит в конце хода — та же цена, что сброс с колоды
    expect(optionWorth(draw, 'pick', economy({ hand: 6 }))).toMatchObject({
      value: 1.5,
      cost: 0.5,
    });
    // без контекста — прежняя цена за карту
    expect(optionWorth(draw, 'pick').value).toBe(3);
  });

  it('добор противнику — цена, а не польза', () => {
    const gift = ruleCard([{ action: 'SET_CARDS', of: 'opponent', op: 'draw', count: 2 }]);

    expect(optionWorth(gift, 'pick')).toMatchObject({ value: 0, cost: 3 });
    expect(optionWorth(gift, 'pick', economy())).toMatchObject({ value: 0, cost: 3 });
    // …кроме перебора его руки: карты сверх лимита сгорят у него
    expect(optionWorth(gift, 'pick', economy({ rivalHand: 6 }))).toMatchObject({
      value: 1.5,
      cost: 1.5,
    });
  });

  it('бомба истощения: принудительный добор на пустой колоде бьёт всех его бойцов', () => {
    const gift = ruleCard([{ action: 'SET_CARDS', of: 'opponent', op: 'draw', count: 2 }]);

    // 2 урона за карту, каждая по цене 2 за hp героя: 8 единиц — дороже любой карты
    expect(optionWorth(gift, 'pick', economy({ rivalDeck: 0 }))).toMatchObject({
      value: 8,
      cost: 0,
    });
    // помощники в материале стороны стоят половину
    expect(optionWorth(gift, 'pick', economy({ rivalDeck: 0, rivalMaterial: 1.5 })).value).toBe(12);
  });

  it('сброс чужой карты по `of` — польза: сторона читается из действия, а не только из переменной', () => {
    // «Клёв в темноте» Снежной королевы: в правиле `picked` стоит `of: 'opponent'`
    const peek = ruleCard([{ action: 'SET_CARDS', of: 'opponent', op: 'discard', count: 1 }]);

    expect(optionWorth(peek, 'pick')).toMatchObject({ value: 1.5, cost: 0 });
  });

  it('через `effectWorth`: полная рука обесценивает добор в самой карте', () => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const effect = {
      id: 'draw_two',
      type: 'effect',
      value: 2,
      bonus: 1,
      rules: [{ moment: 'effect', then: [{ action: 'SET_CARDS', op: 'draw', count: 2 }] }],
    };

    const roomy = effectWorth(effect, state, '0');
    player(state, '0').hand.cards.push(
      ...Array.from({ length: 4 }, (_, index) => fixtureCard({ id: `extra_${index}` })),
    );
    const choked = effectWorth(effect, state, '0');

    expect(roomy.value).toBeGreaterThan(choked.value);
    expect(choked.cost).toBeGreaterThan(0);
  });
});

/**
 * Запас защит — часть экономики руки (`handContext`): считаются карты, которыми можно ответить на удар,
 * и в руке, и в невышедшей колоде. От этого числа зависит вес атаки гибридом (`policy.js: stockFactor`).
 */
describe('экономика руки: запас защит', () => {
  it('защиты и гибриды считаются в руке и колоде, атаки и эффекты — нет', () => {
    const zone = list => ({ visibility: [], cards: list });
    const state = createState({
      players: [
        {
          id: '0',
          name: 'Атака',
          order: 1,
          deck: zone([
            fixtureCard({ id: 'deck_defense', type: 'defense', value: 3 }),
            fixtureCard({ id: 'deck_attack', type: 'attack', value: 4 }),
            fixtureCard({ id: 'deck_hybrid', type: 'hybrid', value: 3 }),
          ]),
          hand: zone([
            fixtureCard({ id: 'hand_hybrid', type: 'hybrid', value: 4 }),
            fixtureCard({ id: 'hand_attack', type: 'attack', value: 5 }),
            fixtureCard({ id: 'hand_effect', type: 'effect', value: 0 }),
          ]),
          discard: zone([]),
          fighters: [fighter({ id: 'hero_a', currentPosition: 1, currentHp: 12, startHp: 12 })],
        },
        {
          id: '1',
          name: 'Ответ',
          order: 2,
          deck: zone([fixtureCard({ id: 'rival_card', type: 'defense', value: 3 })]),
          hand: zone([fixtureCard({ id: 'rival_hand', type: 'attack', value: 4 })]),
          discard: zone([]),
          fighters: [fighter({ id: 'hero_b', currentPosition: 4, currentHp: 12, startHp: 12 })],
        },
      ],
    });

    const economy = handContext(state, '0');

    // гибрид в руке, защита и гибрид в колоде: это и есть запас, которым отвечать на удары
    expect(economy.defenses).toBe(1);
    expect(economy.deckDefenses).toBe(2);
    expect(economy.hand).toBe(3);
    // чужая рука считается отдельно: по ней политика решает, ждать ответа или давить
    expect(economy.rivalHand).toBe(1);
  });
});

/**
 * Скрытые числа боя и ветки, которые обещание не видело (`.docs/bot-strategies.md`, «Стратегии по
 * героям»): усиление чужой карты (весы Анубиса), свойства чужой карты (отмены), польза ветки `picked`
 * (урон и толчок) и окно номера действия (`AP { action }`).
 */
describe('обещание карты: скрытые числа и отложенные ветки', () => {
  /** Анубис с целой пеленой и целью в дистанции удара. */
  const anubisState = rivalId => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const anubis = player(state, '0');
    anubis.heroId = 'anubis';
    anubis.fighters[0].id = 'anubis';
    anubis.items = [{ id: 'shroud', group: 'shroud', name: 'Пелена', state: 'active' }];
    player(state, '1').heroId = rivalId;
    return state;
  };
  const target = { fighterId: 'beta', playerId: '1' };

  it('Анубис: весы обещают обе половины, взвешивая их вероятностями', () => {
    // «Врата Дуата»: Помилование обнуляет чужую карту (2), Наказание отменяет её свойства (3). Какая половина
    // сработает, зависит от усиления чужой карты, поэтому ценность — между двумя половинами
    const light = cardPromise(cardById('anubis_05'), anubisState('dorothy'), '0', { target });
    const heavy = cardPromise(cardById('anubis_05'), anubisState('anubis'), '0', { target });

    expect(light.worth).toBeGreaterThan(2);
    expect(light.worth).toBeLessThan(3);
    // тяжёлая чужая колода чаще включает Наказание — она и ценнее
    expect(heavy.worth).toBeGreaterThan(light.worth);
    expect(heavy.worth).toBeLessThanOrEqual(3);
  });

  it('Анубис: «Чёрное зеркало» берёт усиление чужой карты из распределения по остатку колоды', () => {
    const state = anubisState('anubis');
    const shroud = cardById('anubis_04');
    expect(shroud.value).toBe(0);

    // значение карты становится усилением чужой карты +1, а «Наказание» добавляет ещё +2, когда чужое
    // усиление строго больше нашего (у «Санава» бонус 2) — оба исхода взвешены их вероятностями
    const outcomes = bonusOutcomes(state, '0');
    const mean = outcomes.reduce((sum, entry) => sum + entry.chance * entry.value, 0);
    const over = outcomes
      .filter(entry => entry.value > shroud.bonus)
      .reduce((sum, entry) => sum + entry.chance, 0);

    expect(cardPromise(shroud, state, '0', { target }).strength).toBeCloseTo(
      mean + 1 + 2 * over,
      5,
    );
  });

  it('Ифрит: ветка `picked` даёт урон и толчок — «Вспышка гнева» больше не ноль', () => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const ifrit = player(state, '0');
    ifrit.heroId = 'ifrit';
    ifrit.fighters[0].id = 'ifrit';
    // сосед Ифрита — чужой боец: окно выбора бойца открывается, урон и сдвиг идут в `picked`
    const beta = player(state, '1').fighters[0];
    beta.currentPosition = 9;

    const worth = effectWorth(cardById('ifrit_09'), state, '0', { target });

    // 2 урона чужому бойцу (2 за hp) плюс сдвиг его до двух клеток
    expect(worth.value).toBeGreaterThanOrEqual(4);
  });

  it('Ифрит: «Три обещания» обещают лучший вариант — добор двух карт', () => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const ifrit = player(state, '0');
    ifrit.heroId = 'ifrit';
    ifrit.fighters[0].id = 'ifrit';

    expect(effectWorth(cardById('ifrit_11'), state, '0').value).toBeGreaterThanOrEqual(3);
  });

  it('Ифрит: «Дымная завеса» видит мёртвых духов и снижает чужую карту', () => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const ifrit = player(state, '0');
    ifrit.heroId = 'ifrit';
    ifrit.fighters[0].id = 'ifrit';
    ifrit.fighters = [
      ifrit.fighters[0],
      ...[1, 2, 3].map(index =>
        fighter({
          id: `ash_${index}`,
          name: `Дух ${index}`,
          type: 'assistant',
          group: 'ash',
          currentPosition: 8,
          currentHp: 1,
        }),
      ),
    ];
    const veil = cardById('ifrit_07');

    const allAlive = cardPromise(veil, state, '0');
    ifrit.fighters = [ifrit.fighters[0]];
    const allDead = cardPromise(veil, state, '0');

    expect(allDead.worth).toBeGreaterThan(allAlive.worth);
    expect(allDead.worth).toBeGreaterThan(0);
  });

  it('номер действия: «Счёт ударов» обещает своё окно, а не чужое', () => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const ifrit = player(state, '0');
    ifrit.heroId = 'ifrit';
    ifrit.fighters[0].id = 'ifrit';
    // колода соперника известна: без неё нечего оценивать («есть ли у его карты свойства»)
    player(state, '1').heroId = 'anubis';
    // ход из трёх действий
    state.turn.actionsTotal = 3;

    // карта объявляется первым действием: окно «второго действия» (action 2) ещё впереди,
    // значит отмена обещается не этой карте — она уходит в `deferred`
    state.turn.actionsLeft = 3;
    const first = cardPromise(cardById('ifrit_12'), state, '0', { target });
    expect(first.deferred).toBeGreaterThan(0);

    // объявляется вторым — окно наступило (карта сама тратит действие), обещание принадлежит ей
    state.turn.actionsLeft = 2;
    const second = cardPromise(cardById('ifrit_12'), state, '0', { target });
    expect(second.worth).toBeGreaterThan(first.worth);
    expect(second.deferred).toBe(0);

    // третьим действием после шага карта бьёт на 7 (+2 к пятёрке)
    state.turn.actionsLeft = 1;
    ifrit.fighters[0].movedThisTurn = true;
    expect(cardPromise(cardById('ifrit_12'), state, '0', { target }).strength).toBe(7);
  });

  it('Анубис: «Книга мёртвых» бьёт на число карт эффектов в сбросе — урон переменной', () => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const anubis = player(state, '0');
    anubis.heroId = 'anubis';
    anubis.fighters[0].id = 'anubis';
    const hall = cardById('anubis_11');
    const effects = count =>
      (anubis.discard = {
        visibility: [],
        cards: Array.from({ length: count }, (_, index) => ({
          id: 'anubis_09',
          instanceId: `effect_${index}`,
          type: 'effect',
        })),
      });

    // урон приходит полем `damage`, а не `delta`: без этой ветки карта стоила ноль (было 140 розыгрышей
    // с пользой 0, §74). Цена единицы урона — ген `damageHp` (у Анубиса он мог измениться эволюцией)
    const damageHp = genesOf('anubis').damageHp;
    effects(3);
    expect(effectWorth(hall, state, '0').value).toBeCloseTo(3 * damageHp, 3);
    // пустой сброс: срабатывает вторая ветка правила — ровно 1 урон
    effects(0);
    expect(effectWorth(hall, state, '0').value).toBeCloseTo(damageHp, 3);
  });

  it('Снежная королева: «Холодный расчёт» обещает действие, только если ворона погибнет', () => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const queen = player(state, '0');
    queen.heroId = 'snow-queen';
    queen.fighters[0].id = 'snow-queen';
    const crow = {
      ...queen.fighters[1],
      id: 'crow',
      type: 'assistant',
      group: 'crow',
      currentHp: 1,
      startHp: 6,
      currentPosition: 9,
    };
    queen.fighters.push(crow);
    const sacrifice = cardById('snow-queen_08');

    // 1 hp: урон карты в 1 добивает ворону, значит ветка `lost` (+1 действие) сбудется
    expect(cardPromise(sacrifice, state, '0', { target }).worth).toBeGreaterThan(0);

    // 4 hp: тот же урон не убивает, обещания нет
    crow.currentHp = 4;
    expect(cardPromise(sacrifice, state, '0', { target }).worth).toBe(0);
  });
});

/**
 * `SET_CARDS { op: 'move' }` из сброса в колоду — не «мелкая польза»: у Снежной королевы сброс считает
 * осколки, и карта, ушедшая из него, роняет порог («Кристальный резонанс» платит своим же умением).
 */
describe('оценка действия: карта из сброса обратно в колоду', () => {
  const effect = then => ({
    id: 'move_back',
    type: 'effect',
    rules: [{ moment: 'effect', then }],
  });

  it('возврат в колоду стоит, а не приносит', () => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const worth = effectWorth(
      effect([{ action: 'SET_CARDS', op: 'move', from: 'discard', to: 'deck', count: 1 }]),
      state,
      '0',
    );

    expect(worth.cost).toBeGreaterThan(0);
    expect(worth.value).toBe(0);
  });

  it('возврат в руку — наоборот, польза', () => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const worth = effectWorth(
      effect([{ action: 'SET_CARDS', op: 'move', from: 'discard', to: 'hand', count: 1 }]),
      state,
      '0',
    );

    expect(worth.value).toBeGreaterThan(0);
  });
});

/**
 * Ослепление у Евы — не просто «резать дальность»: половина её колоды бьёт по ослеплённому, а
 * «Тыгыдык в три ночи» вешает статус каждому, через кого прошла. Проверяем оба недочёта, которые
 * нашлись при разборе (m01226): связка в руке не учитывалась, а потолок 2 уравнивал одного и всех.
 */
describe('Ева: ослепление как связка', () => {
  /** Линия 1—2—3—4—5—6 одной земли: и дистанции, и «область Евы» считаются по ней. */
  const lineMap = count => ({
    id: 'line',
    name: 'Line',
    nodes: Array.from({ length: count }, (_, index) => ({
      id: index + 1,
      neighbors: [index, index + 2].filter(id => id >= 1 && id <= count),
      terrain: 'desert',
      x: index,
      y: 0,
    })),
  });

  /** Ева на первой клетке, чужие бойцы — на перечисленных, рука — из id. */
  const evaState = ({ foes, handIds }) => {
    const state = createState({
      map: lineMap(6),
      turn: { index: 1, playerId: '0', actionsLeft: 2 },
    });
    const mine = player(state, '0');
    mine.heroId = 'eva';
    mine.hand = {
      visibility: [],
      cards: handIds.map(id => fixtureCard({ id, title: id, type: 'attack', value: 3, bonus: 2 })),
    };
    mine.fighters = [
      fighter({
        id: 'eva',
        name: 'Eva',
        type: 'hero',
        currentPosition: 1,
        currentHp: 9,
        attackRange: 1,
        move: 3,
      }),
    ];
    const foe = player(state, '1');
    foe.heroId = 'anubis';
    foe.fighters = foes.map((cell, index) =>
      fighter({
        id: `foe_${index}`,
        name: `Foe${index}`,
        type: 'hero',
        currentPosition: cell,
        currentHp: 10,
        attackRange: 3,
      }),
    );
    return state;
  };

  it('слепота дороже, когда в руке лежит карта «по ослеплённому»', () => {
    const plain = effectWorth(cardById('eva_13'), evaState({ foes: [2], handIds: ['eva_06'] }), '0');
    const setup = effectWorth(cardById('eva_13'), evaState({ foes: [2], handIds: ['eva_02'] }), '0');

    expect(setup.value).toBeGreaterThanOrEqual(plain.value + 1);
  });

  it('карта, которая только ставит слепоту, цену связки не получает', () => {
    // «Шерсть в твоём стакане» сама вешает статус — она не «продолжатель», и добавки к слепоте не даёт
    const plain = effectWorth(cardById('eva_13'), evaState({ foes: [2], handIds: ['eva_06'] }), '0');
    const setter = effectWorth(cardById('eva_13'), evaState({ foes: [2], handIds: ['eva_03'] }), '0');

    expect(setter.value).toBe(plain.value);
  });

  it('«Пирожочек с начинкой» в руке тоже считается связкой', () => {
    const plain = effectWorth(cardById('eva_13'), evaState({ foes: [2], handIds: ['eva_06'] }), '0');
    const setup = effectWorth(cardById('eva_13'), evaState({ foes: [2], handIds: ['eva_09'] }), '0');

    expect(setup.value).toBeGreaterThanOrEqual(plain.value + 1);
  });

  it('«Тыгыдык» ценит трёх ослеплённых втрое выше одного', () => {
    const one = effectWorth(cardById('eva_11'), evaState({ foes: [3], handIds: [] }), '0');
    const three = effectWorth(cardById('eva_11'), evaState({ foes: [3, 4, 5], handIds: [] }), '0');

    expect(three.value - one.value).toBeGreaterThan(2);
  });

  it('«Сюрприз в тапках» считает свою слепоту ценой, а не только пользой', () => {
    const withoutAlly = evaState({ foes: [2], handIds: [] });
    const withAlly = evaState({ foes: [2], handIds: [] });
    player(withAlly, '0').fighters.push(
      fighter({
        id: 'ally',
        name: 'Свой',
        type: 'assistant',
        currentPosition: 4,
        currentHp: 1,
        attackRange: 1,
        move: 2,
      }),
    );

    const plain = effectWorth(cardById('eva_13'), withoutAlly, '0');
    const friendly = effectWorth(cardById('eva_13'), withAlly, '0');

    expect(friendly.value).toBeLessThan(plain.value);
  });

  it('«Сюрприз в тапках» считает союзника по команде такой же ценой, как и своего', () => {
    const base = evaState({ foes: [2], handIds: [] });
    player(base, '0').team = 'red';
    player(base, '1').team = 'blue';

    const withAlly = evaState({ foes: [2], handIds: [] });
    player(withAlly, '0').team = 'red';
    player(withAlly, '1').team = 'blue';
    withAlly.players.push({
      id: '2',
      name: 'Союзник',
      order: 3,
      placementReady: true,
      team: 'red',
      deck: { visibility: [], cards: [] },
      hand: { visibility: [], cards: [] },
      discard: { visibility: [], cards: [] },
      fighters: [
        fighter({
          id: 'ally',
          name: 'Ally',
          type: 'hero',
          currentPosition: 4,
          currentHp: 10,
          attackRange: 1,
          move: 2,
        }),
      ],
    });

    const plain = effectWorth(cardById('eva_13'), base, '0');
    const friendly = effectWorth(cardById('eva_13'), withAlly, '0');

    expect(friendly.value).toBeLessThan(plain.value);
  });

  it('«Пирожочек» обещает ветку picked: добор двух из трёх', () => {
    const state = evaState({ foes: [2], handIds: [] });
    player(state, '0').deck = {
      visibility: [],
      cards: [
        fixtureCard({ id: 'deck_1' }),
        fixtureCard({ id: 'deck_2' }),
        fixtureCard({ id: 'deck_3' }),
      ],
    };
    player(state, '1').fighters[0].statuses = {
      blinded: { until: 'sourceTurnEnd', by: '0', atTurn: 1 },
    };
    const target = { fighterId: 'foe_0', playerId: '1' };

    const plain = cardPromise(cardById('eva_09'), evaState({ foes: [2], handIds: [] }), '0', {
      target,
    });
    const promised = cardPromise(cardById('eva_09'), state, '0', { target });

    expect(promised.worth).toBeGreaterThan(plain.worth);
    expect(promised.worth).toBeGreaterThanOrEqual(3);
  });

  it('отложенный бонус атаки входит в силу следующей карты', () => {
    const state = evaState({ foes: [2], handIds: [] });
    const attack = cardById('eva_01');
    const plain = cardPromise(attack, state, '0').strength;

    state.turn.bonus.attack = 2;
    const boosted = cardPromise(attack, state, '0').strength;

    expect(plain).toBe(4);
    expect(boosted).toBe(6);
  });
});

/**
 * Проход сквозь чужих — снятие стены (m01451): цена зависит от того, сколько шагов она срезает, а не
 * от одного факта «сквозь строй можно». Полигон — кольцо: короткий путь 1—2—3—4—5 (4 шага) и обход
 * 2—6—7—8—5 (5 шагов). Тела на коротком пути дают обход, тела на обходе — ничего.
 */
describe('проход сквозь строй: цена стены', () => {
  const ringMap = {
    id: 'ring',
    name: 'Ring',
    nodes: [
      { id: 1, neighbors: [2], terrain: 'desert', x: 0, y: 0 },
      { id: 2, neighbors: [1, 3, 6], terrain: 'desert', x: 1, y: 0 },
      { id: 3, neighbors: [2, 4], terrain: 'desert', x: 2, y: 0 },
      { id: 4, neighbors: [3, 5], terrain: 'desert', x: 3, y: 0 },
      { id: 5, neighbors: [4, 8], terrain: 'desert', x: 4, y: 0 },
      { id: 6, neighbors: [2, 7], terrain: 'desert', x: 1, y: 1 },
      { id: 7, neighbors: [6, 8], terrain: 'desert', x: 2, y: 1 },
      { id: 8, neighbors: [7, 5], terrain: 'desert', x: 3, y: 1 },
    ],
  };

  /** Ева на 1, чужой герой на 5, чужие тела — на `wall`, свои — на `mineWall`. */
  const wallState = ({ wall = [], mineWall = [] } = {}) => {
    const state = createState({
      map: ringMap,
      turn: { index: 1, playerId: '0', actionsLeft: 2 },
    });
    const mine = player(state, '0');
    mine.heroId = 'eva';
    mine.fighters = [
      fighter({
        id: 'eva',
        name: 'Eva',
        type: 'hero',
        currentPosition: 1,
        currentHp: 9,
        attackRange: 1,
        move: 3,
      }),
      ...mineWall.map((cell, index) =>
        fighter({
          id: `own_${index}`,
          name: `Own${index}`,
          type: 'assistant',
          group: 'ash',
          currentPosition: cell,
          currentHp: 1,
          attackRange: 1,
          move: 3,
        }),
      ),
    ];
    const foe = player(state, '1');
    foe.heroId = 'anubis';
    foe.fighters = [
      ...wall.map((cell, index) =>
        fighter({
          id: `wall_${index}`,
          name: `Wall${index}`,
          type: 'assistant',
          group: 'amat',
          currentPosition: cell,
          currentHp: 4,
          attackRange: 1,
          move: 2,
        }),
      ),
      fighter({
        id: 'foe',
        name: 'Foe',
        type: 'hero',
        currentPosition: 5,
        currentHp: 10,
        attackRange: 2,
      }),
    ];
    return state;
  };

  // чужое тело стоит между героями (3 и 4) или на обходе (6 и 7): тел в обоих случаях два
  const blocking = { wall: [3, 4] };
  const detour = { wall: [6, 7] };

  it('стена на коротком пути делает «Тыгыдык» дороже ровно на срезанный шаг', () => {
    const throughDetour = effectWorth(cardById('eva_11'), wallState(detour), '0');
    const throughWall = effectWorth(cardById('eva_11'), wallState(blocking), '0');

    expect(throughWall.value).toBeCloseTo(throughDetour.value + 1, 5);
  });

  it('свои тела стеной не считаются: их проходят всегда', () => {
    const open = effectWorth(cardById('eva_11'), wallState(detour), '0');
    const own = effectWorth(cardById('eva_11'), wallState({ ...detour, mineWall: [3, 4] }), '0');

    expect(own.value).toBe(open.value);
  });

  it('карта без прохода сквозь чужих от стены не дорожает', () => {
    const open = effectWorth(cardById('ifrit_11'), wallState(detour), '0');
    const walled = effectWorth(cardById('ifrit_11'), wallState(blocking), '0');

    expect(walled.value).toBe(open.value);
  });
});

/**
 * Снежная королева — герой контроля: у неё два ответа, заморозка и снижение чужого лимита руки. Оба
 * в оценке были плоскими (1.5 и 0.5 на всё), поэтому карты контроля не игрались (m02201).
 */
describe('Снежная королева: цена контроля', () => {
  const control = (when, then) => ({
    id: 'sq_price',
    type: 'effect',
    rules: [{ moment: 'effect', when, then }],
  });
  const freeze = effect => {
    const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
    const foe = player(state, '1');
    Object.assign(foe.fighters[0], effect);
    return effectWorth(
      control(
        [{ fact: 'FIGHTERS', params: { side: 'opponent' }, var: 'foes' }],
        [{ action: 'SET_STATUS', status: 'frozen', fighterIds: '$foes' }],
      ),
      state,
      '0',
    );
  };

  it('заморозка стоит по шагу цели: герой с шагом 3 дороже тела с шагом 1', () => {
    const hero = freeze({ type: 'hero', move: 3 });
    const body = freeze({ type: 'assistant', move: 1 });

    expect(body.value).toBe(1);
    expect(hero.value).toBe(2.5);
    expect(freeze({ type: 'hero', move: 2 }).value).toBe(2);
  });

  it('лимит руки стоит по числу карт сверх нового лимита', () => {
    const limit = hand => {
      const state = createState({ turn: { index: 1, playerId: '0', actionsLeft: 2 } });
      player(state, '1').hand = {
        visibility: [],
        cards: Array.from({ length: hand }, (_, index) => ({
          ...cardById('eva_01'),
          instanceId: `foe_${index}`,
        })),
      };
      return effectWorth(
        control([], [{ action: 'SET_HAND_LIMIT', of: 'enemies', value: 5 }]),
        state,
        '0',
      );
    };

    // семь карт против лимита 5 — две лишние, по 1.5 за карту
    expect(limit(7).value).toBe(3);
    // рука уже в лимите: удушения нет, остаётся мелкая польза
    expect(limit(5).value).toBe(0.5);
    expect(limit(4).value).toBe(0.5);
  });
});
