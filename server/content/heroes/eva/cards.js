/**
 * Колода Евы (Евлентий): 14 карт / 30 копий. Разбор — `passport.md` §7.
 *
 * Две вещи, которые в этой колоде опираются на новые средства движка:
 * 1. **Пороги по потраченным жизням** — `ITEMS { group: 'life_spent', state: 'active', min }`:
 *    сколько жетонов ушло (гибелью или платой по карте), столько и порогов пройдено. Жетоны лежат
 *    двумя кучками (`life` — активные, `life_spent` — потраченные), поэтому плата — это два шага
 *    `SET_ITEM`: одна копия прячется, другая появляется.
 * 2. **Ослепление** (`status: 'blinded'`, дальность атаки 1) — ставится тремя картами и читается
 *    двумя: `FIGHTERS { status: 'blinded' }` спрашивает, под статусом ли цель боя.
 */

/** Необязательная плата жетоном жизни: окно одного варианта, отказ — общая кнопка. */
const payLife = () => ({
  action: 'SET_TARGETING',
  op: 'open',
  kind: 'options',
  candidates: [{ optionId: 'life', title: 'Потратить 1 жизнь' }],
  count: 1,
  required: false,
});

/**
 * Сама плата: жетон уходит из активной кучки в потраченную, поэтому плата заодно двигает пороги.
 * Отдельного списка `options` у карт с этой платой нет: текст платы уже стоит в тексте карты,
 * а подпись варианта приходит кандидатом окна (`title` в `payLife`) — иначе на карте печаталась
 * лишняя строка «Потратить 1 жизнь» (замечание владельца).
 */
const spendToken = [
  { action: 'SET_ITEM', group: 'life', from: 'active', to: 'inactive', count: 1 },
  { action: 'SET_ITEM', group: 'life_spent', from: 'inactive', to: 'active', count: 1 },
];

/** Пока платить есть чем — иначе платный шаг не выполняется вовсе (золотое правило). */
const canPayLife = { fact: 'ITEMS', params: { group: 'life', state: 'active', min: 1 } };

/** Порог «потрачено N и более жизней» — считает потраченную кучку. */
const spentAtLeast = (count, extra = {}) => ({
  fact: 'ITEMS',
  params: { group: 'life_spent', state: 'active', min: count, ...extra },
});

/** Ослепление до конца его следующего хода: все источники играются в её ход. */
const blind = (fighterIds, text) => ({
  action: 'SET_STATUS',
  fighterIds,
  status: 'blinded',
  value: true,
  until: 'ownerTurnEnd',
  text,
});

