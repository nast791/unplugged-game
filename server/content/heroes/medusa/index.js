export default {
  id: 'medusa',
  name: 'Медуза',
  lore: 'Медуза была жрицей, которую боги покарали за чужую вину: её волосы обратились в змей, а взгляд стал приговором. В Меже она оказалась не гостьей и не героиней — эталоном, по которому сверяют чужие судьбы; в сезон она не входит, но её тень лежит на каждом замере.',
  color: '#059669',
  limitHand: 7,
  limitActions: 2,
  difficulty: 1,
  heroes: [
    {
      id: 'medusa',
      name: 'Медуза',
      type: 'hero',
      hp: 16,
      move: 3,
      attackRange: 3,
      size: 1,
    },
  ],
  assistants: [
    {
      id: 'harpies',
      name: 'Гарпии',
      type: 'assistant',
      count: 3,
      hp: 1,
      move: 3,
      attackRange: 1,
      size: 1,
    },
  ],
  items: [],
  skill: {
    id: 'medusa_skill',
    type: 'skill',
    fighter: 'medusa',
    title: 'Взгляд Медузы',
    text: 'НАЧАЛО ХОДА: Выберите вражеского бойца в области Медузы — он получает 1 урон.',
    rules: [
      {
        moment: 'turnStart',
        text: 'Выберите вражеского бойца в области Медузы — он получает 1 урон.',
        when: [
          {
            fact: 'FIGHTERS',
            params: { side: 'opponent', areaOf: 'medusa' },
            min: 1,
            var: 'targets',
          },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            candidates: '$targets',
            count: 1,
            // один кандидат — движок отмечает и бьёт сам, несколько — окно-переключатель
            auto: true,
            toggle: true,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Нанесите 1 урон выбранному бойцу.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [{ action: 'SET_HEALTH', fighterIds: '$picked', delta: -1 }],
      },
    ],
  },
};
