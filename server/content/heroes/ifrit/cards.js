/**
 * Колода Ифрита: 14 уникальных карт, 30 копий, общих карт пула нет. Разбор — `passport.md` §7.
 *
 * Оси героя: **темп** (умение покупает третье действие духом, «Уголь тлеет до золы» возвращается в руку,
 * «Счёт ударов» награждает поздний удар) и **позиция** (дальний бой на 3 клетки, сдвиги чужих,
 * «Пепельный ветер» сквозь строй, «Вспышка гнева» отталкивает соседа). Карта без свойств в колоде ровно одна.
 */
export default [
  {
    // единственная простая карта колоды: самый крупный удар без условий, поэтому копий две
    id: 'ifrit_01',
    title: 'Чистое пламя',
    type: 'attack',
    value: 6,
    bonus: 1,
    quantity: 2,
    fighter: 'ifrit',
    text: '',
    rules: [],
  },
  {
    // наказание за бой на своей земле: урон бойцу; рука врага больше не трогается
    id: 'ifrit_02',
    title: 'Клеймо магмы',
    type: 'attack',
    value: 4,
    bonus: 3,
    quantity: 3,
    fighter: 'ifrit',
    terrains: ['lava'],
    text: 'ПОСЛЕ БИТВЫ: Если Ифрит стоит на клетке лавы, нанесите бойцу противника из этой битвы 2 урона.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Если Ифрит стоит на клетке лавы, нанесите бойцу противника из этой битвы 2 урона.',
        when: [
          { fact: 'FIGHTERS', params: { fighterIds: ['ifrit'], terrain: 'lava' }, min: 1 },
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foes' },
          { fact: 'FIGHTERS', params: { fighterIds: '$foes' }, min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foes', delta: -2 }],
      },
    ],
  },
  {
    // карта выгорает: сыграна с лавы — вернулась в руку на 1 слабее, на нуле остаётся в сбросе
    id: 'ifrit_03',
    title: 'Уголь тлеет до золы',
    type: 'attack',
    value: 3,
    bonus: 2,
    quantity: 2,
    fighter: 'ifrit',
    terrains: ['lava'],
    text: 'ПОСЛЕ БИТВЫ: Если Ифрит стоит на клетке лавы, положите эту карту обратно в руку со значением на 1 меньше. При значении 0 карта остаётся в сбросе.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Если Ифрит стоит на клетке лавы, положите эту карту обратно в руку со значением на 1 меньше. При значении 0 карта остаётся в сбросе.',
        when: [{ fact: 'FIGHTERS', params: { fighterIds: ['ifrit'], terrain: 'lava' }, min: 1 }],
        // возвращается именно эта копия: у каждой своё значение, поэтому выгорают они по отдельности
        then: [{ action: 'RECALL_PLAYED_CARD', valueDelta: -1 }],
      },
    ],
  },
  {
    // зов звучит на пепелище: карта стоит 6, только когда ни одного духа не осталось.
    // Духи — топливо умения, и сожжённый последний дух оплачивает и действие, и эту карту.
    // Свойство бесплатное и автоматическое, поэтому окна выбора здесь нет
    id: 'ifrit_04',
    title: 'Зов пепла',
    type: 'attack',
    value: 4,
    bonus: 3,
    quantity: 2,
    fighter: 'ifrit',
    text: 'МГНОВЕННО: Если все духи мертвы, значение этой карты становится 6. ПОСЛЕ БИТВЫ: Если вы победили, возьмите 1 карту.',
    rules: [
      {
        moment: 'immediately',
        text: 'Если все духи мертвы, значение этой карты становится 6.',
        when: [{ fact: 'FIGHTERS', params: { side: 'self', group: 'ash', min: 0, max: 0 } }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', to: 6 }],
      },
      {
        moment: 'afterCombat',
        text: 'Если вы победили, возьмите 1 карту.',
        when: [{ fact: 'COMBAT', params: { winner: 'self' } }],
        then: [{ action: 'SET_CARDS', op: 'draw', count: 1 }],
      },
    ],
  },
  {
    // единственная защита колоды: значение покупается здоровьем Ифрита, а не картой руки.
    // Свойство необязательное: окно подсвечивает самого Ифрита, клик по нему — плата,
    // «Закончить эффект» — отказ, и щит остаётся 3
    id: 'ifrit_05',
    title: 'Тлеющая кожа',
    type: 'defense',
    value: 3,
    bonus: 2,
    quantity: 2,
    fighter: 'ifrit',
    text: 'МГНОВЕННО: Можете нанести себе 1 урон, тогда значение карты +3.',
    rules: [
      {
        moment: 'immediately',
        text: 'Можете нанести себе 1 урон, тогда значение карты +3.',
        // жертва своим здоровьем — всегда решение игрока: движок его не выбирает сам (manual)
        when: [{ fact: 'FIGHTERS', params: { fighterIds: ['ifrit'] }, min: 1, var: 'hero' }],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            candidates: '$hero',
            count: 1,
            required: false,
            manual: true,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Можете нанести себе 1 урон, тогда значение карты +3.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [
          // платим до прибавки: 1 HP уходит своему герою, затем значение карты растёт на 3
          { action: 'SET_HEALTH', fighterIds: '$picked', delta: -1 },
          { action: 'SET_COMBAT', op: 'value', side: 'self', delta: 3 },
        ],
      },
    ],
  },
  {
    // карта духов: свойство зависит от того, сколько духов ещё живо (3 → +3, 2 → +2, 1 → +1).
    // Печатное 3 (было 2): с двумя духами это 5, с тремя — 6, и карта перестаёт быть мусором,
    // который бот сбрасывал чаще, чем играл (замер §77, решение владельца)
    id: 'ifrit_06',
    title: 'Пепельная стая',
    type: 'hybrid',
    value: 3,
    bonus: 3,
    quantity: 2,
    fighter: 'ash',
    text: 'ВО ВРЕМЯ БИТВЫ: Если на поле три пепельных духа, значение карты +3; если два — +2; если один — +1.',
    rules: [
      {
        // три исхода одного свойства: у каждого своя строка в окне боя — видно, какой порог сошёлся
        moment: 'duringCombat',
        text: 'Если на поле три пепельных духа, значение карты +3.',
        when: [{ fact: 'FIGHTERS', params: { side: 'self', group: 'ash', min: 3, max: 3 } }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 3 }],
      },
      {
        moment: 'duringCombat',
        text: 'Если на поле два пепельных духа, значение карты +2.',
        when: [{ fact: 'FIGHTERS', params: { side: 'self', group: 'ash', min: 2, max: 2 } }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
      },
      {
        moment: 'duringCombat',
        text: 'Если на поле один пепельный дух, значение карты +1.',
        when: [{ fact: 'FIGHTERS', params: { side: 'self', group: 'ash', min: 1, max: 1 } }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 1 }],
      },
    ],
  },
  {
    // удар по руке: духи выбивают карту, пока герой держит дистанцию
    id: 'ifrit_07',
    title: 'Дымная завеса',
    type: 'hybrid',
    value: 2,
    bonus: 2,
    quantity: 2,
    fighter: 'any',
    text: 'ВО ВРЕМЯ БИТВЫ: Уменьшите значение карты противника в этой битве на число мёртвых Пепельных духов, но не ниже 0.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Мёртвых духов 3: значение карты противника уменьшается на 3.',
        when: [{ fact: 'FIGHTERS', params: { side: 'self', group: 'ash', min: 0, max: 0 } }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'opponent', delta: -3, floor: 0 }],
      },
      {
        moment: 'duringCombat',
        text: 'Мёртвых духов 2: значение карты противника уменьшается на 2.',
        when: [{ fact: 'FIGHTERS', params: { side: 'self', group: 'ash', min: 1, max: 1 } }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'opponent', delta: -2, floor: 0 }],
      },
      {
        moment: 'duringCombat',
        text: 'Мёртвых духов 1: значение карты противника уменьшается на 1.',
        when: [{ fact: 'FIGHTERS', params: { side: 'self', group: 'ash', min: 2, max: 2 } }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'opponent', delta: -1, floor: 0 }],
      },
    ],
  },
  {
    // добор за битву, а победа поджигает клетку под Ифритом: добавка живёт до конца хода
    // владельца, поэтому годится и в защиту — на свой ход Ифрит уже стоит на лаве
    id: 'ifrit_08',
    title: 'Выжженная земля',
    type: 'hybrid',
    value: 4,
    bonus: 2,
    quantity: 2,
    fighter: 'any',
    terrains: ['lava'],
    text: 'ПОСЛЕ БИТВЫ: Доберите 1 карту. Если вы победили, клетка Ифрита до конца вашего хода получает дополнительную землю лавы, если на ней меньше 3 земель.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Доберите 1 карту.',
        then: [{ action: 'SET_CARDS', op: 'draw', count: 1 }],
      },
      {
        moment: 'afterCombat',
        text: 'Если вы победили, клетка Ифрита до конца вашего хода получает дополнительную землю лавы, если на ней меньше 3 земель.',
        when: [
          { fact: 'COMBAT', params: { winner: 'self' } },
          // `min: 1` обязателен: `FIGHTERS` без него пропускает **пустой** список, а героя может уже не
          // быть на поле (его добило послебоевое свойство защитника) — тогда `$hero` = [] и
          // `SET_CELL_TERRAIN` падает на пустом `cellId`
          { fact: 'FIGHTERS', params: { fighterIds: ['ifrit'] }, min: 1, var: 'hero' },
        ],
        then: [{ action: 'SET_CELL_TERRAIN', op: 'add', cellId: '$hero', terrain: 'lava' }],
      },
    ],
  },
  {
    // отталкивание: бьёт соседа и отбрасывает его до двух клеток — разрыв дистанции с ближником
    id: 'ifrit_09',
    title: 'Вспышка гнева',
    type: 'effect',
    value: null,
    // бонус 3 — единственная такая карта колоды (правило `.docs/hero-algorithm.md` §6)
    bonus: 3,
    quantity: 2,
    fighter: 'ifrit',
    text: 'Нанесите 2 урона любому бойцу на соседней клетке. Переместите этого бойца на расстояние до 2 клеток.',
    rules: [
      {
        moment: 'effect',
        text: 'Нанесите 2 урона любому бойцу на соседней клетке. Переместите этого бойца на расстояние до 2 клеток.',
        when: [
          { fact: 'FIGHTERS', params: { withinOf: 'ifrit', within: 1 }, min: 1, var: 'targets' },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'fighters',
            candidates: '$targets',
            count: 1,
            required: true,
            // сосед остался один — движок отмечает его сам
            auto: true,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Нанесите 2 урона любому бойцу на соседней клетке. Переместите этого бойца на расстояние до 2 клеток.',
        when: [
          { fact: 'PICKED', var: 'picked' },
          { fact: 'FIGHTERS', params: { fighterIds: '$picked' }, min: 1 },
        ],
        then: [
          { action: 'SET_HEALTH', fighterIds: '$picked', delta: -2 },
          // боец мог погибнуть от урона: без `source` окно перемещения не открывается само
          {
            action: 'SET_MOVEMENT',
            op: 'open',
            fighters: '$picked',
            budget: 2,
            optional: true,
            source: 'ifrit_09',
          },
        ],
      },
    ],
  },
  {
    id: 'ifrit_10',
    title: 'Пепельный ветер',
    type: 'effect',
    value: null,
    bonus: 3,
    quantity: 2,
    fighter: 'ifrit',
    text: 'Переместите Ифрита: он может пройти на столько клеток, сколько мёртвых пепельных духов + 2, но не больше 4, в том числе сквозь бойцов противника. За каждый проход через бойца противника тот получает 1 урон, а Ифрит восстанавливает 1 здоровье.',
    rules: [
      {
        // все три духа мертвы: 3 + 2 = 5, но ветер ограничен четырьмя клетками
        moment: 'effect',
        text: 'Мёртвых духов 3: Ифрит проходит до 4 клеток сквозь бойцов противника; за каждый проход через бойца тот получает 1 урон, а Ифрит восстанавливает 1 здоровье.',
        when: [{ fact: 'FIGHTERS', params: { side: 'self', group: 'ash', min: 0, max: 0 } }],
        then: [
          {
            action: 'SET_MOVEMENT',
            op: 'open',
            fighters: ['ifrit'],
            budget: 4,
            throughEnemies: true,
            damageOnPass: 1,
            healOnPass: 1,
            optional: true,
          },
        ],
      },
      {
        moment: 'effect',
        text: 'Мёртвых духов 2: Ифрит проходит до 4 клеток сквозь бойцов противника; за каждый проход через бойца тот получает 1 урон, а Ифрит восстанавливает 1 здоровье.',
        when: [{ fact: 'FIGHTERS', params: { side: 'self', group: 'ash', min: 1, max: 1 } }],
        then: [
          {
            action: 'SET_MOVEMENT',
            op: 'open',
            fighters: ['ifrit'],
            budget: 4,
            throughEnemies: true,
            damageOnPass: 1,
            healOnPass: 1,
            optional: true,
          },
        ],
      },
      {
        moment: 'effect',
        text: 'Мёртвых духов 1: Ифрит проходит до 3 клеток сквозь бойцов противника; за каждый проход через бойца тот получает 1 урон, а Ифрит восстанавливает 1 здоровье.',
        when: [{ fact: 'FIGHTERS', params: { side: 'self', group: 'ash', min: 2, max: 2 } }],
        then: [
          {
            action: 'SET_MOVEMENT',
            op: 'open',
            fighters: ['ifrit'],
            budget: 3,
            throughEnemies: true,
            damageOnPass: 1,
            healOnPass: 1,
            optional: true,
          },
        ],
      },
      {
        // духов пока не терял: «мёртвых 0 + 2» = две клетки — карта слабее всего именно целой
        moment: 'effect',
        text: 'Мёртвых духов 0: Ифрит проходит до 2 клеток сквозь бойцов противника; за каждый проход через бойца тот получает 1 урон, а Ифрит восстанавливает 1 здоровье.',
        when: [{ fact: 'FIGHTERS', params: { side: 'self', group: 'ash', min: 3, max: 3 } }],
        then: [
          {
            action: 'SET_MOVEMENT',
            op: 'open',
            fighters: ['ifrit'],
            budget: 2,
            throughEnemies: true,
            damageOnPass: 1,
            healOnPass: 1,
            optional: true,
          },
        ],
      },
    ],
  },
  {
    // развилка вместо линейного эффекта: залечиться, добрать карты или выйти из упора.
    // «Три желания» — название из референса (карта Джинна), поэтому карта называется иначе
    id: 'ifrit_11',
    title: 'Три обещания',
    type: 'effect',
    value: null,
    bonus: 1,
    quantity: 3,
    fighter: 'ifrit',
    terrains: ['lava'],
    text: 'Выберите одно свойство:',
    options: [
      { id: 'heal', text: 'Восстановите Ифриту 2 здоровья.' },
      { id: 'draw', text: 'Возьмите 2 карты.' },
      {
        id: 'step',
        text: 'Сдвиньте Ифрита на расстояние до 2 клеток. Каждая клетка, по которой он прошёл, до конца вашего хода получает дополнительную землю лавы, если на ней меньше 3 земель.',
      },
    ],
    rules: [
      {
        moment: 'effect',
        text: 'Выберите одно свойство:',
        when: [{ fact: 'FIGHTERS', params: { fighterIds: ['ifrit'] }, min: 1 }],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'options',
            candidates: ['heal', 'draw', 'step'],
            count: 1,
            required: true,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Восстановите Ифриту 2 здоровья.',
        when: [
          { fact: 'PICKED', params: { is: 'heal' } },
          { fact: 'FIGHTERS', params: { fighterIds: ['ifrit'] }, min: 1, var: 'hero' },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$hero', delta: 2 }],
      },
      {
        moment: 'picked',
        text: 'Возьмите 2 карты.',
        when: [{ fact: 'PICKED', params: { is: 'draw' } }],
        then: [{ action: 'SET_CARDS', op: 'draw', count: 2 }],
      },
      {
        moment: 'picked',
        text: 'Сдвиньте Ифрита на расстояние до 2 клеток. Каждая клетка, по которой он прошёл, до конца вашего хода получает дополнительную землю лавы, если на ней меньше 3 земель.',
        when: [
          { fact: 'PICKED', params: { is: 'step' } },
          { fact: 'FIGHTERS', params: { fighterIds: ['ifrit'] }, min: 1, var: 'hero' },
        ],
        then: [
          {
            action: 'SET_MOVEMENT',
            op: 'open',
            fighters: '$hero',
            budget: 2,
            optional: true,
            terrainOnStep: 'lava',
          },
        ],
      },
    ],
  },
  {
    // четыре режима: в защиту срезаем чужое число, в атаку свойство зависит от номера действия в ходу.
    // Третий удар возможен только с сожжённым духом (умение даёт лишнее действие) — карта его окупает
    id: 'ifrit_12',
    title: 'Счёт ударов',
    type: 'hybrid',
    value: 5,
    bonus: 1,
    quantity: 2,
    fighter: 'ifrit',
    text: 'ВО ВРЕМЯ БИТВЫ: В защиту значение карты противника снижается на 1. В атаку свойство зависит от номера действия хода: первым — после битвы 1 урон выбранному бойцу противника; вторым — свойства карты оппонента не действуют; третьим — +2, если ваш боец начал ход на другой клетке.',
    rules: [
      {
        // исходы по роли и номеру действия: у каждого своя строка в окне боя, видно, какой сошёлся
        moment: 'duringCombat',
        text: 'В защиту значение карты противника снижается на 1.',
        when: [{ fact: 'COMBAT', params: { role: 'defender' } }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'opponent', delta: -1 }],
      },
      {
        // первое действие хода — номер действия (`AP { action }`), а не счётчик «потрачено»:
        // добить выбранного бойца противника — выбор настоящий, поэтому окно обязательное
        moment: 'afterCombat',
        text: 'Первым действием: нанесите 1 урон выбранному бойцу противника.',
        when: [
          { fact: 'AP', params: { action: 1 } },
          { fact: 'COMBAT', params: { role: 'attacker' } },
          { fact: 'FIGHTERS', params: { side: 'opponent', min: 1 }, var: 'foes' },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            candidates: '$foes',
            count: 1,
            required: true,
            // единственный враг на столе — движок отмечает его сам, окна игрок не видит
            auto: true,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Первым действием: нанесите 1 урон выбранному бойцу противника.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [{ action: 'SET_HEALTH', fighterIds: '$picked', delta: -1 }],
      },
      {
        moment: 'immediately',
        text: 'Вторым действием: свойства карты оппонента не действуют.',
        when: [
          { fact: 'AP', params: { action: 2 } },
          { fact: 'COMBAT', params: { role: 'attacker' } },
          { fact: 'COMBAT', params: { effects: 'opponent' }, min: 1 },
        ],
        then: [{ action: 'SET_COMBAT', op: 'cancelEffects', side: 'opponent' }],
      },
      {
        moment: 'duringCombat',
        text: 'Третьим действием: значение карты +2, если ваш боец начал ход на другой клетке.',
        when: [
          { fact: 'AP', params: { action: 3 } },
          { fact: 'COMBAT', params: { role: 'attacker' } },
          { fact: 'FIGHTERS', params: { fighterIds: ['ifrit'], movedThisTurn: true }, min: 1 },
        ],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', delta: 2 }],
      },
    ],
  },
  {
    // по площади и без выбора: достаётся и своим — Ифрит бьёт по клеткам, а не по названной цели.
    // Ифриту урон не достаётся: его собственная клетка в радиус не входит.
    // Две копии (было одна): это его единственный ответ на рой, а Медуза выигрывала у него 80% (замер §77)
    id: 'ifrit_13',
    title: 'Сжечь всех дотла',
    type: 'effect',
    value: null,
    bonus: 2,
    quantity: 2,
    fighter: 'ifrit',
    text: 'Нанесите 2 урона всем бойцам всех игроков в радиусе 2 клеток от Ифрита. Своим бойцам (кроме Ифрита) также наносится урон.',
    rules: [
      {
        moment: 'effect',
        text: 'Нанесите 2 урона всем бойцам всех игроков в радиусе 2 клеток от Ифрита. Своим бойцам (кроме Ифрита) также наносится урон.',
        when: [
          { fact: 'FIGHTERS', params: { fighterIds: ['ifrit'] }, min: 1 },
          {
            fact: 'FIGHTERS',
            params: { withinOf: 'ifrit', within: 2 },
            min: 1,
            var: 'victims',
          },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$victims', delta: -2 }],
      },
    ],
  },
  {
    // ответная искра: на лаве горит сильнее, а после битвы жалит того, кто напал
    id: 'ifrit_14',
    title: 'Мстительный джинн',
    type: 'hybrid',
    value: 2,
    bonus: 2,
    quantity: 2,
    fighter: 'ifrit',
    terrains: ['lava'],
    text: 'ВО ВРЕМЯ БИТВЫ: Если Ифрит стоит на клетке лавы, значение этой карты становится 4. ПОСЛЕ БИТВЫ: Нанесите 1 урон бойцу из этой битвы.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если Ифрит стоит на клетке лавы, значение этой карты становится 4.',
        when: [{ fact: 'FIGHTERS', params: { fighterIds: ['ifrit'], terrain: 'lava' }, min: 1 }],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'self', to: 4 }],
      },
      {
        moment: 'afterCombat',
        text: 'Нанесите 1 урон бойцу из этой битвы.',
        when: [
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          { fact: 'FIGHTERS', params: { fighterIds: '$foe' }, min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foe', delta: -1 }],
      },
    ],
  },
];
