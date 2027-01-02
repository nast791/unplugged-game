/**
 * Колода Анубиса: 14 уникальных карт, 30 копий, общих карт пула нет. Разбор — `passport.md` §7.
 *
 * Оси героя: **бонусы, пустыня** — сравнение на Весах, чтение бонуса и песок («Чёрное зеркало»,
 * «Тайна канопа», «Зыбучая западня», «Врата Дуата», «Путь на закат»); дополнительные — **уничтожение
 * карт в сбросе** («Печать Маат»), **накопление эффектов** («Книга мёртвых», «Суд молчит», «Путь на закат»)
 * и **покой** («Кара стража»). «Амат ждёт» лечится на бонус чужой карты и уходит на песок, «Немой приговор»
 * бьёт при руке ≤2; Пелена — опора Весов, а рука — условие приговора, не отдельная ось.
 * Карты с меткой `scales` получают Помилование или Наказание, пока
 * пелена активна; их правила сравнивают усиления карт боя (`COMBAT { bonus, max|over }`).
 * Весы — только у карт, на которые оппонент отвечает картой из боя; на эффекте весов не бывает:
 * сравнивать усиления не с чем, поэтому «Книга мёртвых» сжигает улики — урон в лицо по числу карт
 * эффектов в сбросе, и сама в сбросе остаётся навсегда (`noReturn`).
 * Пелену выключает умение «Суд Осириса» (`index.js`), а судят карты.
 */