export default [
  {
    id: 'eva_01',
    title: 'Я вижу дно!',
    type: 'attack',
    value: 4,
    bonus: 4,
    quantity: 2,
    fighter: 'eva',
    text: 'ВО ВРЕМЯ БИТВЫ: Если потрачено 4 и более жизней, значение карты становится 7.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если потрачено 4 и более жизней, значение карты становится 7.',
        when: [spentAtLeast(4)],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', to: 7 }],
      },
    ],
  },
  {
    id: 'eva_02',
    title: 'Смертельный кусь',
    type: 'attack',
    value: 3,
    bonus: 2,
    quantity: 2,
    fighter: 'eva',
    text: 'ВО ВРЕМЯ БИТВЫ: Если цель под Ослеплением, значение карты +2.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если цель под Ослеплением, значение карты +2.',
        when: [
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          { fact: 'FIGHTERS', params: { fighterIds: '$foe', status: 'blinded' }, min: 1 },
        ],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
      },
    ],
  },
  {
    id: 'eva_03',
    title: 'Шерсть в твоём чае',
    type: 'attack',
    value: 3,
    bonus: 1,
    quantity: 3,
    fighter: 'eva',
    text: 'ПОСЛЕ БИТВЫ: Наложите Ослепление на бойца противника из этой битвы до конца его следующего хода. Можете потратить 1 жизнь: оппонент также сбрасывает 1 случайную карту.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Наложите Ослепление на бойца противника из этой битвы до конца его следующего хода.',
        when: [
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          // боец мог погибнуть в битве: слепить некого
          { fact: 'FIGHTERS', params: { fighterIds: '$foe' }, min: 1 },
        ],
        then: [blind('$foe', 'Ослепление до конца его следующего хода.')],
      },
      {
        moment: 'afterCombat',
        text: 'Можете потратить 1 жизнь: оппонент также сбрасывает 1 случайную карту.',
        when: [canPayLife, { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' }],
        then: [payLife()],
      },
      {
        // сброс бьёт по руке владельца, а не по бойцу: работает и если боец погиб в битве
        moment: 'picked',
        text: 'Оппонент сбрасывает 1 случайную карту.',
        when: [
          { fact: 'PICKED', params: { is: 'life' } },
          { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
          canPayLife,
        ],
        then: [
          ...spendToken,
          {
            action: 'SET_CARDS',
            of: '$enemy',
            op: 'discard',
            from: 'hand',
            random: true,
            count: 1,
          },
        ],
      },
    ],
  },
  {
    id: 'eva_04',
    title: 'Мастер акупунктуры',
    type: 'attack',
    value: 3,
    bonus: 2,
    quantity: 2,
    fighter: 'eva',
    text: 'ПОСЛЕ БИТВЫ: Нанесите 1 урон каждому бойцу противника в области Евы (2 урона, если потрачено 3 и более жизней).',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Нанесите 1 урон каждому бойцу противника в области Евы.',
        when: [
          // пороги разделены границами: иначе на 3+ оба правила сложились бы (3 урона вместо 2)
          spentAtLeast(0, { max: 2 }),
          { fact: 'FIGHTERS', params: { side: 'opponent', areaOf: 'eva' }, var: 'foes', min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foes', damage: 1 }],
      },
      {
        moment: 'afterCombat',
        text: 'Если потрачено 3 и более жизней, нанесите 2 урона вместо 1.',
        when: [
          spentAtLeast(3),
          { fact: 'FIGHTERS', params: { side: 'opponent', areaOf: 'eva' }, var: 'foes', min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foes', damage: 2 }],
      },
    ],
  },
  {
    id: 'eva_05',
    title: 'Подушка безопасности',
    type: 'defense',
    value: 3,
    bonus: 3,
    quantity: 3,
    fighter: 'eva',
    text: 'ВО ВРЕМЯ БИТВЫ: Если в руке оппонента 3 карты или меньше, значение карты +2. Можете потратить 1 жизнь: значение карты оппонента снижается до 0.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если в руке оппонента 3 карты или меньше, значение карты +2.',
        when: [{ fact: 'HAND', params: { of: 'opponent', max: 3 } }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
      },
      {
        moment: 'duringCombat',
        text: 'Можете потратить 1 жизнь: значение карты оппонента снижается до 0.',
        when: [canPayLife],
        then: [payLife()],
      },
      {
        moment: 'picked',
        text: 'Значение карты оппонента снижается до 0.',
        when: [{ fact: 'PICKED', params: { is: 'life' } }, canPayLife],
        then: [...spendToken, { action: 'SET_COMBAT', op: 'value', side: 'opponent', to: 0 }],
      },
    ],
  },
  {
    id: 'eva_06',
    title: 'Пузом кверху',
    type: 'defense',
    value: 2,
    bonus: 2,
    quantity: 2,
    fighter: 'eva',
    text: 'ПОСЛЕ БИТВЫ: Закончите ход оппонента.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Закончите ход оппонента.',
        // остаток действий активного игрока — это и есть ход оппонента: карта играется в его атаку
        then: [{ action: 'SET_ACTIONS', to: 0 }],
      },
    ],
  },
  {
    id: 'eva_07',
    title: 'Генеральный директор по ничегонеделанию',
    type: 'hybrid',
    value: 3,
    bonus: 2,
    quantity: 3,
    fighter: 'eva',
    text: 'ВО ВРЕМЯ БИТВЫ: Если потрачено 2 и более жизней, значение карты +2.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если потрачено 2 и более жизней, значение карты +2.',
        when: [spentAtLeast(2)],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
      },
    ],
  },
  {
    id: 'eva_08',
    title: 'Жидкий кот',
    type: 'hybrid',
    value: 3,
    bonus: 3,
    quantity: 2,
    fighter: 'eva',
    text: 'ВО ВРЕМЯ БИТВЫ: Можете потратить 1 жизнь, чтобы отменить свойства карты оппонента в этой битве.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Можете потратить 1 жизнь, чтобы отменить свойства карты оппонента в этой битве.',
        when: [canPayLife],
        then: [payLife()],
      },
      {
        moment: 'picked',
        text: 'Свойства карты оппонента в этой битве не действуют.',
        when: [{ fact: 'PICKED', params: { is: 'life' } }, canPayLife],
        then: [...spendToken, { action: 'SET_COMBAT', op: 'cancelEffects', side: 'opponent' }],
      },
    ],
  },
  {
    id: 'eva_09',
    title: 'Пирожочек с начинкой',
    type: 'hybrid',
    value: 3,
    bonus: 2,
    quantity: 2,
    fighter: 'eva',
    text: 'ПОСЛЕ БИТВЫ: Если вы победили или цель под Ослеплением, посмотрите руку оппонента и выберите 1 карту — он сбрасывает её, а вы берёте 1 карту.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Посмотрите руку оппонента и выберите 1 карту — он сбрасывает её, а вы берёте 1 карту.',
        when: [
          { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
          { fact: 'CARDS', params: { of: '$enemy', zone: 'hand', min: 1 }, var: 'hand' },
        ],
        any: [
          [{ fact: 'COMBAT', params: { winner: 'self' } }],
          [
            { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
            { fact: 'FIGHTERS', params: { fighterIds: '$foe', status: 'blinded' }, min: 1 },
          ],
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'options',
            candidates: '$hand',
            count: 1,
            required: true,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Оппонент сбрасывает выбранную карту, а вы берёте 1 карту.',
        when: [
          { fact: 'PICKED', var: 'choice' },
          { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
        ],
        then: [
          { action: 'SET_CARDS', of: '$enemy', op: 'discard', cardIds: '$choice' },
          { action: 'SET_CARDS', op: 'draw', count: 1 },
        ],
      },
    ],
  },
  {
    id: 'eva_10',
    title: 'Внезапный огурец',
    type: 'hybrid',
    value: 3,
    bonus: 3,
    quantity: 2,
    fighter: 'eva',
    text: 'ПОСЛЕ БИТВЫ: Можете поместить Еву на любую свободную клетку её текущей области.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Можете поместить Еву на любую свободную клетку её текущей области.',
        when: [
          // Ева могла погибнуть в этой битве: тогда переносить некого; замороженную не переносит движок
          { fact: 'FIGHTERS', params: { fighterIds: ['eva'], frozen: false }, min: 1 },
          { fact: 'CELLS', params: { areaOf: 'eva' }, var: 'cells', min: 1 },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'cells',
            candidates: '$cells',
            count: 1,
            required: false,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Ева встаёт на выбранную клетку.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [{ action: 'SET_FIGHTER_CELL', fighterId: 'eva', cellId: '$picked', teleport: true }],
      },
    ],
  },
  {
    id: 'eva_11',
    title: 'Тыгыдык в три ночи',
    type: 'effect',
    value: null,
    bonus: 1,
    quantity: 2,
    fighter: 'eva',
    text: 'Переместите Еву на расстояние до 4 клеток сквозь бойцов противника. Наложите Ослепление на всех бойцов противника, через которых прошла Ева, до конца следующего хода каждого.',
    rules: [
      {
        moment: 'effect',
        text: 'Переместите Еву на расстояние до 4 клеток сквозь бойцов противника. Наложите Ослепление на всех бойцов противника, через которых прошла Ева, до конца следующего хода каждого.',
        when: [{ fact: 'FIGHTERS', params: { fighterIds: ['eva'] }, min: 1 }],
        then: [
          {
            action: 'SET_MOVEMENT',
            op: 'open',
            fighters: ['eva'],
            budget: 4,
            throughEnemies: true,
            statusOnPass: { status: 'blinded', until: 'ownerTurnEnd' },
          },
        ],
      },
    ],
  },
  {
    id: 'eva_12',
    title: 'Инвентаризация поверхностей',
    type: 'effect',
    value: null,
    bonus: 3,
    quantity: 1,
    fighter: 'eva',
    text: 'Возьмите 2 карты. Можете потратить 1 жизнь: выберите бойца противника — его владелец сбрасывает 1 случайную карту из руки.',
    rules: [
      {
        moment: 'effect',
        text: 'Возьмите 2 карты.',
        then: [{ action: 'SET_CARDS', op: 'draw', count: 2 }],
      },
      {
        // «можете» — это необязательное окно: закрыл общей кнопкой — не заплатил и не выбрал бойца.
        // Владельца руки называет выбранный боец, а не роль: в игре на троих роль `opponent` — любой враг
        moment: 'effect',
        text: 'Можете потратить 1 жизнь: выберите бойца противника — его владелец сбрасывает 1 случайную карту из руки.',
        when: [
          canPayLife,
          { fact: 'FIGHTERS', params: { side: 'opponent', placed: true }, var: 'foes', min: 1 },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'fighters',
            candidates: '$foes',
            count: 1,
            required: false,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Потратьте 1 жизнь: владелец выбранного бойца сбрасывает 1 случайную карту из руки.',
        when: [{ fact: 'PICKED', var: 'chosen' }, canPayLife],
        then: [
          ...spendToken,
          {
            action: 'SET_CARDS',
            of: '$chosen',
            op: 'discard',
            from: 'hand',
            random: true,
            count: 1,
          },
        ],
      },
    ],
  },
  {
    id: 'eva_13',
    title: 'Сюрприз в тапках',
    type: 'effect',
    value: null,
    bonus: 2,
    quantity: 2,
    fighter: 'eva',
    text: 'Выберите бойца противника в области Евы — он получает Ослепление до конца его следующего хода, а его владелец сбрасывает 1 случайную карту из руки.',
    rules: [
      {
        moment: 'effect',
        text: 'Выберите бойца противника в области Евы — он получает Ослепление до конца его следующего хода, а его владелец сбрасывает 1 случайную карту из руки.',
        when: [
          { fact: 'FIGHTERS', params: { side: 'opponent', areaOf: 'eva' }, var: 'foes', min: 1 },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'fighters',
            candidates: '$foes',
            count: 1,
            required: true,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Он получает Ослепление до конца его следующего хода, а его владелец сбрасывает случайную карту.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [
          blind('$picked', 'Ослепление до конца его следующего хода.'),
          {
            action: 'SET_CARDS',
            of: '$picked',
            op: 'discard',
            from: 'hand',
            random: true,
            count: 1,
          },
        ],
      },
    ],
  },
  {
    id: 'eva_14',
    title: 'Бригадир песчаного карьера',
    type: 'hybrid',
    value: 3,
    bonus: 2,
    quantity: 2,
    fighter: 'eva',
    text: 'ПОСЛЕ БИТВЫ: Можете поменяться местами с бойцом противника из этой битвы.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Можете поменяться местами с бойцом противника из этой битвы.',
        when: [
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          // обмен — телепорт: погибшего или замороженного не переносим (движок отклонит, правило молчит)
          {
            fact: 'FIGHTERS',
            params: { fighterIds: '$foe', frozen: false },
            var: 'target',
            min: 1,
          },
          { fact: 'FIGHTERS', params: { fighterIds: ['eva'], frozen: false }, min: 1 },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'fighters',
            candidates: '$target',
            count: 1,
            required: false,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Ева и боец противника меняются местами.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [{ action: 'SWAP_FIGHTERS', a: 'eva', b: '$picked' }],
      },
    ],
  },
];
