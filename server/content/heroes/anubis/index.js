export default {
  id: 'anubis',
  name: 'Анубис',
  lore: 'Анубис был стражем последнего порога задолго до того, как в Меже появились первые живые. Сын пустыни и тишины, он собирал имена умерших, держал весы и знал, что у каждого долга есть срок. Когда зима впервые легла на его земли, порог замолчал — и бог, привыкший провожать, остался ждать.',
  color: '#EDC9AF',
  num: 4,
  limitHand: 7,
  heroes: [
    {
      id: 'anubis',
      name: 'Анубис',
      type: 'hero',
      hp: 15,
      move: 2,
      attackRange: 2,
      size: 1,
      image: 'avatar-anubis.webp',
    },
  ],
  assistants: [
    {
      id: 'amat',
      name: 'Амат',
      type: 'assistant',
      count: 1,
      hp: 8,
      move: 2,
      attackRange: 1,
      size: 1,
      image: 'avatar-amat.webp',
    },
  ],
  items: [
    {
      id: 'shroud',
      name: 'Пелена',
      count: 1,
      state: 'active',
      states: [
        { id: 'active', label: 'активна', kind: 'icon', src: 'lucide:wind', color: '#D4B97A' },
        {
          id: 'inactive',
          label: 'не активна',
          kind: 'icon',
          src: 'lucide:wind',
          visibility: 'muted',
        },
      ],
      description:
        'Активна с начала партии, пока Амат жива. В начале вашего хода становится не активной навсегда, если Амат мертва.',
    },
  ],
  // Арты лежат рядом с паком (`images/`), а наружу отдаются маршрутом
  // `/api/content/heroes/anubis/images/{файл}` — путь собирает `server/utils.js: heroImageUrl`.
  images: {
    hero: 'hero.webp',
    // отдельный кадр для гекса (страница героев и ряд мест в партии): крупная голова, а на доске
    // остаётся avatar-anubis.webp
    hex: 'avatar-anubis-hex.webp',
  },
  tags: ['scales'],
  terrainAffinity: ['desert'],
  skill: {
    id: 'anubis_skill',
    type: 'skill',
    fighter: 'anubis',
    title: 'Суд Осириса',
    text: 'Пока пелена активна, на картах с пометкой весов работают Помилование (бонус карты противника не больше вашего) и Наказание (строго больше). НАЧАЛО ХОДА: Если Амат мертва, пелена рвётся навсегда.',
    rules: [
      {
        // пелена держится, пока жив зверь: потеря Амат рвёт её навсегда, и весы замолкают
        moment: 'turnStart',
        text: 'Если Амат мертва, пелена рвётся навсегда.',
        when: [
          { fact: 'ITEMS', params: { group: 'shroud', state: 'active' }, min: 1 },
          { fact: 'LOST', params: { group: 'amat', min: 1 } },
        ],
        then: [{ action: 'SET_ITEM', group: 'shroud', to: 'inactive' }],
      },
    ],
  },
};
