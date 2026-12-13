export default {
  id: 'snow-queen',
  name: 'Снежная королева',
  lore: 'Снежная королева была зимой раньше, чем у зимы появилось лицо. Она пришла из края, где лёд лежит толще земли, а вьюга поёт вместо колыбельных, и её сердце никогда не знало тепла. Когда она впервые остановила переход, Межа стала её зеркалом — и зима перестала кончаться.',
  color: '#7DD3FC',
  limitHand: 7,
  limitActions: 2,
  difficulty: 4,
  num: 5,
  heroes: [
    {
      id: 'snow-queen',
      name: 'Снежная королева',
      type: 'hero',
      hp: 15,
      move: 2,
      attackRange: 3,
      size: 1,
      image: 'avatar-snow-queen.webp',
    },
  ],
  assistants: [
    {
      id: 'crow',
      name: 'Кристальная ворона',
      type: 'assistant',
      count: 2,
      hp: 2,
      move: 3,
      attackRange: 1,
      size: 1,
      image: 'avatar-crow.webp',
    },
  ],
  items: [
    {
      id: 'shard',
      name: 'Осколки',
      count: 12,
      state: 'ice',
      display: 'counter',
      // на карточке героя осколок показывается собранным: это его рабочий вид и льдисто-голубой цвет.
      // «Отсутствуют» — стартовое состояние партии, а не витрина карточки
      summaryState: 'collected',
      states: [
        {
          id: 'ice',
          label: 'отсутствуют',
          kind: 'icon',
          src: 'lucide:snowflake',
          visibility: 'hidden',
        },
        {
          id: 'collected',
          label: 'собраны',
          kind: 'icon',
          src: 'lucide:snowflake',
          color: '#BAE6FD',
        },
      ],
      description: 'Осколки собираются с карт, на которых есть такая метка, в сбросе героя.',
    },
  ],
  tags: [{ id: 'shard', name: 'Осколки' }],
  terrainAffinity: ['ice'],
  statuses: ['frozen'],
  tactics: {
    role: 'Медленный контролер-накопитель: Снежная королева выигрывает не напором, а чужими ошибками — пусть враг подойдёт и ударит первым, её защиты сильнее атак. В сбросе она копит карты с осколками, и каждая ступень делает её опаснее: на трёх отменяет свойства чужой карты, на четырёх морозит напавшего, на пяти режет врагу лимит руки до пяти карт. Кристальные вороны держат проходы и пополняют сброс. Но пока осколков меньше трёх, королева уязвима.',
    strategies: [
      {
        id: 'shards',
        title: 'Копить осколки в сбросе',
        text: 'Разыгрывайте и скидывайте карты с меткой: на 5+ осколков «Вечная мерзлота» режет чужой лимит руки до 5.',
      },
      {
        id: 'range',
        title: 'Держать дистанцию и лёд',
        text: 'Кайтите на трёх клетках: «Ледяное копьё» на льду даёт 5, а «Оцепенение» морозит подошедшего ближника.',
      },
      {
        id: 'crows',
        title: 'Вороны — ресурс и блок',
        text: 'Гибнув, ворона сбрасывает верх колоды: если на нём осколок, он засчитывается. Возвращайте ворон «Вечностью».',
      },
    ],
  },
  skill: {
    id: 'snow-queen_skill',
    type: 'skill',
    fighter: 'snow-queen',
    title: 'Вечная мерзлота',
    text: 'Пока в вашем сбросе 5 и более карт с осколком, лимит руки каждого противника — 5 вместо 7. Когда Кристальная ворона погибает, игрок мгновенно сбрасывает верхнюю карту колоды Снежной королевы; если на ней есть осколок, он засчитывается.',
    rules: [
      {
        moment: 'turnEnd',
        text: 'Пока в вашем сбросе 5 и более карт с осколком, лимит руки каждого противника — 5 вместо 7.',
        when: [{ fact: 'CARDS', params: { zone: 'discard', tag: 'shard', min: 5 } }],
        then: [
          { action: 'SET_HAND_LIMIT', of: 'enemies', value: 5 },
          { action: 'SET_SKILL', active: true },
        ],
      },
      {
        moment: 'turnEnd',
        text: 'Пока в вашем сбросе меньше 5 карт с осколком, лимит руки каждого противника — 7.',
        when: [{ fact: 'CARDS', params: { zone: 'discard', tag: 'shard' }, max: 4 }],
        then: [
          { action: 'SET_HAND_LIMIT', of: 'enemies', value: null },
          { action: 'SET_SKILL', active: false },
        ],
      },
      {
        moment: 'lost',
        text: 'Когда Кристальная ворона погибает, игрок мгновенно сбрасывает верхнюю карту колоды Снежной королевы; если на ней есть осколок, он засчитывается.',
        when: [
          { fact: 'DEATH', params: { group: 'crow' } },
          { fact: 'DECK', params: { min: 1 } },
        ],
        then: [{ action: 'SET_CARDS', op: 'discard', from: 'deck', count: 1 }],
      },
    ],
  },
  // Арты лежат рядом с паком (`images/`), а наружу отдаются маршрутом
  // `/api/content/heroes/snow-queen/images/{файл}` — путь собирает `server/utils.js: heroImageUrl`.
  images: {
    hero: 'hero.webp',
    // отдельный кадр для гекса (страница героев и ряд мест в партии): корона и воротник,
    // на доске остаётся avatar-snow-queen.webp
    hex: 'avatar-snow-queen-hex.webp',
  },
};
