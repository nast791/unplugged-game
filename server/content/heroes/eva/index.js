/**
 * Ева (Евлентий) — кошка, занесённая в Межу из московской квартиры. Разбор героя — `passport.md`.
 * Арт лежит рядом с паком (`images/`), а наружу отдаётся маршрутом
 * `/api/content/heroes/eva/images/{файл}` — путь собирает `server/utils.js: heroImageUrl`.
 */
export default {
  id: 'eva',
  name: 'Ева (Евлентий)',
  color: '#D8A44B',
  heroes: [
    {
      id: 'eva',
      name: 'Ева (Евлентий)',
      type: 'hero',
      hp: 9,
      move: 3,
      attackRange: 1,
      size: 1,
      // фишка и аватарка — один арт: золотая шиншилла с зелёными глазами (§8 паспорта)
      image: 'avatar-eva.webp',
    },
  ],
  // одиночка: помощников нет вовсе (`passport.md` §1.6)
  assistants: [],
  // две кучки жетонов, обе — счётчики: активные (их у Евы видно сколько осталось) и потраченные.
  // Копий в каждой по девять: потратить жетон — это перевести одну копию из `life` в `inactive`
  // (она прячется) и одну копию из `life_spent` в `active` (она появляется). Так панель показывает
  // две строки — «Жизни ×8» и «Потрачено ×1», — а не одну, где непонятно, сколько ушло.
  items: [
    {
      id: 'life',
      name: 'Жизни',
      type: 'item',
      count: 9,
      color: '#E3B04B',
      state: 'active',
      hiddenStates: ['inactive'],
      display: 'counter',
      states: { active: 'активные', inactive: 'неактивные' },
      icon: 'lucide:heart',
    },
    {
      id: 'life_spent',
      name: 'Потрачено',
      type: 'item',
      count: 9,
      color: '#8A6A2F',
      state: 'inactive',
      hiddenStates: ['inactive'],
      display: 'counter',
      states: { active: 'потраченные', inactive: 'неактивные' },
      icon: 'lucide:heart-off',
    },
  ],
  // большой арт для карточки героя в лобби и на экране партии; рубашки колоды у Евы пока нет
  // (`images.back` не объявлен — клиент рисует общую рубашку, как у Анубиса, Ифрита и Снежной королевы)
  images: {
    hero: 'hero.webp',
  },
  skill: {
    id: 'eva_skill',
    type: 'skill',
    fighter: 'eva',
    title: 'Девять жизней',
    text: 'НАЧАЛО ИГРЫ: потратьте 1 жетон жизни. Когда Ева погибает, если у неё остался хотя бы 1 жетон жизни, потратьте его: ПОСЛЕ БИТВЫ (а если битвы не было — в конце действия, своего или чужого) Ева выбирает любую свободную клетку той же области, где погибла, и встаёт туда с 1 здоровьем.',
    rules: [
      {
        // «девять жизней — и одна уже позади»: в начале партии один жетон потрачен,
        // поэтому первый порог карт (2 потраченных) ждёт всего один жетон
        moment: 'gameStart',
        text: 'В начале партии один жетон жизни уже потрачен.',
        then: [
          { action: 'SET_ITEM', group: 'life', from: 'active', to: 'inactive', count: 1 },
          { action: 'SET_ITEM', group: 'life_spent', from: 'inactive', to: 'active', count: 1 },
        ],
      },
      {
        moment: 'lost',
        text: 'Потратьте жетон жизни и выберите свободную клетку той же области, где Ева погибла.',
        when: [
          { fact: 'DEATH', params: { group: 'eva' }, var: 'death' },
          { fact: 'ITEMS', params: { group: 'life', state: 'active', min: 1 } },
          // `$death` — объект факта с `cellId`: возврат ограничен областью клетки гибели
          { fact: 'CELLS', params: { areaOfCell: '$death' }, var: 'cells', min: 1 },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            kind: 'cells',
            candidates: '$cells',
            count: 1,
            required: true,
            // выбор клетки ждёт конца битвы (или действия): смерть не превращается в телепорт
            // посреди чужого удара, а свойства «после битвы» ещё видят её область
            defer: 'actionEnd',
            // к концу действия стол уже другой: убийца мог встать на клетку гибели, поэтому
            // свободные клетки области пересчитываются в момент открытия окна
            candidatesFrom: { fact: 'CELLS', params: { areaOfCell: '$death' } },
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Потратьте жетон жизни: Ева возвращается на выбранную клетку с 1 здоровьем.',
        when: [
          { fact: 'PICKED', var: 'picked' },
          // жетон мог уйти, пока окно ждало конца действия (карта заплатила им в той же битве):
          // тогда возвращаться нечем, и Ева умирает окончательно — платить не за что
          { fact: 'ITEMS', params: { group: 'life', state: 'active', min: 1 } },
        ],
        // жетон уходит **вместе с возвратом**, а не при гибели: если возвращаться некуда, платить не за что
        then: [
          { action: 'SET_ITEM', group: 'life', from: 'active', to: 'inactive', count: 1 },
          { action: 'SET_ITEM', group: 'life_spent', from: 'inactive', to: 'active', count: 1 },
          { action: 'REVIVE_FIGHTER', group: 'eva', cellId: '$picked', hp: 1 },
        ],
      },
    ],
  },
};
