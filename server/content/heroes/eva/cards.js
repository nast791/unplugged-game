/**
 * Колода Евы: 14 карт / 30 копий. Разбор — `passport.md` §7.
 *
 * Две вещи, на которых держится колода:
 * 1. **Один жетон жизни** (`ITEMS { group: 'life', state: 'active' | 'inactive' }`): пока он активен, Ева
 *    возвращается после гибели; «Мастер акупунктуры» бьёт по 2, когда жетон уже потрачен. Порогов по
 *    числу потраченных жизней в этой редакции нет — состояние жетона двоичное.
 * 2. **Ослепление** (`status: 'blinded'`, дальность атаки 1) — ставится тремя картами и читается
 *    двумя: `FIGHTERS { status: 'blinded' }` спрашивает, под статусом ли цель боя. Срок у всех источников
 *    один — `sourceTurnEnd`: до конца **следующего** хода Евы, то есть целый раунд.
 */

/** Ослепление на целый раунд: `sourceTurnEnd` отпускает статус в конце следующего хода наложившего. */
const blind = (fighterIds, text) => ({
  action: 'SET_STATUS',
  fighterIds,
  status: 'blinded',
  value: true,
  until: 'sourceTurnEnd',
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
    text: 'ВО ВРЕМЯ БИТВЫ: Если у Евы 6 или меньше здоровья, значение карты становится 7.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если у Евы 6 или меньше здоровья, значение карты становится 7.',
        when: [{ fact: 'FIGHTERS', params: { fighterIds: ['eva'], hpMax: 6 }, min: 1 }],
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
    statuses: ['blinded'],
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
    title: 'Шерсть в твоём стакане',
    type: 'attack',
    value: 4,
    bonus: 1,
    quantity: 3,
    fighter: 'eva',
    statuses: ['blinded'],
    text: 'ПОСЛЕ БИТВЫ: Наложите Ослепление на бойца противника из этой битвы до конца следующего хода Евы. Если это было первое действие Евы в этом ходу, ваша следующая атака в этом ходу получает +2 к значению.',
    rules: [
      {
        moment: 'afterCombat',
        text: 'Наложите Ослепление на бойца противника из этой битвы до конца следующего хода Евы.',
        when: [
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          // боец мог погибнуть в битве: слепить некого
          { fact: 'FIGHTERS', params: { fighterIds: '$foe' }, min: 1 },
        ],
        then: [blind('$foe', 'Ослепление до конца следующего хода Евы.')],
      },
      {
        // «первое действие» — номер действия хода: `action: 1` (номер живёт в маркере действия, списывать
        // или сдвигать его в правиле нельзя); бонус ждёт другую атаку этого же хода и не зависит от того,
        // выжил ли боец противника
        moment: 'afterCombat',
        text: 'Если это было первое действие Евы в этом ходу, ваша следующая атака в этом ходу получает +2 к значению.',
        when: [{ fact: 'AP', params: { action: 1 } }],
        then: [{ action: 'SET_TURN_BONUS', key: 'attack', delta: 2 }],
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
    text: 'ПОСЛЕ БИТВЫ: Нанесите 1 урон каждому бойцу противника в области Евы или 2 урона, если жетон жизни уже потрачен.',
    rules: [
      {
        // жетон потрачен — вторая, сильная ступень: одна жизнь = одно усиление, и оно читается по предмету
        moment: 'afterCombat',
        text: 'Если жетон жизни уже потрачен, нанесите 2 урона вместо 1.',
        when: [
          { fact: 'ITEMS', params: { group: 'life', state: 'inactive', min: 1 } },
          { fact: 'FIGHTERS', params: { side: 'opponent', areaOf: 'eva' }, var: 'foes', min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foes', damage: 2 }],
      },
      {
        moment: 'afterCombat',
        text: 'Нанесите 1 урон каждому бойцу противника в области Евы.',
        when: [
          // ступени разделены состоянием жетона: иначе на потраченном жетоне сложились бы 3 урона
          { fact: 'ITEMS', params: { group: 'life', state: 'active', min: 1 } },
          { fact: 'FIGHTERS', params: { side: 'opponent', areaOf: 'eva' }, var: 'foes', min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foes', damage: 1 }],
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
    text: 'МГНОВЕННО: Если Еву атакует боец с дальней дистанции, значение карты оппонента становится 0.',
    rules: [
      {
        moment: 'immediately',
        text: 'Если Еву атакует боец с дальней дистанции, значение карты оппонента становится 0.',
        when: [
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          // «дальняя дистанция» — это клетка, а не дальность бойца (правило владельца, m01966): дальник,
          // подошедший вплотную, свойство не пробивает, поэтому список бойцов в шаге должен быть пустым
          { fact: 'FIGHTERS', params: { fighterIds: '$foe', withinOf: 'eva', within: 1 }, max: 0 },
        ],
        then: [{ action: 'SET_COMBAT', op: 'value', side: 'opponent', to: 0 }],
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
    text: 'ВО ВРЕМЯ БИТВЫ: Если Ева не перемещалась в этот ход, значение карты +2.',
    rules: [
      {
        moment: 'duringCombat',
        text: 'Если Ева не перемещалась в этот ход, значение карты +2.',
        // «перемещалась» — именно шаг (`movedThisTurn`): телепорт флаг не ставит (так и задумано)
        when: [{ fact: 'FIGHTERS', params: { fighterIds: ['eva'], movedThisTurn: false }, min: 1 }],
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
    text: 'МГНОВЕННО: Отмените все свойства карты оппонента.',
    rules: [
      {
        // мгновенно, а не «во время битвы»: при атаке иначе отменяются уже сработавшие свойства защитника.
        // Условия нет (правило владельца, m01966): отмена безусловная
        moment: 'immediately',
        text: 'Отмените все свойства карты оппонента.',
        then: [{ action: 'SET_COMBAT', op: 'cancelEffects', side: 'opponent' }],
      },
    ],
  },
  {
    id: 'eva_09',
    title: 'Пирожочек с начинкой',
    type: 'hybrid',
    value: 4,
    bonus: 2,
    quantity: 2,
    fighter: 'eva',
    statuses: ['blinded'],
    text: 'ПОСЛЕ БИТВЫ: Если вы победили или цель под Ослеплением, посмотрите 3 верхние карты своей колоды — две возьмите в руку, одну положите под низ колоды.',
    rules: [
      {
        // Если в колоде осталась одна карта, «двух из трёх» не набрать — берём её. Правило стоит до
        // окна: иначе после выбора двух из трёх оно увидело бы одну оставшуюся и добрало её в руку.
        moment: 'afterCombat',
        text: 'Если в колоде осталась одна карта, возьмите её.',
        when: [
          { fact: 'CARDS', params: { zone: 'deck', limit: 3, min: 1, max: 1 }, var: 'top' },
        ],
        any: [
          [{ fact: 'COMBAT', params: { winner: 'self' } }],
          [
            { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
            { fact: 'FIGHTERS', params: { fighterIds: '$foe', status: 'blinded' }, min: 1 },
          ],
        ],
        then: [{ action: 'SET_CARDS', op: 'draw', count: 1 }],
      },
      {
        // Окно открывается на выбор двух из трёх: кандидаты — верх колоды, как у «Суда молчит» Анубиса.
        // Ветки `picked` идут сразу за ним — этого требует движок.
        moment: 'afterCombat',
        text: 'Посмотрите 3 верхние карты своей колоды и возьмите две из них.',
        when: [
          { fact: 'CARDS', params: { zone: 'deck', limit: 3, min: 2 }, var: 'top' },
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
            candidates: '$top',
            count: 2,
            required: true,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Возьмите выбранные карты в руку.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [
          {
            action: 'SET_CARDS',
            op: 'move',
            from: 'deck',
            to: 'hand',
            cardIds: '$picked',
            count: 2,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Оставшуюся карту положите под низ колоды.',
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
    id: 'eva_10',
    title: 'Внезапный огурец',
    type: 'hybrid',
    value: 3,
    bonus: 3,
    quantity: 2,
    fighter: 'eva',
    statuses: ['blinded'],
    text: 'ПОСЛЕ БИТВЫ: Можете поместить Еву на любую свободную клетку её текущей области. Если вражеский боец из этой битвы ослеплен, нанесите ему дополнительно 2 урона.',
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
            moverFighterId: 'eva',
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Ева встаёт на выбранную клетку.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [{ action: 'SET_FIGHTER_CELL', fighterId: 'eva', cellId: '$picked', teleport: true }],
      },
      {
        // доплата за Ослепление: бьёт того же бойца противника из этой битвы, что и остальные карты Евы
        moment: 'afterCombat',
        text: 'Если вражеский боец из этой битвы ослеплен, нанесите ему дополнительно 2 урона.',
        when: [
          { fact: 'COMBAT', params: { select: 'opponent' }, var: 'foe' },
          { fact: 'FIGHTERS', params: { fighterIds: '$foe', status: 'blinded' }, min: 1 },
        ],
        then: [{ action: 'SET_HEALTH', fighterIds: '$foe', damage: 2 }],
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
    statuses: ['blinded'],
    text: 'Переместите Еву на расстояние до 4 клеток сквозь бойцов противника. Наложите Ослепление на всех бойцов противника, через которых прошла Ева, до конца следующего хода Евы.',
    rules: [
      {
        moment: 'effect',
        text: 'Переместите Еву на расстояние до 4 клеток сквозь бойцов противника. Наложите Ослепление на всех бойцов противника, через которых прошла Ева, до конца следующего хода Евы.',
        when: [{ fact: 'FIGHTERS', params: { fighterIds: ['eva'] }, min: 1 }],
        then: [
          {
            action: 'SET_MOVEMENT',
            op: 'open',
            fighters: ['eva'],
            budget: 4,
            throughEnemies: true,
            statusOnPass: { status: 'blinded', until: 'sourceTurnEnd' },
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
    text: 'Возьмите 2 карты. Выберите одного бойца противника на расстоянии до 3 клеток от Евы — поместите его на любую свободную клетку, смежную с Евой.',
    rules: [
      {
        moment: 'effect',
        text: 'Возьмите 2 карты.',
        then: [{ action: 'SET_CARDS', op: 'draw', count: 2 }],
      },
      {
        // перенос — это телепорт: замороженного не тянем (`canTeleport`), иначе статус «только не
        // двигаться» такого бойца бы не остановил. Нет целей или нет свободной клетки рядом — свойство
        // не срабатывает вовсе (карта остаётся топливом)
        moment: 'effect',
        text: 'Выберите бойца противника до 3 клеток от Евы.',
        when: [
          {
            fact: 'FIGHTERS',
            params: { side: 'opponent', withinOf: 'eva', within: 3, canTeleport: true },
            var: 'foes',
            min: 1,
          },
          { fact: 'CELLS', params: { adjacentTo: 'eva' }, min: 1 },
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
        // второй шаг того же свойства: запоминаем бойца и открываем окно клеток. Окно заменяет уже
        // отвеченное (`opening` поверх `picked` допустимо), поэтому игрок сразу видит подсветку клеток
        moment: 'picked',
        text: 'Выберите свободную клетку рядом с Евой.',
        when: [
          { fact: 'PICKED', params: { kind: 'fighters' }, var: 'foe' },
          { fact: 'CELLS', params: { adjacentTo: 'eva' }, var: 'cells', min: 1 },
        ],
        then: [
          { action: 'SET_REMEMBER', key: 'foe', value: '$foe' },
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'cells',
            candidates: '$cells',
            count: 1,
            required: true,
            moverFighterId: '$remembered.foe.0',
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Боец противника встаёт на выбранную клетку.',
        when: [{ fact: 'PICKED', params: { kind: 'cells' }, var: 'cell' }],
        then: [
          {
            action: 'SET_FIGHTER_CELL',
            fighterId: '$remembered.foe.0',
            cellId: '$cell',
            teleport: true,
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
    statuses: ['blinded'],
    text: 'Наложите Ослепление на всех бойцов в области Евы, кроме самой Евы, до конца её следующего хода.',
    rules: [
      {
        moment: 'effect',
        text: 'Наложите Ослепление на всех бойцов в области Евы, кроме самой Евы, до конца её следующего хода.',
        when: [
          {
            fact: 'FIGHTERS',
            params: { side: 'any', areaOf: 'eva', excludeFighterIds: ['eva'] },
            var: 'foes',
            min: 1,
          },
        ],
        then: [blind('$foes', 'Ослепление до конца следующего хода Евы.')],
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
    text: 'МГНОВЕННО: Удалите все отрицательные статусы со своего бойца. ПОСЛЕ БИТВЫ: Можете поменяться местами с бойцом противника из этой битвы.',
    rules: [
      {
        // снимает только отрицательные статусы бойца (реестр `tone`, `CLEAR_STATUSES`); эффекты на
        // героя — не статусы, их карта не трогает
        moment: 'immediately',
        text: 'Удалите все отрицательные статусы со своего бойца.',
        then: [{ action: 'CLEAR_STATUSES', fighterIds: ['eva'] }],
      },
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
