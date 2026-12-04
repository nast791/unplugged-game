export default {
  id: 'dorothy',
  name: 'Дороти',
  lore: 'Дороти выросла на ферме в канзасской прерии, где ветер приносит запах пыли, а горизонт кажется бесконечным. В тот день небо позеленело, дом поднялся вместе с ней и Тото и улетел в страну, которой нет на картах. На чужой земле она сделала первый шаг в белых кроссовках — и рядом с телом старушки, которую накрыло рухнувшим домом, нашла тонкий серебряный браслет с парой башмачков-подвесок. Дороти застегнула его на своём запястье, и с этого началась её дорога домой.',
  color: '#9AA1AB',
  limitHand: 7,
  num: 1,
  heroes: [
    {
      id: 'dorothy',
      name: 'Дороти',
      type: 'hero',
      hp: 13,
      move: 2,
      attackRange: 1,
      size: 1,
      image: 'avatar-dorothy.webp',
    },
  ],
  assistants: [
    {
      id: 'toto',
      name: 'Тото',
      type: 'assistant',
      count: 1,
      hp: 6,
      move: 3,
      attackRange: 1,
      size: 1,
      image: 'avatar-toto.webp',
    },
  ],
  items: [],
  // Арты лежат рядом с паком (`images/`), а наружу отдаются маршрутом
  // `/api/content/heroes/dorothy/images/{файл}` — когда бэкенд начнёт отдавать картинки сам, поменяется
  // только сборка пути в `server/utils.js: heroImageUrl`.
  images: {
    hero: 'hero.webp',
    back: 'card-back.webp',
    // отдельный кадр для гекса (страница героев и ряд мест в партии): голова с плечами,
    // на доске остаётся avatar-dorothy.webp
    hex: 'avatar-dorothy-hex.webp',
  },
  skill: {
    id: 'dorothy_skill',
    type: 'skill',
    fighter: 'dorothy',
    title: 'Серебряные башмачки',
    text: 'КОНЕЦ ХОДА: Можете кликнуть по Дороти или Тото — они меняются местами. На это умение не действуют никакие запреты на телепортацию.',
    rules: [
      {
        moment: 'turnEnd',
        text: 'Можете кликнуть по Дороти или Тото — они меняются местами.',
        when: [
          {
            // обмен без ограничения областью: Дороти и Тото меняются местами через всю карту.
            // Статус здесь не проверяется намеренно: умение обходит любой запрет на телепортацию
            // (`SWAP_FIGHTERS { ignoreForbids: true }`), поэтому окно открывается и под заморозкой
            fact: 'FIGHTERS',
            params: { fighterIds: ['dorothy', 'toto'] },
            min: 2,
            var: 'pair',
          },
        ],
        then: [
          {
            action: 'SET_TARGETING',
            op: 'open',
            candidates: '$pair',
            count: 1,
            required: false,
          },
        ],
      },
      {
        moment: 'picked',
        text: 'Поменяйте местами Дороти и Тото.',
        when: [{ fact: 'PICKED', var: 'picked' }],
        then: [{ action: 'SWAP_FIGHTERS', a: 'dorothy', b: 'toto', ignoreForbids: true }],
      },
    ],
  },
};