export default [
  {
    // главный удар: существует только у стоящего — шагнул, и карта снова 4
    id: 'anubis_01',
    title: 'Кара стража',
    type: 'attack',
    value: 4,
    bonus: 1,
    quantity: 3,
    fighter: 'anubis',
    art: 'card-anubis_01.webp',
    text: 'ВО ВРЕМЯ БИТВЫ: Если Анубис не двигался в этом ходу, значение карты становится 6.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если Анубис не двигался в этом ходу, значение карты становится 6.',
        when: [
          { fact: 'FIGHTERS', params: { fighterIds: ['anubis'], movedThisTurn: true }, max: 0 },
        ],
        // `to`, а не `delta`: значение ровно 6, его нельзя случайно сложить с чужими прибавками
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', to: 6 }],
      },
    ],
  },
  {
    // значение и урон: карту не спасает высокая защита, ноги врага решает песок под ними
    id: 'anubis_02',
    title: 'Зыбучая западня',
    type: 'attack',
    value: 5,
    bonus: 3,
    quantity: 3,
    fighter: 'anubis',
    art: 'card-anubis_02.webp',
    terrains: ['desert'],
    text: 'МГНОВЕННО: Если боец оппонента из этой битвы стоит на клетке пустыни, он получает дополнительно 2 урона.',
    rules: [
      {
        moment: 'immediately',
        text: 'Если боец оппонента из этой битвы стоит на клетке пустыни, он получает дополнительно 2 урона.',
        when: [
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          { fact: 'FIGHTERS', params: { fighterIds: '$foe', terrain: 'desert' }, min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foe', delta: -2 }],
      },
    ],
  },
  {
    // суд над силой: карта ослабляет чужую карту по весу, а Наказание добивает её в сбросе
    id: 'anubis_03',
    title: 'Печать Маат',
    type: 'attack',
    value: 4,
    bonus: 2,
    quantity: 2,
    fighter: 'anubis',
    art: 'card-anubis_03.webp',
    tags: ['scales'],
    text: 'МГНОВЕННО: Значение карты оппонента уменьшается на 1. Если бонус карты оппонента больше бонуса этой карты, оно уменьшается ещё на 1. Помилование. ПОСЛЕ БИТВЫ: Возьмите 1 карту. Наказание. ПОСЛЕ БИТВЫ: Оппонент уничтожает 1 случайную карту в своем сбросе.',
    rules: [
      {
        moment: 'immediately',
        text: 'Значение карты оппонента уменьшается на 1.',
        // без карты оппонента ослаблять нечего; floor не даёт уйти ниже нуля
        when: [{ fact: 'COMBAT', params: { bonus: 'opponent' } }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'opponent', delta: -1, floor: 0 }],
      },
      {
        moment: 'immediately',
        text: 'Если бонус карты оппонента больше бонуса этой карты, оно уменьшается ещё на 1.',
        when: [
          { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
          { fact: 'COMBAT', params: { bonus: 'opponent', over: '$mine' } },
        ],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'opponent', delta: -1, floor: 0 }],
      },
      {
        // усиление чужой карты не больше нашего — суд милует и даёт карту
        moment: 'afterCombat',
        text: 'Помилование: возьмите 1 карту.',
        when: [
          { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
          { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
          { fact: 'COMBAT', params: { bonus: 'opponent', max: '$mine' } },
        ],
        then: [{ action: 'SET_CARDS', op: 'draw', count: 1 }],
      },
      {
        // враг защищался картой сильнее нашей — суд выжигает случайную карту из его сброса
        moment: 'afterCombat',
        text: 'Наказание: оппонент уничтожает 1 случайную карту в своем сбросе.',
        when: [
          { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
          { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
          { fact: 'COMBAT', params: { bonus: 'opponent', over: '$mine' } },
          { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
        ],
        then: [{ action: 'SET_CARDS', of: '$enemy', op: 'destroy', from: 'discard', random: true, count: 1 }],
      },
    ],
  },
  {
    // зеркальная защита: сила карты — чужая, её берут из усиления атаки оппонента.
    // С целой пеленой зеркало ещё и приносит карту, а против сильного удара становится непреодолимым
    id: 'anubis_04',
    title: 'Чёрное зеркало',
    type: 'defense',
    value: 0,
    bonus: 2,
    quantity: 3,
    fighter: 'anubis',
    art: 'card-anubis_04.webp',
    tags: ['scales'],
    text: 'ВО ВРЕМЯ БИТВЫ: Значение карты становится равным бонусу карты, которой напали на вас, +1. Помилование. ПОСЛЕ БИТВЫ: Возьмите 2 карты. Наказание. ВО ВРЕМЯ БИТВЫ: Значение этой карты +2 (прибавляется к скопированному бонусу).',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Значение карты становится равным бонусу карты, которой напали на вас, +1.',
        when: [{ fact: 'COMBAT', params: { bonus: 'opponent' }, var: 'bonus' }],
        // `to` и `delta` в одном действии несовместимы («нужно что-то одно — delta или to»):
        // копия чужого усиления — отдельным шагом, прибавка «+1» из текста карты — следующим
        then: [
          { action: 'SET_COMBAT', op: 'value', side: 'self', to: '$bonus' },
          { action: 'SET_COMBAT', op: 'value', side: 'self', delta: 1 },
        ],
      },
      {
        moment: 'afterCombat',
        text: 'Помилование: возьмите 2 карты.',
        when: [
          { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
          { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
          { fact: 'COMBAT', params: { bonus: 'opponent', max: '$mine' } },
        ],
        then: [{ action: 'SET_CARDS', op: 'draw', count: 2 }],
      },
      {
        // яростная атака (усиление строго больше нашего зеркала) — и саван укрепляется на +2
        moment: 'duringCombat',
        text: 'Наказание: значение этой карты +2 (прибавляется к скопированному бонусу).',
        when: [
          { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
          { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
          { fact: 'COMBAT', params: { bonus: 'opponent', over: '$mine' } },
        ],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
      },
    ],
  },
  {
    // выигранная битва выселяет врага на песок: постановка без прохода (`teleport`), потому что
    // «на свободную клетку пустыни» — это не шаг по радиусу, а перенос в его же пустыню.
    // Бойца из боя берём переменной, клетку выбирает игрок: цепочку «боец → клетка» движок не умеет
    id: 'anubis_05',
    title: 'Врата Дуата',
    type: 'hybrid',
    value: 3,
    bonus: 2,
    quantity: 2,
    fighter: 'anubis',
    art: 'card-anubis_05.webp',
    tags: ['scales'],
    terrains: ['desert'],
    text: 'ПОСЛЕ БИТВЫ: Если вы победили, можете поместить бойца оппонента из этой битвы на свободную клетку пустыни. Помилование. МГНОВЕННО: Значение карты оппонента становится равным 0. Наказание. МГНОВЕННО: Свойства карты оппонента не действуют.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Если вы победили, можете поместить бойца оппонента из этой битвы на свободную клетку пустыни.',
        when: [
          { fact: 'COMBAT', params: { winner: 'self' } },
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          // боец противника мог погибнуть в бою, а замороженному постановка закрыта
          { fact: 'FIGHTERS', params: { fighterIds: '$foe', frozen: false }, min: 1 },
          // свободная клетка песка: нет её — свойства нет и окна нет
          { fact: 'CELLS', params: { terrain: 'desert', free: true, min: 1 }, var: 'cells' },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'cells',
            candidates: '$cells',
            count: 1,
            // «можете поместить»: окно необязательное, кнопка «Закончить эффект» — отказ от переноса
            required: false,
            // «можете» решает игрок: даже один свободный песок ждёт выбора или отказа
            manual: true,
            // кого переносят: доска подсвечивает бойца рядом с клетками
            moverFighterId: '$foe',
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Поместите бойца оппонента на выбранную клетку пустыни.',
        when: [
          { fact: 'PICKED', var: 'picked' },
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
        ],
        then: [
          { action: 'SET_FIGHTER_CELL', fighterId: '$foe', cellId: '$picked', teleport: true },
        ],
      },
      {
        // мгновенно, до чужих «во время битвы»: обнуляется базовое значение карты, а её бонусы
        // (например, +2 защитника) успевают прибавиться уже к нулю — «помилование» и правда милует
        moment: 'immediately',
        text: 'Помилование: значение карты оппонента становится равным 0.',
        when: [
          { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
          { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
          { fact: 'COMBAT', params: { bonus: 'opponent', max: '$mine' } },
        ],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'opponent', to: 0 }],
      },
      {
        // отмена тоже мгновенная: иначе при атаке этому свойству достаются уже сработавшие тексты
        // защитника, и «свойства не действуют» превращается в ложь
        moment: 'immediately',
        text: 'Наказание: свойства карты оппонента не действуют.',
        when: [
          { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
          { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
          { fact: 'COMBAT', params: { bonus: 'opponent', over: '$mine' } },
        ],
        then: [{ action: 'SET_COMBAT', op: 'cancelEffects', side: 'opponent' }],
      },
    ],
  },
  {
    // пустая рука врага — плата за продолжение: контроль превращается в удар по герою.
    // Весы: против тяжёлой карты суд карает бойца, против лёгкой — двигает своих
    id: 'anubis_06',
    title: 'Немой приговор',
    type: 'hybrid',
    value: 3,
    bonus: 2,
    quantity: 2,
    fighter: 'anubis',
    art: 'card-anubis_06.webp',
    tags: ['scales'],
    text: 'ПОСЛЕ БИТВЫ: Если в руке оппонента 2 карты или меньше, нанесите герою оппонента 4 урона. Помилование. ВО ВРЕМЯ БИТВЫ: Если вы защищаетесь, уменьшите боевой урон на 2. ПОСЛЕ БИТВЫ: Переместите Анубиса или Амат на расстояние до 2 клеток (без прохода). Наказание. ПОСЛЕ БИТВЫ: Нанесите участвовавшему в битве бойцу оппонента 3 урона.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Если в руке оппонента 2 карты или меньше, нанесите герою оппонента 4 урона.',
        when: [
          { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
          { fact: 'HAND', params: { of: '$enemy', max: 2 } },
          // герой противника мог уже погибнуть — тогда судить некого
          {
            fact: 'FIGHTERS',
            params: { of: '$enemy', type: 'hero', min: 1 },
            var: 'enemyHero',
          },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$enemyHero', delta: -4 }],
      },
      {
        // помилование щитом: в защиту урон боя меньше на 2 (значение своей карты выше на 2)
        moment: 'duringCombat',
        text: 'Если вы защищаетесь, уменьшите боевой урон на 2.',
        when: [
          { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
          { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
          { fact: 'COMBAT', params: { bonus: 'opponent', max: '$mine' } },
          { fact: 'COMBAT', params: { role: 'defender' } },
        ],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
      },
      {
        // помилование двигает своих: окно перемещения выбирает, кого из двоих вести
        moment: 'afterCombat',
        text: 'Помилование: переместите Анубиса или Амат на расстояние до 2 клеток (без прохода).',
        when: [
          { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
          { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
          { fact: 'COMBAT', params: { bonus: 'opponent', max: '$mine' } },
          {
            fact: 'FIGHTERS',
            params: { fighterIds: ['anubis', 'amat'], frozen: false },
            min: 1,
            var: 'movers',
          },
        ],
        then: [
          {
            action: 'SET_MOVEMENT',
            op: 'open',
            fighters: '$movers',
            budget: 2,
            optional: true,
            teleport: true,
            // ведут одного из двоих: шаг второго возвращает первого на исходную клетку
            oneOf: true,
          },
        ],
      },
      {
        // наказание бьёт бойца, которым враг пытался спастись от приговора
        moment: 'afterCombat',
        text: 'Наказание: нанесите участвовавшему в битве бойцу оппонента 3 урона.',
        when: [
          { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
          { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
          { fact: 'COMBAT', params: { bonus: 'opponent', over: '$mine' } },
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          { fact: 'FIGHTERS', params: { fighterIds: '$foe' }, min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foe', delta: -3 }],
      },
    ],
  },
  {
    // единственная карта без привязки к бойцу: играется и за Амат, и за Анубиса
    id: 'anubis_07',
    title: 'Обряд бальзамирования',
    type: 'hybrid',
    value: 3,
    bonus: 3,
    quantity: 2,
    fighter: 'any',
    art: 'card-anubis_07.webp',
    text: 'ПОСЛЕ БИТВЫ: Можете вернуть 1 карту эффекта из вашего сброса в руку.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Можете вернуть 1 карту эффекта из вашего сброса в руку.',
        // в сбросе нет карт эффекта — возвращать нечего, свойства нет и окна нет;
        // `returnable` отсекает карты, которые не возвращаются в руку никогда («Книга мёртвых»)
        when: [
          {
            fact: 'CARDS',
            params: { zone: 'discard', type: 'effect', returnable: true, min: 1 },
            var: 'spells',
          },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            // карты сброса приходят готовыми кандидатами окна: `optionId` — ключ копии,
            // `title` — название карты (его рисует клиент), им же карта возвращается через `SET_CARDS`
            op: 'open',
            kind: 'options',
            candidates: '$spells',
            count: 1,
            required: false,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Верните выбранную карту эффекта из вашего сброса в руку.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [
          {
            action: 'SET_CARDS',
            op: 'move',
            from: 'discard',
            to: 'hand',
            cardIds: '$picked',
          },
        ],
      },
    ],
  },
  {
    // усиление работает ресурсом: шаг Анубиса равен тому, что лежало сверху колоды.
    // Цена — карту видят все, и она уходит под низ колоды, то есть вернётся не скоро
    id: 'anubis_08',
    title: 'Тайна канопы',
    type: 'hybrid',
    value: 3,
    bonus: 3,
    quantity: 3,
    fighter: 'anubis',
    art: 'card-anubis_08.webp',
    text: 'ПОСЛЕ БИТВЫ: Раскройте верхнюю карту своей колоды. Анубис может нанести урон любому бойцу любого противника в своей области, равный бонусу раскрытой карты. Затем положите раскрытую карту под низ колоды.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Раскройте верхнюю карту своей колоды.',
        // колода уже раскрыта (второй «Тайна канопы» в той же битве, «Раскрытием» противника): раскрывать
        // её заново нельзя — `SET_REVEAL open` на открытую колоду падает. Свойства тогда просто нет
        when: [
          { fact: 'FIGHTERS', params: { fighterIds: ['anubis'] }, min: 1 },
          { fact: 'DECK', params: { min: 1 } },
          { fact: 'REVEALED', params: { of: 'self', select: 'cards' }, max: 0 },
        ],
        then: [{ action: 'SET_REVEAL', op: 'open', of: 'self', count: 1 }],
      },
      {
        // урон вместо перехода: цель — чужой боец в области Анубиса, сила удара — бонус раскрытой карты.
        // `budget` читается из снимка (`REVEALED → $bonus`), а снимок появляется только после того,
        // как предыдущее правило его открыло
        moment: 'afterCombat',
        text: 'Анубис может нанести урон любому бойцу любого противника в своей области, равный бонусу раскрытой карты.',
        when: [
          { fact: 'REVEALED', params: { of: 'self', select: 'bonus' }, min: 1, var: 'bonus' },
          {
            fact: 'FIGHTERS',
            params: { side: 'opponent', areaOf: 'anubis' },
            min: 1,
            var: 'targets',
          },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'fighters',
            candidates: '$targets',
            count: 1,
            // «может нанести урон» — свойство необязательное: окно закрывают общей кнопкой, и урона нет.
            // Автовыбора нет даже при единственной цели (`auto`), иначе урон случался бы сам
            // (замечание владельца: урон проигрался без его решения)
            required: false,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Нанесите выбранному бойцу урон, равный бонусу раскрытой карты.',
        when: [
          { fact: 'PICKED', var: 'picked' },
          { fact: 'REVEALED', params: { of: 'self', select: 'bonus' }, min: 1, var: 'bonus' },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$picked', damage: '$bonus' }],
      },
      {
        // «затем положите раскрытую карту под низ колоды» — шаг после удара: окно выбора держит очередь
        // боя, и правило выполняется, когда отметка снята. Правило одно на все исходы: два «убирающих»
        // сработали бы подряд — первое снимает снимок, второе убирает то, чего в раскрытии уже нет
        moment: 'afterCombat',
        text: 'Положите раскрытую карту под низ колоды.',
        when: [{ fact: 'REVEALED', params: { of: 'self', select: 'cards' }, min: 1 }],
        then: [{ action: 'SET_REVEAL', op: 'bottom', of: 'self' }],
      },
    ],
  },
  {
    // покой как ресурс: карта за розыгрыш, а тихий ход даёт выбор из двух верхних
    id: 'anubis_09',
    title: 'Суд молчит',
    type: 'effect',
    value: null,
    bonus: 2,
    quantity: 3,
    fighter: 'anubis',
    art: 'card-anubis_09.webp',
    text: 'Возьмите 1 карту. Если Анубис не двигался в этом ходу, посмотрите 2 верхние карты колоды, возьмите 1 из них, а вторую положите под низ колоды.',
    rules: [
      {
        moment: 'effect',
        text: 'Возьмите 1 карту.',
        then: [{ action: 'SET_CARDS', op: 'draw', count: 1 }],
      },
      {
        // окно выбора открывается само: кандидаты — две верхние карты колоды (колода-верх = конец массива)
        moment: 'effect',
        text: 'Если Анубис не двигался в этом ходу, посмотрите 2 верхние карты колоды, возьмите 1 из них, а вторую положите под низ колоды.',
        when: [
          { fact: 'FIGHTERS', params: { fighterIds: ['anubis'], movedThisTurn: true }, max: 0 },
          { fact: 'CARDS', params: { zone: 'deck', limit: 2, min: 1 }, var: 'top' },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'options',
            candidates: '$top',
            count: 1,
            required: true,
            auto: true,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Возьмите выбранную карту.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [{ action: 'SET_CARDS', op: 'move', from: 'deck', to: 'hand', cardIds: '$picked' }],
      },
      {
        // вторая из двух верхних уходит под низ; её ключ — верх колоды без выбранной карты
        moment: 'picked',
        text: 'Вторую карту положите под низ колоды.',
        when: [
          { fact: 'PICKED', var: 'picked' },
          {
            fact: 'CARDS',
            params: { zone: 'deck', exclude: '$picked', limit: 1, min: 1 },
            var: 'rest',
          },
        ],
        then: [{ action: 'SET_CARDS', op: 'bottom', from: 'deck', cardIds: '$rest' }],
      },
    ],
  },
  {
    // план Б: возврата у Амат нет, поэтому потеря зверя оплачивается здоровьем Анубиса и пеленой
    id: 'anubis_10',
    title: 'Плач по Амат',
    type: 'effect',
    value: null,
    bonus: 1,
    quantity: 1,
    fighter: 'anubis',
    art: 'card-anubis_10.webp',
    text: 'Если Амат убита, восстановите 2 здоровья Анубису и сделайте Пелену активной до начала вашего следующего хода.',
    rules: [
      {
        moment: 'effect',
        text: 'Если Амат убита, восстановите 2 здоровья Анубису и сделайте Пелену активной до начала вашего следующего хода.',
        when: [
          // гибель именно Амат, а не любого помощника: при втором помощнике «Плач» не должен
          // срабатывать на его смерть — так написано в тексте карты
          { fact: 'LOST', params: { group: 'amat' }, min: 1 },
          // лечить некого, если Анубиса уже нет на поле: свойства тогда нет
          { fact: 'FIGHTERS', params: { fighterIds: ['anubis'] }, min: 1, var: 'hero' },
        ],
        then: [
          { action: 'SET_HEALTH', fighterIds: '$hero', delta: 2 },
          // пелена поднимается временно: к началу своего следующего хода вернётся в прежнее состояние
          { action: 'SET_ITEM', group: 'shroud', to: 'active', until: 'turnStart' },
        ],
      },
    ],
  },
  {
    // сожжение улик: удар в лицо за каждую карту эффекта, уже ушедшую в сброс.
    // `noReturn` — карта остаётся в сбросе навсегда: «Обряд бальзамирования» её не вернёт
    // (факт `CARDS { returnable: true }`), поэтому петли «вернул → сжёг снова» нет
    id: 'anubis_11',
    title: 'Книга мёртвых',
    type: 'effect',
    value: null,
    bonus: 3,
    quantity: 1,
    fighter: 'anubis',
    art: 'card-anubis_11.webp',
    noReturn: true,
    text: 'Если Анубис не двигался в этом ходу, нанесите герою оппонента урон, равный количеству карт эффектов в вашем сбросе. Когда эта карта уходит в сброс, она навсегда остаётся там и не может быть возвращена в руку владельца никаким способом.',
    rules: [
      {
        moment: 'effect',
        text: 'Если Анубис не двигался в этом ходу, нанесите герою оппонента урон, равный количеству карт эффектов в вашем сбросе.',
        when: [
          // сжигать можно только стоя: шаг гасит приговор, как и у «Кара стража»
          { fact: 'FIGHTERS', params: { fighterIds: ['anubis'], movedThisTurn: true }, max: 0 },
          // врагов бывает несколько (FFA, команды): сторону берём `side`, а не роль `of` — роль отвечает
          // «тот, кто напротив», и урон уходил первому по порядку без выбора игрока
          { fact: 'FIGHTERS', params: { side: 'opponent', type: 'hero' }, min: 1, var: 'heroes' },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'fighters',
            candidates: '$heroes',
            count: 1,
            required: true,
            // вражеский герой один (дуэль) — движок отмечает его сам
            auto: true,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Нанесите выбранному герою урон, равный количеству карт эффектов в вашем сбросе.',
        when: [
          { fact: 'PICKED', var: 'picked' },
          // карта уже в сбросе, когда разыгрываются её правила, — минимум 1 урона
          {
            fact: 'CARDS',
            params: { zone: 'discard', type: 'effect', count: true },
            min: 1,
            var: 'n',
          },
          { fact: 'FIGHTERS', params: { fighterIds: '$picked', type: 'hero' }, min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$picked', damage: '$n' }],
      },
      {
        // проба «сработает ли эффект» считает сброс без самой карты: тогда бьём ровно на 1
        moment: 'picked',
        text: 'Нанесите выбранному герою 1 урон.',
        when: [
          { fact: 'PICKED', var: 'picked' },
          { fact: 'CARDS', params: { zone: 'discard', type: 'effect', count: true }, max: 0 },
          { fact: 'FIGHTERS', params: { fighterIds: '$picked', type: 'hero' }, min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$picked', damage: 1 }],
      },
    ],
  },
  {
    // выход из окружения на любое расстояние: постановка без прохода (`teleport`), поэтому покой
    // не ломается — «Суд молчит» и «Кара стража» в этом же ходу ещё работают
    id: 'anubis_12',
    title: 'Путь на закат',
    type: 'effect',
    value: null,
    bonus: 1,
    quantity: 2,
    fighter: 'anubis',
    art: 'card-anubis_12.webp',
    terrains: ['desert'],
    text: 'Поставьте Анубиса на свободную клетку пустыни. Восстановите Анубису 1 здоровье.',
    rules: [
      {
        moment: 'effect',
        text: 'Поставьте Анубиса на свободную клетку пустыни.',
        // замороженный не телепортируется: без проверки окно открывалось, а клик падал
        when: [
          { fact: 'FIGHTERS', params: { fighterIds: ['anubis'], frozen: false }, min: 1 },
          { fact: 'CELLS', params: { terrain: 'desert', free: true, min: 1 }, var: 'cells' },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'cells',
            candidates: '$cells',
            count: 1,
            required: true,
            moverFighterId: 'anubis',
            // свободный песок может быть один: тогда движок отмечает его сам
            auto: true,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Поставьте Анубиса на выбранную клетку пустыни и восстановите ему 1 здоровье.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [
          { action: 'SET_FIGHTER_CELL', fighterId: 'anubis', cellId: '$picked', teleport: true },
          { action: 'SET_HEALTH', fighterIds: ['anubis'], delta: 1 },
        ],
      },
    ],
  },
  {
    // карта Амат, но id — героя: у помощников своих префиксов нет (`.docs/hero-algorithm.md` §7).
    // победа Амат забирает вес чужой карты: она лечится на её бонус. Весы: мир уводит зверя на песок, злоба — бьёт героя
    id: 'anubis_13',
    title: 'Амат ждёт',
    type: 'attack',
    value: 4,
    bonus: 3,
    quantity: 2,
    fighter: 'amat',
    art: 'card-anubis_13.webp',
    tags: ['scales'],
    text: 'ПОСЛЕ БИТВЫ: Если вы победили, восстановите здоровье Амат, равное бонусу карты оппонента. Помилование. ПОСЛЕ БИТВЫ: Вы можете поставить Амат на свободную клетку пустыни. Наказание. ПОСЛЕ БИТВЫ: Нанесите герою оппонента 3 урона.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Если вы победили, восстановите здоровье Амат, равное бонусу карты оппонента.',
        when: [
          { fact: 'COMBAT', params: { winner: 'self' } },
          { fact: 'COMBAT', params: { bonus: 'opponent', min: 1 }, var: 'bonus' },
          { fact: 'FIGHTERS', params: { fighterIds: ['amat'] }, min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: ['amat'], delta: '$bonus' }],
      },
      {
        // помилование: Амат уходит на песок, подальше от врага; окно клеток необязательное
        moment: 'afterCombat',
        text: 'Помилование: вы можете поставить Амат на свободную клетку пустыни.',
        when: [
          { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
          { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
          { fact: 'COMBAT', params: { bonus: 'opponent', max: '$mine' } },
          { fact: 'FIGHTERS', params: { fighterIds: ['amat'], frozen: false }, min: 1 },
          { fact: 'CELLS', params: { terrain: 'desert', free: true, min: 1 }, var: 'cells' },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'cells',
            candidates: '$cells',
            count: 1,
            required: false,
            // «вы можете поставить»: решает игрок, поэтому окно ждёт выбора или отказа даже при одном песке
            manual: true,
            moverFighterId: 'amat',
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Поставьте Амат на выбранную клетку пустыни.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [{ action: 'SET_FIGHTER_CELL', fighterId: 'amat', cellId: '$picked', teleport: true }],
      },
      {
        // наказание — только против сильнейших козырей: прямой урон герою оппонента
        moment: 'afterCombat',
        text: 'Наказание: нанесите герою оппонента 3 урона.',
        when: [
          { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
          { fact: 'COMBAT', params: { bonus: 'self' }, var: 'mine' },
          { fact: 'COMBAT', params: { bonus: 'opponent', over: '$mine' } },
          { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
          { fact: 'FIGHTERS', params: { of: '$enemy', type: 'hero', min: 1 }, var: 'hero' },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$hero', delta: -3 }],
      },
    ],
  },
  {
    // вторая форма «поедания»: зверь вырывает защиту из рук. Экшен сам решает,
    // есть ли защитнику чем меняться: нет — защиты нет, есть — окно обязательное.
    // Тип — атака, а не гибрид (решение владельца): свойство говорит про защищающегося,
    // то есть работает только когда бьёт зверь; в защиту карта была бы мёртвым текстом
    id: 'anubis_14',
    title: 'Амат разрывает',
    type: 'attack',
    value: 5,
    bonus: 2,
    quantity: 1,
    fighter: 'amat',
    art: 'card-anubis_14.webp',
    text: 'ВО ВРЕМЯ БИТВЫ: Защищающийся сбрасывает выложенную карту. Если у него есть другая карта защиты или гибрид — он обязан защищаться ею, иначе защита 0.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Защищающийся сбрасывает выложенную карту. Если у него есть другая карта защиты или гибрид — он обязан защищаться ею, иначе защита 0.',
        then: [{ action: 'SET_COMBAT', op: 'replaceDefense' }],
      },
    ],
  },
];
