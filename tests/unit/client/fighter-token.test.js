// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';

/**
 * Молекула фишки героя: берёт слои из карты доски по токену и отдаёт наведение в карту. Проверяем
 * порядок по числу слоёв, ветку «портрет или буква», сердце и события наведения.
 */
const passthrough = name =>
  defineComponent({
    name,
    props: { config: { type: Object, default: null } },
    setup(_props, { slots }) {
      return () => h('div', slots.default?.());
    },
  });

const SHAPES = {
  'v-group': passthrough('VGroup'),
  'v-circle': passthrough('VCircle'),
  'v-ellipse': passthrough('VEllipse'),
  'v-image': passthrough('VImage'),
  'v-text': passthrough('VText'),
};

const { BOARD_MAP_KEY } = await import('~/composables/ui/useBoardMapContext.js');
const { default: FighterToken } =
  await import('~/components/molecules/game/board/FighterToken.vue');
const { default: StatusBadge } = await import('~/components/molecules/game/board/StatusBadge.vue');

const token = {
  playerId: 'anubis',
  color: '#3B82F6',
  x: 100,
  y: 80,
  fighter: { id: 'anubis', name: 'Анубис' },
};

const badge = {
  id: 'frozen',
  title: 'Заморозка',
  text: 'Ходит на 1 клетку.',
  anchor: { x: 110, y: 70, size: 20, outer: 11 },
  image: { x: 0, y: 0, width: 22, height: 22, listening: true },
};

const layers = {
  pulses: [],
  pulse: null,
  shadow: { radiusX: 30 },
  halo: { radius: 30 },
  body: { radius: 28 },
  art: null,
  field: { radius: 20 },
  avatar: null,
  label: { text: 'А' },
  heart: null,
  badges: [badge],
};

const mountToken = (config = {}) => {
  const board = {
    tokenConfigsOf: () => ({ ...layers, ...config }),
    hoverFighter: vi.fn(),
    clearHoveredFighter: vi.fn(),
    hoverStatus: vi.fn(),
    clearHoveredStatus: vi.fn(),
  };
  const wrapper = mount(FighterToken, {
    props: { token },
    global: {
      components: SHAPES,
      provide: { [BOARD_MAP_KEY]: board },
    },
  });
  return { wrapper, board };
};

describe('молекула FighterToken', () => {
  it('держит фишку в группе, слушает её и отдаёт наведение в карту', () => {
    const { wrapper, board } = mountToken();
    const group = wrapper.findComponent({ name: 'VGroup' });

    expect(group.props('config')).toMatchObject({
      x: 100,
      y: 80,
      listening: true,
      cellName: 'fighter',
      fighterId: 'anubis',
      ownerId: 'anubis',
    });

    group.props('config').onMouseenter();
    group.props('config').onMouseleave();

    expect(board.hoverFighter).toHaveBeenCalledWith(token);
    expect(board.clearHoveredFighter).toHaveBeenCalled();
  });

  it('рисует слои фишки и добавляет пульс только когда он есть', () => {
    const plain = mountToken().wrapper;
    expect(plain.findAllComponents({ name: 'VEllipse' })).toHaveLength(1);
    // кольца без пульса: гало, тело фишки и подсветка чёрного поля
    expect(plain.findAllComponents({ name: 'VCircle' })).toHaveLength(3);

    const pulsing = mountToken({ pulses: [{ radius: 34 }] }).wrapper;
    expect(pulsing.findAllComponents({ name: 'VCircle' })).toHaveLength(4);
    // у отмеченной цели волна двойная — два кружка пульса
    const doubled = mountToken({ pulses: [{ radius: 34 }, { radius: 40 }] }).wrapper;
    expect(doubled.findAllComponents({ name: 'VCircle' })).toHaveLength(5);
  });

  it('не рисует отдельное пятно тени, когда его нет в конфиге', () => {
    expect(mountToken({ shadow: null }).wrapper.findAllComponents({ name: 'VEllipse' })).toHaveLength(
      0,
    );
  });

  it('выбирает портрет или букву: картинка в клипе вместо текста', () => {
    const letter = mountToken().wrapper;
    expect(letter.findAllComponents({ name: 'VText' })).toHaveLength(1); // буква героя
    expect(letter.findAllComponents({ name: 'VImage' })).toHaveLength(1); // плашка статуса

    const portrait = mountToken({
      avatar: { clipFunc: () => {}, image: { image: 'portrait' } },
      label: null,
    }).wrapper;
    expect(portrait.findAllComponents({ name: 'VText' })).toHaveLength(0); // буквы нет
    expect(portrait.findAllComponents({ name: 'VImage' })).toHaveLength(2); // портрет + статус
  });

  it('рисует металлическую основу под портретом, когда картинка загрузилась', () => {
    const base = mountToken({ art: { image: 'base' } }).wrapper;
    expect(base.findAllComponents({ name: 'VImage' })).toHaveLength(2); // основа + статус
  });

  it('рисует сердце, только когда оно есть в конфиге', () => {
    const heart = {
      anchor: { x: 20, y: 20, size: 16 },
      image: { image: 'heart' },
      label: { text: '6' },
    };

    expect(mountToken({ heart }).wrapper.findAllComponents({ name: 'VImage' })).toHaveLength(2);
    expect(mountToken().wrapper.findAllComponents({ name: 'VImage' })).toHaveLength(1);
  });

  it('отдаёт наведение на плашку статуса в карту', () => {
    const { wrapper, board } = mountToken();
    const status = wrapper.findComponent(StatusBadge);

    status.vm.$emit('hover', badge);
    status.vm.$emit('leave');

    expect(board.hoverStatus).toHaveBeenCalledWith(badge);
    expect(board.clearHoveredStatus).toHaveBeenCalled();
  });
});
