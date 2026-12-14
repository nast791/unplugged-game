/**
 * Колода Снежной королевы: **13 уникальных карт, 30 копий** — план целиком в `passport.md` §7,
 * число копий стережёт `tests/unit/content/deck-size.test.js`.
 *
 * Механики всех тринадцати карт в движке есть: пороги осколков, заморозка, отмена свойств, добор,
 * обмен картой в бою, клетка по земле и возврат бойца с заданным здоровьем (`REVIVE_FIGHTER { hp }`),
 * замешивание, усиление только что сброшенной карты (`remember` →
 * `$remembered`), «погибла от этой карты» (момент `lost` карты-источника), обзор чужой руки
 * (окно `kind: 'options'` по `CARDS { zone: 'hand' }`) и проход с уроном (`damageOnPass`).
 *
 * Оси героя: **ресурс** (осколки в сбросе: метка `shard` на карте становится осколком, когда карта
 * уходит в сброс) и **контроль** (заморозка, отмена, выбивание карты). Умение — лимит руки — не
 * повторяет ни одна карта (`index.js`).
 */
export default [
  {
    // оба исхода работают на движок: проиграли — бьём по руке, выиграли — платим колодой и тащим врага на лёд
    id: 'snow-queen_01',
    title: 'Холод уводит во льды',
    type: 'attack',
    value: 3,
    bonus: 1,
    quantity: 3,
    fighter: 'snow-queen',
    tags: ['shard'],
    terrains: ['ice'],
    text: 'ПОСЛЕ БИТВЫ: Если вы проиграли эту битву, оппонент сбрасывает 1 карту из руки на свой выбор. Если выиграли — можете поставить участвовавшего в битве бойца оппонента на любую свободную клетку льда.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Если вы проиграли эту битву, оппонент сбрасывает 1 карту из руки на свой выбор.',
        when: [
          { fact: 'COMBAT', params: { winner: 'opponent' } },
          { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
          // сбрасывать нечего, если рука пуста: окно не открывается
          { fact: 'HAND', params: { of: '$enemy', min: 1 }, var: 'enemyCards' },
        ],
        then: [
          {
            action: 'SET_COMBAT',
            op: 'choice',
            effect: 'discard',
            // выбирает противник: карта уходит в сброс из его руки (как «Шепот змей» Медузы)
            actor: '$enemy',
            max: 1,
            candidates: '$enemyCards',
            optional: false,
          },
        ],
      },
      {
        moment: 'afterCombat',
        text: 'Если выиграли — можете поставить участвовавшего в битве бойца оппонента на любую свободную клетку льда.',
        when: [
          { fact: 'COMBAT', params: { winner: 'self' } },
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          // замороженному телепорт закрыт движком: без этой проверки окно открывалось, а клик падал
          { fact: 'FIGHTERS', params: { fighterIds: '$foe', frozen: false }, min: 1, var: 'alive' },
          { fact: 'CELLS', params: { terrain: 'ice', free: true, min: 1 }, var: 'cells' },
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
        // клетка отмечена: враг уезжает на лёд (телепорт, а не шаг)
        moment: 'picked',
        text: 'Поставьте бойца оппонента на выбранную клетку льда.',
        when: [
          { fact: 'PICKED', var: 'picked' },
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
        ],
        then: [
          { action: 'SET_FIGHTER_CELL', fighterId: '$foe', cellId: '$picked', teleport: true },
        ],
      },
    ],
  },
  {
    // защита-заморозка: не пускает атакующего ни шагом, ни телепортом до конца его хода
    id: 'snow-queen_02',
    title: 'Оцепенение',
    type: 'defense',
    value: 3,
    bonus: 2,
    quantity: 2,
    fighter: 'snow-queen',
    statuses: ['frozen'],
    text: 'ВО ВРЕМЯ БИТВЫ: При 4 и более осколках атакующий заморожен — он не может перемещаться или телепортироваться до конца своего хода.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'При 4 и более осколках атакующий заморожен — он не может перемещаться или телепортироваться до конца своего хода.',
        when: [
          { fact: 'CARDS', params: { zone: 'discard', tag: 'shard', min: 4 } },
          { fact: 'COMBAT', params: { select: 'attacker' }, var: 'foe' },
        ],
        then: [{ action: 'SET_STATUS', fighterIds: '$foe', status: 'frozen', value: true }],
      },
    ],
  },
  {
    // вороны «пьют кровь»: победа вороны выбивает карту из чужой руки — выбирает сама королева,
    // поэтому «мусорный» сброс на усмотрение противника (он отдавал пустышку) снят
    id: 'snow-queen_03',
    title: 'Клёв в темноте',
    type: 'attack',
    value: 3,
    bonus: 2,
    quantity: 3,
    fighter: 'crow',
    text: 'ПОСЛЕ БИТВЫ: Если ворона победила, посмотрите руку игрока из этой битвы и выберите из неё 1 карту — оппонент сбрасывает её.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Если ворона победила, посмотрите руку игрока из этой битвы и выберите из неё 1 карту — оппонент сбрасывает её.',
        when: [
          { fact: 'COMBAT', params: { winner: 'self' } },
          { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
          // пустая рука — выбирать нечего, окно не открывается (как у «Ледяного зеркала»)
          { fact: 'CARDS', params: { of: '$enemy', zone: 'hand', min: 1 }, var: 'enemyCards' },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'options',
            candidates: '$enemyCards',
            count: 1,
            required: true,
          },
        ],
      },
      {
        // рука того, кто был в этой битве: роль `of: 'opponent'` — это «тот, кто напротив», то есть
        // вне боя первый враг партии, и в игре на троих карта сбрасывала карту не тому, кого выбрали
        moment: 'picked',
        text: 'Оппонент сбрасывает выбранную карту.',
        when: [
          { fact: 'PICKED', var: 'choice' },
          { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
        ],
        then: [{ action: 'SET_CARDS', of: '$enemy', op: 'discard', cardIds: '$choice' }],
      },
    ],
  },
  {
    // управляемый сброс осколков прямо в бою: платишь картой с меткой — держишь удар
    id: 'snow-queen_04',
    title: 'Хрустальный барьер',
    type: 'defense',
    value: 2,
    bonus: 3,
    quantity: 3,
    fighter: 'any',
    tags: ['shard'],
    text: 'ВО ВРЕМЯ БИТВЫ: Можете сбросить карту с меткой осколка из руки — значение карты становится 4.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Можете сбросить карту с меткой осколка из руки — значение карты становится 4.',
        when: [{ fact: 'HAND', params: { tag: 'shard', min: 1 }, var: 'shards' }],
        then: [
          {
            action: 'SET_COMBAT',
            op: 'choice',
            effect: 'discard',
            max: 1,
            candidates: '$shards',
            optional: true,
          },
        ],
      },
      {
        // карта отмечена и ушла в сброс — защита выросла (это же и осколок: сброс стал на карту длиннее)
        moment: 'picked',
        text: 'Значение карты становится 4.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', to: 4 }],
      },
    ],
  },
  {
    // щит, который растёт от чужой карты: враг теряет карту, защита становится сильнее
    id: 'snow-queen_05',
    title: 'Стужа в сердце',
    type: 'defense',
    value: 3,
    bonus: 3,
    quantity: 2,
    fighter: 'snow-queen',
    text: 'ВО ВРЕМЯ БИТВЫ: Оппонент сбрасывает 1 случайную карту из руки. Значение этой карты увеличивается на бонус сброшенной карты.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Оппонент сбрасывает 1 случайную карту из руки; значение карты увеличивается на бонус сброшенной карты.',
        when: [{ fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' }],
        then: [
          // сброс и прибавка — шаги одной цепочки: транзиент `$remembered` живёт ровно один прогон правил
          {
            action: 'SET_CARDS',
            op: 'discard',
            of: '$enemy',
            from: 'hand',
            random: true,
            count: 1,
            remember: 'stuzha',
          },
          { action: 'SET_COMBAT', op: 'value', side: 'self', delta: '$remembered.stuzha.bonus' },
        ],
      },
    ],
  },
  {
    // «хлеб» колоды: 3 на старте, 5 на льду, 7 на верхнем пороге — предел игры
    id: 'snow-queen_06',
    title: 'Ледяное копьё',
    type: 'hybrid',
    value: 3,
    bonus: 2,
    quantity: 3,
    fighter: 'any',
    tags: ['shard'],
    terrains: ['ice'],
    text: 'ВО ВРЕМЯ БИТВЫ: Если ваш боец в этой битве стоит на клетке с землёй льда, значение карты становится 5. При 6 и более осколках значение становится 7 на любой клетке.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если ваш боец в этой битве стоит на клетке с землёй льда, значение карты становится 5.',
        when: [
          { fact: 'COMBAT', params: { select: 'self' }, var: 'ours' },
          { fact: 'FIGHTERS', params: { fighterIds: '$ours', terrain: 'ice' }, min: 1 },
        ],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', to: 5 }],
      },
      {
        // Лёд и порог осколков независимы: правило не требует стоять на льду. Если сработали оба,
        // значение выставит последнее правило (7) — поэтому порядок здесь важен, а не накопителен.
        moment: 'duringCombat',
        text: 'При 6 и более осколках значение карты становится 7 на любой клетке.',
        when: [{ fact: 'CARDS', params: { zone: 'discard', tag: 'shard', min: 6 } }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', to: 7 }],
      },
    ],
  },
  {
    // добор на победе: колода не выдыхается, пока бои выиграны. Лечение — единственное в колоде,
    // и оно требует победы, то есть не спасает проигранную партию от чипа
    id: 'snow-queen_07',
    title: 'Поцелуй зимы',
    type: 'hybrid',
    value: 5,
    bonus: 4,
    quantity: 2,
    fighter: 'any',
    text: 'ПОСЛЕ БИТВЫ: Если вы победили, возьмите карту и восстановите 1 здоровье своему бойцу из этой битвы.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Если вы победили, возьмите карту и восстановите 1 здоровье своему бойцу из этой битвы.',
        when: [
          { fact: 'COMBAT', params: { winner: 'self' } },
          { fact: 'COMBAT', params: { select: 'self' }, var: 'ours' },
        ],
        then: [
          { action: 'SET_CARDS', op: 'draw', count: 1 },
          // выше начального здоровье не поднимает сам экшен
          { action: 'SET_HEALTH', fighterIds: '$ours', delta: 1 },
        ],
      },
    ],
  },
  {
    // управляемое самоубийство: ворона уходит сама, а её гибель тянет осколок из колоды и лишнее действие
    id: 'snow-queen_08',
    title: 'Холодный расчёт',
    type: 'attack',
    value: 4,
    bonus: 3,
    quantity: 2,
    fighter: 'crow',
    text: 'ПОСЛЕ БИТВЫ: Нанесите этой вороне 1 урон. Если она погибает от этого эффекта, получите 1 действие в этом ходу.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Нанесите этой вороне 1 урон.',
        when: [
          { fact: 'COMBAT', params: { select: 'self' }, var: 'ours' },
          // бьём именно ворону: герой карты не играет, но правило не должно его задевать
          {
            fact: 'FIGHTERS',
            params: { fighterIds: '$ours', group: 'crow' },
            min: 1,
            var: 'alive',
          },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$alive', delta: -1 }],
      },
      {
        // сработает только если ворона погибла от урона выше: движок зовёт `lost` карты-источника
        moment: 'lost',
        text: 'Если она погибает от этого эффекта, получите 1 действие в этом ходу.',
        when: [{ fact: 'DEATH', params: { group: 'crow', source: 'snow-queen_08' } }],
        then: [{ action: 'SET_ACTIONS', delta: 1 }],
      },
    ],
  },
  {
    // подглядывание и выбивание: в защите ломает заготовку, в атаке снимает лучшую защиту
    id: 'snow-queen_09',
    title: 'Ледяное зеркало',
    type: 'hybrid',
    value: 3,
    bonus: 2,
    quantity: 3,
    fighter: 'snow-queen',
    tags: ['shard'],
    text: 'ВО ВРЕМЯ БИТВЫ: Посмотрите руку игрока из этой битвы и выберите из неё 1 карту — оппонент сбрасывает её.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Посмотрите руку игрока из этой битвы и выберите из неё 1 карту — оппонент сбрасывает её.',
        when: [
          { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
          // пустая рука — выбирать нечего, окно не открывается
          { fact: 'CARDS', params: { of: '$enemy', zone: 'hand', min: 1 }, var: 'mirror' },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'options',
            candidates: '$mirror',
            count: 1,
            required: true,
          },
        ],
      },
      {
        // рука того, кто был в этой битве: роль `of: 'opponent'` — это «тот, кто напротив», то есть
        // вне боя первый враг партии, и в игре на троих карта сбрасывала карту не тому, кого выбрали
        moment: 'picked',
        text: 'Оппонент сбрасывает выбранную карту.',
        when: [
          { fact: 'PICKED', var: 'choice' },
          { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
        ],
        then: [{ action: 'SET_CARDS', of: '$enemy', op: 'discard', cardIds: '$choice' }],
      },
    ],
  },
  {
    // контр-игра включается с трёх осколков — заметно раньше умения (пять, §7)
    id: 'snow-queen_10',
    title: 'Искажение истины',
    type: 'hybrid',
    value: 4,
    bonus: 1,
    quantity: 2,
    fighter: 'snow-queen',
    text: 'МГНОВЕННО: При 3 и более осколках отмените эффекты карты оппонента, которые ещё не сработали.',
    rules: [
      {
        // мгновенно: при атаке «во время битвы» отменяло бы уже сработавшие свойства защитника
        moment: 'immediately',
        text: 'При 3 и более осколках отмените эффекты карты оппонента, которые ещё не сработали.',
        when: [
          { fact: 'CARDS', params: { zone: 'discard', tag: 'shard', min: 3 } },
          // отменять нечего, если у карты противника нет свойств
          { fact: 'COMBAT', params: { effects: 'opponent' }, min: 1 },
        ],
        then: [{ action: 'SET_COMBAT', op: 'cancelEffects', side: 'opponent' }],
      },
    ],
  },
  {
    // разовый рывок: одна копия на колоду, сквозь врагов и с уроном каждому на маршруте
    id: 'snow-queen_11',
    title: 'Метель из осколков',
    type: 'effect',
    value: null,
    bonus: 1,
    quantity: 1,
    fighter: 'snow-queen',
    text: 'Снежная королева может пройти до 4 клеток сквозь бойцов оппонента — каждый, через кого она прошла, получает 1 урон.',
    rules: [
      {
        moment: 'effect',
        text: 'Снежная королева может пройти до 4 клеток сквозь бойцов оппонента; каждый, через кого она прошла, получает 1 урон.',
        when: [
          // замороженная королева не ходит: карта, которая двигает бойца, проверяет статус сама
          {
            fact: 'FIGHTERS',
            params: { fighterIds: 'snow-queen', frozen: false },
            min: 1,
            var: 'queen',
          },
        ],
        then: [
          {
            action: 'SET_MOVEMENT',
            op: 'open',
            fighters: '$queen',
            budget: 4,
            throughEnemies: true,
            damageOnPass: 1,
          },
        ],
      },
    ],
  },
  {
    // пороговая разрядка: урон по своей области, а осколки возвращаются в колоду — клапан от истощения
    id: 'snow-queen_12',
    title: 'Кристальный резонанс',
    type: 'effect',
    value: null,
    bonus: 1,
    quantity: 2,
    fighter: 'snow-queen',
    text: 'При 5 и более осколках нанесите 2 урона каждому бойцу оппонента в области королевы, затем замешайте 1 случайную карту с осколком из сброса в колоду.',
    rules: [
      {
        // урон и возврат осколка — одна последовательность: «затем» не срабатывает без урона
        moment: 'effect',
        text: 'При 5 и более осколках нанесите 2 урона каждому бойцу оппонента в области королевы, затем замешайте 1 случайную карту с осколком из сброса в колоду.',
        when: [
          { fact: 'CARDS', params: { zone: 'discard', tag: 'shard', min: 5 } },
          {
            fact: 'FIGHTERS',
            params: { side: 'opponent', areaOf: 'snow-queen' },
            min: 1,
            var: 'foes',
          },
          { fact: 'CARDS', params: { zone: 'discard', tag: 'shard', min: 1 }, var: 'shards' },
        ],
        then: [
          { action: 'SET_HEALTH', fighterIds: '$foes', delta: -2 },
          {
            action: 'SET_CARDS',
            op: 'move',
            from: 'discard',
            to: 'deck',
            cardIds: '$shards',
            count: 1,
            random: true,
          },
          { action: 'SET_CARDS', op: 'shuffle', zone: 'deck' },
        ],
      },
    ],
  },
  {
    // возврат вороны: любая свободная клетка карты, ворона встаёт с 1 hp (`REVIVE_FIGHTER { hp }`)
    id: 'snow-queen_13',
    title: 'Вечность',
    type: 'effect',
    value: null,
    bonus: 1,
    quantity: 2,
    fighter: 'snow-queen',
    text: 'Верните поверженную Кристальную ворону на любую свободную клетку с 1 здоровьем, затем возьмите карту.',
    rules: [
      {
        moment: 'effect',
        text: 'Верните поверженную Кристальную ворону на любую свободную клетку с 1 здоровьем.',
        when: [
          { fact: 'LOST', params: { group: 'crow' }, min: 1 },
          // лёд больше не требуется: генератор раздаёт земли зонам, и свободной клетки льда в партии
          // может не оказаться вовсе — тогда окно не открывалось и карта выпадала из игры целиком
          { fact: 'CELLS', params: { free: true, min: 1 }, var: 'cells' },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'cells',
            candidates: '$cells',
            count: 1,
            required: true,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Затем возьмите карту.',
        when: [
          { fact: 'PICKED', var: 'picked' },
          // ворону могли вернуть до этого окна — поднимать тогда некого
          { fact: 'LOST', params: { group: 'crow' }, min: 1 },
        ],
        then: [
          { action: 'REVIVE_FIGHTER', group: 'crow', cellId: '$picked', hp: 1 },
          { action: 'SET_CARDS', op: 'draw', count: 1 },
        ],
      },
    ],
  },
];
