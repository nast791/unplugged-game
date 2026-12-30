/**
 * Колода Дороти: 13 своих карт / 30 копий. Общими картами колоды больше не собираются (решение владельца,
 * m04728): «Ловкость рук» и «Дружный отпор» — свои копии того, что раньше брали из общего пула
 * («Обманный маневр» и «Залп»), с теми же числами и правилами. Разбор колоды — `passport.md` §7.
 */
export default [
  {
    // Тото — приманка: боец противника из этой битвы меняется с ним местами, а Дороти получает
    // лишнее действие. Так врага, который держал дистанцию, затаскивают в её ближний бой
    id: 'dorothy_01',
    title: 'Тото отвлекает',
    type: 'attack',
    value: 4,
    bonus: 4,
    quantity: 3,
    fighter: 'dorothy',
    text: 'ПОСЛЕ БИТВЫ: Получите 1 дополнительное действие. Поменяйте местами бойца оппонента, участвовавшего в битве, и Тото.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Получите 1 дополнительное действие.',
        then: [{ action: 'SET_ACTIONS', delta: 1 }],
      },
      {
        moment: 'afterCombat',
        text: 'Поменяйте местами бойца оппонента, участвовавшего в битве, и Тото.',
        when: [
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          // боец противника мог погибнуть в бою, а Тото — не стоять на поле: тогда меняться не с кем;
          // замороженному движок закрывает и обмен, и телепорт, поэтому таких бойцов сюда не пускаем
          { fact: 'FIGHTERS', params: { fighterIds: '$foe', frozen: false }, min: 1, var: 'foes' },
          { fact: 'FIGHTERS', params: { group: 'toto', frozen: false }, min: 1, var: 'toto' },
        ],
        then: [{ action: 'SWAP_FIGHTERS', a: 'toto', b: '$foe' }],
      },
    ],
  },
  {
    // она не воин, она импровизирует: вода против огня и сухого песка
    id: 'dorothy_02',
    title: 'Ведро воды',
    type: 'attack',
    value: 4,
    bonus: 1,
    quantity: 3,
    fighter: 'any',
    terrains: ['desert', 'lava'],
    text: 'ВО ВРЕМЯ БИТВЫ: Если цель стоит на клетке лавы или пустыни, значение карты +3.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если цель стоит на клетке лавы или пустыни, значение карты +3.',
        when: [{ fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' }],
        // две земли — две ветки «или»: на клетке с двумя землями +3 приходит один раз, а не дважды
        any: [
          [{ fact: 'FIGHTERS', params: { fighterIds: '$foe', terrain: 'lava' }, min: 1 }],
          [{ fact: 'FIGHTERS', params: { fighterIds: '$foe', terrain: 'desert' }, min: 1 }],
        ],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 3 }],
      },
    ],
  },
  {
    // держится, пока рядом есть живое плечо: Тото, другой помощник, союзник по команде
    id: 'dorothy_03',
    title: 'Вдвоём не страшно',
    type: 'defense',
    value: 3,
    bonus: 2,
    quantity: 3,
    fighter: 'any',
    text: 'ВО ВРЕМЯ БИТВЫ: Если рядом с защищающимся бойцом стоит другой дружественный боец, значение карты +2.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если рядом с защищающимся бойцом стоит другой дружественный боец, значение карты +2.',
        when: [{ fact: 'COMBAT', params: { select: 'self' }, var: 'self' }],
        // «другой»: сама клетка бойца в подсчёт не идёт (adjacentTo отбрасывает расстояние 0)
        any: [
          [{ fact: 'FIGHTERS', params: { side: 'self', adjacentTo: '$self' }, min: 1 }],
          [{ fact: 'FIGHTERS', params: { side: 'teammate', adjacentTo: '$self' }, min: 1 }],
        ],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
      },
    ],
  },
  {
    // развилка вместо линейного эффекта: залечиться, добрать карту или оттолкнуть атакующего.
    // Выбор **обязательный**: в тексте нет «можете», значит отказ невозможен (`required: true`)
    id: 'dorothy_04',
    title: 'Распутье',
    type: 'hybrid',
    value: 4,
    bonus: 1,
    quantity: 2,
    fighter: 'dorothy',
    text: 'ПОСЛЕ БИТВЫ: Выберите одно свойство',
    options: [
      { id: 'heal', text: 'Восстановите Дороти 2 здоровья.' },
      { id: 'draw', text: 'Возьмите 1 карту.' },
      {
        id: 'push',
        text: 'Сдвиньте бойца оппонента, участвовавшего в битве, на расстояние до 2 клеток.',
      },
    ],
    rules: [
      {
        moment: 'afterCombat',
        text: 'Выберите одно свойство',
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'options',
            count: 1,
            required: true,
            candidates: ['heal', 'draw', 'push'],
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Восстановите Дороти 2 здоровья.',
        when: [
          { fact: 'PICKED', params: { is: 'heal' } },
          { fact: 'FIGHTERS', params: { side: 'self', type: 'hero' }, min: 1, var: 'heroes' },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$heroes', delta: 2 }],
      },
      {
        moment: 'picked',
        text: 'Возьмите 1 карту.',
        when: [{ fact: 'PICKED', params: { is: 'draw' } }],
        then: [{ action: 'SET_CARDS', op: 'draw', count: 1 }],
      },
      {
        moment: 'picked',
        text: 'Сдвиньте бойца оппонента, участвовавшего в битве, на расстояние до 2 клеток.',
        when: [
          { fact: 'PICKED', params: { is: 'push' } },
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          // атакующий мог погибнуть в бою — тогда двигать некого
          { fact: 'FIGHTERS', params: { fighterIds: '$foe' }, min: 1, var: 'foes' },
        ],
        then: [
          { action: 'SET_MOVEMENT', op: 'open', fighters: '$foes', budget: 2, optional: true },
        ],
      },
    ],
  },
  {
    // контр-игра: против героя противника защита крепче, против его своры — обычная
    id: 'dorothy_05',
    title: 'Упрямство странницы',
    type: 'defense',
    value: 4,
    bonus: 2,
    quantity: 2,
    fighter: 'any',
    text: 'ВО ВРЕМЯ БИТВЫ: Если атакует герой противника, значение карты +2.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если атакует герой противника, значение карты +2.',
        when: [
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          { fact: 'FIGHTERS', params: { fighterIds: '$foe', type: 'hero' }, min: 1 },
        ],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
      },
    ],
  },
  {
    // собака работает, пока у хозяйки есть чем играть: награда за широкую руку
    id: 'dorothy_06',
    title: 'Грызёт за пятки',
    type: 'hybrid',
    value: 3,
    bonus: 1,
    quantity: 2,
    fighter: 'toto',
    text: 'ВО ВРЕМЯ БИТВЫ: Если в руке 4 карты или больше, значение карты +2.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если в руке 4 карты или больше, значение карты +2.',
        when: [{ fact: 'HAND', params: { min: 4 } }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
      },
    ],
  },
  {
    // след не теряется: собака догоняет в любом исходе, а победа ещё и обновляет руку.
    // Действие гибридной карте не даём — добавочное действие принадлежит только атаке
    id: 'dorothy_07',
    title: 'Взять след',
    type: 'hybrid',
    value: 2,
    bonus: 2,
    quantity: 3,
    fighter: 'toto',
    text: 'ПОСЛЕ БИТВЫ: Переместите Тото на расстояние до 3 клеток. Если вы победили, доберите 1 карту.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Переместите Тото на расстояние до 3 клеток.',
        when: [
          // Тото убит — карта гаснет: это его карта, и шаг некому делать
          { fact: 'FIGHTERS', params: { group: 'toto' }, min: 1, var: 'toto' },
        ],
        then: [
          { action: 'SET_MOVEMENT', op: 'open', fighters: '$toto', budget: 3, optional: true },
        ],
      },
      {
        moment: 'afterCombat',
        text: 'Если вы победили, доберите 1 карту.',
        when: [
          { fact: 'COMBAT', params: { winner: 'self' } },
          { fact: 'FIGHTERS', params: { group: 'toto' }, min: 1 },
        ],
        then: [{ action: 'SET_CARDS', op: 'draw', count: 1 }],
      },
    ],
  },
  {
    // удар «наотмашь» достаёт даже проигранный бой: 2 урона бойцу противника из этой битвы,
    // а если это помощник — ещё 2 урона его герою (условия правил читаются до действий,
    // поэтому помощника можно снять первым уроном и всё равно задеть хозяйского героя);
    // победа в бою добавляет ещё 4 урона тому же бойцу (правило владельца, m02244)
    id: 'dorothy_08',
    title: 'Слепая ярость',
    type: 'attack',
    value: 3,
    bonus: 2,
    quantity: 3,
    fighter: 'dorothy',
    text: 'ПОСЛЕ БИТВЫ: Нанесите 2 урона бойцу противника, участвовавшему в битве. Если этот боец — помощник, нанесите также 2 урона герою этого противника. Если вы победили, нанесите 4 урона бойцу противника, участвовавшему в битве.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Нанесите 2 урона бойцу противника, участвовавшему в битве.',
        when: [
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          // боец противника мог погибнуть в бою — тогда добивать некого
          { fact: 'FIGHTERS', params: { fighterIds: '$foe' }, min: 1, var: 'foes' },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foes', delta: -2 }],
      },
      {
        moment: 'afterCombat',
        text: 'Если этот боец — помощник, нанесите также 2 урона герою этого противника.',
        when: [
          // помощник противника в этой битве: тип читается и у погибшего — из записи боя
          // (`COMBAT { select, type }`), поэтому ветка работает и когда 2 урона выше его уже сняли
          { fact: 'COMBAT', params: { select: 'opponent', type: 'assistant' }, var: 'foe' },
          // герой того же противника: `of` берёт бойцов одного игрока
          { fact: 'COMBAT', params: { player: 'opponent' }, var: 'enemy' },
          { fact: 'FIGHTERS', params: { of: '$enemy', type: 'hero' }, min: 1, var: 'heroes' },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$heroes', delta: -2 }],
      },
      {
        moment: 'afterCombat',
        text: 'Если вы победили, нанесите 4 урона бойцу противника, участвовавшему в битве.',
        when: [
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          // «вы победили» — исход уже записан в `lastCombat` при расчёте боя
          { fact: 'COMBAT', params: { winner: 'self' } },
          { fact: 'FIGHTERS', params: { fighterIds: '$foe' }, min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foe', delta: -4 }],
      },
    ],
  },
  {
    id: 'dorothy_09',
    title: 'Зелёные очки',
    type: 'effect',
    value: null,
    bonus: 3,
    quantity: 2,
    fighter: 'any',
    text: 'Возьмите 2 карты. Если на соседней клетке с вашим героем стоит другой дружественный боец, можете нанести 1 урона бойцу противника в области своего героя.',
    rules: [
      {
        moment: 'effect',
        text: 'Возьмите 2 карты.',
        then: [{ action: 'SET_CARDS', op: 'draw', count: 2 }],
      },
      {
        // урон — необязательный второй шаг, но только при соседнем дружественном бойце
        moment: 'effect',
        text: 'Если на соседней клетке с вашим героем стоит другой дружественный боец, можете нанести 1 урона бойцу противника в области своего героя.',
        when: [
          { fact: 'FIGHTERS', params: { fighterIds: ['dorothy'], min: 1 }, var: 'hero' },
          // цель — только чужая сторона: свой боец и союзник в команде целью не становятся
          { fact: 'FIGHTERS', params: { areaOf: '$hero', side: 'opponent' }, min: 1, var: 'targets' },
        ],
        any: [
          // «другой дружественный» — свой помощник (в дуэли это Тото) или союзник по команде
          [{ fact: 'FIGHTERS', params: { side: 'self', adjacentTo: 'dorothy' }, min: 1 }],
          [{ fact: 'FIGHTERS', params: { side: 'teammate', adjacentTo: 'dorothy' }, min: 1 }],
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'fighters',
            candidates: '$targets',
            count: 1,
            required: false,
          },
        ],
      },
      {
        // сосед повторён: бот проверяет picked-правила до выбора цели (pickedRuleFeasible)
        moment: 'picked',
        text: 'Нанесите 1 урона выбранному бойцу.',
        when: [
          { fact: 'PICKED', var: 'picked' },
          { fact: 'FIGHTERS', params: { fighterIds: ['dorothy'], min: 1 } },
        ],
        any: [
          [{ fact: 'FIGHTERS', params: { side: 'self', adjacentTo: 'dorothy' }, min: 1 }],
          [{ fact: 'FIGHTERS', params: { side: 'teammate', adjacentTo: 'dorothy' }, min: 1 }],
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$picked', delta: -1 }],
      },
    ],
  },
  {
    // обезьяны переносят пару: один розыгрыш — два перемещения, чтобы собраться в одной области
    id: 'dorothy_10',
    title: 'Золотая шапка',
    type: 'effect',
    value: null,
    // бонус 3 — единственная такая карта колоды (правило `.docs/hero-algorithm.md` §6)
    bonus: 3,
    quantity: 2,
    fighter: 'dorothy',
    text: 'Сдвиньте Дороти и Тото: каждый может пройти до 4 клеток, в том числе через бойцов противника.',
    rules: [
      {
        moment: 'effect',
        text: 'Сдвиньте Дороти и Тото: каждый может пройти до 4 клеток, в том числе через бойцов противника.',
        // Тото убит — шапка несёт одну Дороти: список строится из тех, кто на поле
        when: [
          {
            fact: 'FIGHTERS',
            params: { side: 'self', fighterIds: ['dorothy', 'toto'] },
            min: 1,
            var: 'pair',
          },
        ],
        then: [
          {
            action: 'SET_MOVEMENT',
            op: 'open',
            fighters: '$pair',
            budget: 4,
            optional: true,
            // обезьяны перебираются по крышам: бойцы противника на пути не останавливают
            throughEnemies: true,
          },
        ],
      },
    ],
  },
  {
    // козырь колоды: единственная печатная пятёрка, одна копия. Пришла на место «Подмоги» (m02680):
    // вместо возврата Тото — разгон чужой своры из области Дороти
    id: 'dorothy_11',
    title: 'Ураган',
    type: 'attack',
    value: 5,
    bonus: 3,
    quantity: 1,
    fighter: 'dorothy',
    text: 'ПОСЛЕ БИТВЫ: Сдвиньте каждого бойца противника в области Дороти на расстояние до 2 клеток.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Сдвиньте каждого бойца противника в области Дороти на расстояние до 2 клеток.',
        when: [
          // область Дороти — и только враги: свои бойцы в том же секторе остаются на месте.
          // `side: 'opponent'` — все бойцы врагов (в партии на четверых это любые чужие стороны)
          { fact: 'FIGHTERS', params: { fighterIds: ['dorothy'], min: 1 }, var: 'dorothy' },
          {
            fact: 'FIGHTERS',
            params: { side: 'opponent', areaOf: '$dorothy' },
            min: 1,
            var: 'foes',
          },
        ],
        then: [
          { action: 'SET_MOVEMENT', op: 'open', fighters: '$foes', budget: 2, optional: true },
        ],
      },
    ],
  },
  {
    // своя копия «отмены свойств» (прежде — общий «Обманный маневр»): фокус, который ломает текст чужой
    // карты в бою. Числа и правила те же, имя — её собственное: общими картами колоды больше не
    // собираются (решение владельца, m04728)
    id: 'dorothy_12',
    title: 'Ловкость рук',
    type: 'hybrid',
    value: 3,
    bonus: 1,
    quantity: 2,
    fighter: 'any',
    text: 'МГНОВЕННО: Свойства карты оппонента в этой битве не действуют.',
    rules: [
      {
        moment: 'immediately',
        text: 'Свойства карты оппонента в этой битве не действуют.',
        // у карты противника нет ни одного свойства — отменять нечего, шаг помечается skipped
        when: [{ fact: 'COMBAT', params: { effects: 'opponent' }, min: 1 }],
        then: [{ action: 'SET_COMBAT', op: 'cancelEffects', side: 'opponent' }],
      },
    ],
  },
  {
    // своя копия «залпа» (прежде — общий «Залп»): ответ на рой — урон всем бойцам противника в
    // области, где стоит свой боец. Тото рядом с Дороти удваивает залп: вдвоём они и держат свору
    id: 'dorothy_13',
    title: 'Дружный отпор',
    type: 'attack',
    value: 3,
    bonus: 2,
    quantity: 2,
    fighter: 'any',
    text: 'ПОСЛЕ БИТВЫ: 1 урон всем бойцам противника в области вашего бойца. Если ещё один дружественный боец находится в одной области с тем, кто разыгрывает эту карту, нанесите 2 урона вместо 1.',
    rules: [
      {
        // напарник в той же области — отпор вдвое сильнее
        moment: 'afterCombat',
        text: 'Если ещё один дружественный боец в той же области — 2 урона всем бойцам противника в ней.',
        when: [
          // свой боец из этой битвы: он ещё на поле, и его область известна
          { fact: 'COMBAT', params: { select: 'self' }, var: 'ours' },
          { fact: 'FIGHTERS', params: { side: 'self', areaOf: '$ours', min: 2 } },
          {
            fact: 'FIGHTERS',
            params: { side: 'opponent', areaOf: '$ours' },
            min: 1,
            var: 'foes',
          },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foes', delta: -2 }],
      },
      {
        // один в области — базовый урон
        moment: 'afterCombat',
        text: '1 урон всем бойцам противника в области вашего бойца.',
        when: [
          { fact: 'COMBAT', params: { select: 'self' }, var: 'ours' },
          { fact: 'FIGHTERS', params: { side: 'self', areaOf: '$ours' }, max: 1 },
          {
            fact: 'FIGHTERS',
            params: { side: 'opponent', areaOf: '$ours' },
            min: 1,
            var: 'foes',
          },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foes', delta: -1 }],
      },
    ],
  },
];
