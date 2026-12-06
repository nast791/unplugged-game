/**
 * Тона рамок карты и гекса бойца в окне битвы. Одна таблица на оба места: золото — активная карта
 * (те же тона, что у гекса героя, чей ход), `defense` — карта и гекс на позиции защиты (цвет роли,
 * как обводка аватара защитника), сталь — задизейбленная карта.
 *
 * `line` — тон второй тонкой рамки; его же берут разделитель под заголовком карты и бегунок скролла
 * (`--card-line` в `Card.vue`). `glow` — цвет и альфы трёх слоёв ореола (ближний, средний, дальний).
 */
export const FRAME_TONES = {
  active: {
    line: 'rgba(242, 210, 154, 0.2)',
    gradient: 'linear-gradient(#fff3d6, #f2d29a)',
    // концы градиента для конвы: одним цветом — кольцо фишки, парой — мини-градиент обводки
    light: '#fff3d6',
    deep: '#f2d29a',
    solid: '#f2d29a',
    glow: { tone: 'var(--color-gold-soft)', alphas: [85, 65, 40] },
  },
  defense: {
    line: 'rgba(34, 211, 238, 0.28)',
    gradient: 'linear-gradient(#7ae4f5, #1996aa)',
    light: '#7ae4f5',
    deep: '#1996aa',
    solid: '#22d3ee',
    glow: { tone: 'var(--color-info)', alphas: [85, 65, 40] },
  },
  disabled: {
    line: 'color-mix(in srgb, var(--color-dim) 28%, transparent)',
    gradient:
      'linear-gradient(color-mix(in srgb, var(--color-dim) 62%, #ffffff 38%), color-mix(in srgb, var(--color-dim) 72%, #05070a 28%))',
    glow: { tone: 'var(--color-dim)', alphas: [30, 22, 12] },
  },
};

/**
 * Ореол — как `hexFilter` у гекса героя, только `box-shadow` вместо `drop-shadow`: карту не режет
 * `clip-path`. Первый слой — тёмная тень для отрыва от стола, дальше три слоя тона.
 */
export const frameGlow = ({ tone, alphas: [near, mid, far] }) =>
  [
    '0 calc(var(--spacing) * 2) calc(var(--spacing) * 5) rgba(0, 0, 0, 0.45)',
    `0 0 calc(var(--spacing) * 2) color-mix(in srgb, ${tone} ${near}%, transparent)`,
    `0 0 calc(var(--spacing) * 6) color-mix(in srgb, ${tone} ${mid}%, transparent)`,
    `0 0 calc(var(--spacing) * 16) color-mix(in srgb, ${tone} ${far}%, transparent)`,
  ].join(', ');
