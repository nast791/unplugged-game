// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, defineComponent, h, nextTick, ref, watch } from 'vue';

/**
 * Вкладки сводки: «Общая статистика» и вкладка на героя. Проверяем то, что игрок читает, — имена
 * вкладок, состояние героя («погиб в 6-м раунде от Анубиса») и цифры. Шаблон рисует вкладки
 * динамическими слотами, поэтому эта же проверка стережёт и то, что содержимое вообще доезжает
 * до вкладки.
 *
 * Пак героя и пресеты — моки: в тесте нет ни `useAppConfig`, ни запроса контента.
 */
globalThis.computed = computed;
globalThis.ref = ref;
globalThis.watch = watch;

const IconStub = defineComponent({
  name: 'Icon',
  props: { name: { type: String, default: '' } },
  setup: props => () => h('i', { 'data-icon': props.name }),
});

vi.mock('~/composables/ui/useUI.js', async importOriginal => {
  const original = await importOriginal();
  const vue = await import('vue');
  return {
    ...original,
    useUI: (key, localUi = {}) => ({
      styles: vue.computed(() => original.resolveUiStyles({}, vue.toValue(localUi) ?? {})),
    }),
  };
});

vi.mock('~/composables/api/heroes.js', async () => {
  const nameOf = id =>
    ({ anubis: 'Анубис', dorothy: 'Дороти', eva: 'Ева' })[String(id)] ?? null;
  return {
    useHeroArt: () => ({ nameOf, imageOf: () => null, artOf: () => null }),
  };
});

vi.mock('~/composables/api/terrains.js', () => ({
  useTerrains: () => ({
    nameOf: id =>
      ({
        jungle: 'Джунгли',
        desert: 'Пустыня',
        lava: 'Лава',
      })[String(id)] ?? 'Неизвестная земля',
    colorOf: () => null,
    tileOf: () => null,
  }),
}));

vi.mock('~/composables/api/statuses.js', () => ({
  useStatuses: () => ({
    statusOf: id =>
      ({
        frozen: { title: 'Заморозка' },
        blinded: { title: 'Ослепление' },
      })[String(id)] ?? null,
  }),
}));

const { default: MatchStats } =
  await import('../../../app/components/molecules/game/finish/MatchStats.vue');

const stats = overrides => ({
  damageDealt: 0,
  damageTaken: 0,
  cardsPlayed: 0,
  combatsWon: 0,
  combatsLost: 0,
  kills: 0,
  heroKills: 0,
  ...overrides,
});

const RESULTS = {
  finished: true,
  winner: 'anubis',
  round: 6,
  turn: 12,
  mode: 'table',
  format: 'ffa',
  firstDamageBy: 'anubis',
  lastOut: 'dorothy',
  players: [
    {
      playerId: 'anubis',
      seat: 1,
      control: 'ai',
      heroId: 'anubis',
      heroName: 'Анубис',
      portrait: null,
      hp: 9,
      maxHp: 15,
      alive: true,
      resigned: false,
      resignReason: null,
      stats: stats({
        damageDealt: 12,
        damageTaken: 5,
        firstDamageRound: 2,
        cardsPlayed: 7,
        combatsWon: 3,
        heroKills: 1,
        kills: 2,
      }),
      outSeq: 0,
      diedRound: null,
      diedBy: null,
      deckLeft: 4,
    },
    {
      playerId: 'dorothy',
      seat: 2,
      control: 'human',
      heroId: 'dorothy',
      heroName: 'Дороти',
      portrait: null,
      hp: 0,
      maxHp: 14,
      alive: false,
      resigned: false,
      resignReason: null,
      stats: stats({
        damageDealt: 6,
        damageTaken: 14,
        firstDamageRound: 1,
        cardsPlayed: 5,
        combatsLost: 4,
      }),
      outSeq: 2,
      diedRound: 6,
      diedBy: 'anubis',
      deckLeft: 2,
    },
  ],
};

const mountStats = ids => mount(MatchStats, { props: { results: RESULTS, ids } });

const tabLabels = wrapper => wrapper.findAll('[role="tab"]').map(tab => tab.text());

describe('сводка партии: вкладки', () => {
  it('общая вкладка идёт первой, дальше по герою', () => {
    const wrapper = mountStats(['total', 'anubis', 'dorothy']);
    expect(tabLabels(wrapper)).toEqual(['Общее', 'Анубис', 'Дороти']);
  });

  it('место берётся из итога партии: победа важнее порядка хода', () => {
    // «Ева победила, но она третья» — ошибка (замечание владельца): место считает сводка
    const winnerLast = {
      ...RESULTS.players[0],
      seat: 3,
      place: 1,
    };
    const loserFirst = { ...RESULTS.players[1], seat: 1, place: 2 };
    const wrapper = mount(MatchStats, {
      props: {
        results: { ...RESULTS, players: [winnerLast, loserFirst] },
        ids: ['total', 'anubis', 'dorothy'],
      },
    });

    const seats = wrapper
      .find('[data-stats-total]')
      .findAll('[data-stats-seat]')
      .map(row => row.text());
    expect(seats[0]).toContain('Место 1');
    expect(seats[1]).toContain('Место 2');
    // без места (партия идёт) — порядок хода из `seat`
    const running = mount(MatchStats, {
      props: {
        results: { ...RESULTS, players: [{ ...winnerLast, place: null }] },
        ids: ['total'],
      },
    });
    expect(running.text()).toContain('Место 3');
  });

  it('общая вкладка: первое место сверху, последнее снизу, без здоровья', () => {
    const winner = { ...RESULTS.players[0], place: 1 };
    const second = { ...RESULTS.players[1], place: 2 };
    const third = {
      ...RESULTS.players[1],
      playerId: 'eva',
      heroId: 'eva',
      heroName: 'Ева',
      place: 3,
    };
    // массив приходит вразнобой — порядок задаёт место
    const wrapper = mount(MatchStats, {
      props: { results: { ...RESULTS, players: [third, second, winner] }, ids: ['total'] },
    });

    const rows = wrapper
      .find('[data-stats-total]')
      .findAll('[data-stats-seat]')
      .map(row => row.text());
    expect(rows.map(text => text.match(/Место (\d+)/)[1])).toEqual(['1', '2', '3']);
    expect(rows[0]).toContain('Анубис');
    // здоровье в общей сводке бессмысленно (у всех 0, кроме первого места) — осталось только на вкладке героя
    expect(wrapper.find('[data-stats-total]').text()).not.toContain('Здоровье');
  });

  it('без общей вкладки остаются только мои герои', () => {
    const wrapper = mountStats(['dorothy']);
    expect(tabLabels(wrapper)).toEqual(['Дороти']);
  });

  it('общая вкладка перечисляет все места и их состояние', () => {
    const wrapper = mountStats(['total', 'anubis', 'dorothy']);
    const total = wrapper.find('[data-stats-total]');

    expect(total.text()).toContain('Анубис');
    expect(total.text()).toContain('Дороти');
    expect(total.text()).toContain('Жив');
    expect(total.text()).toContain('Погиб в 6-м раунде · добил Анубис');
  });

  it('на вкладке героя — его цифры', () => {
    const wrapper = mountStats(['dorothy']);
    const hero = wrapper.find('[data-stats-hero="dorothy"]');

    expect(hero.exists()).toBe(true);
    expect(hero.text()).toContain('Урон: нанёс 6 · получил 14');
    expect(hero.text()).toContain('Битвы: выиграл 0 · проиграл 4');
    expect(hero.text()).toContain('Сыграно: 5 · Сброшено: 0 · Осталось в колоде: 2');
  });

  it('переключение вкладки показывает цифры выбранного героя', async () => {
    const wrapper = mountStats(['total', 'dorothy']);
    const triggers = wrapper.findAll('[role="tab"]');
    await triggers[1].trigger('mousedown');
    await triggers[1].trigger('click');
    await nextTick();

    expect(wrapper.find('[data-stats-hero="dorothy"]').exists()).toBe(true);
  });

  it('подчёркивание активной вкладки переезжает к выбранной', async () => {
    const wrapper = mountStats(['total', 'anubis', 'dorothy']);
    const triggers = wrapper.findAll('[role="tab"]');
    const indicator = wrapper.find('[role="tablist"] > span[aria-hidden="true"]');
    expect(indicator.exists()).toBe(true);

    const place = (element, left, width) => {
      Object.defineProperty(element, 'offsetLeft', { configurable: true, value: left });
      Object.defineProperty(element, 'offsetWidth', { configurable: true, value: width });
    };
    place(triggers[0].element, 0, 80);
    place(triggers[1].element, 96, 100);
    place(triggers[2].element, 210, 90);

    await triggers[2].trigger('mousedown');
    await triggers[2].trigger('click');
    await nextTick();
    await nextTick();

    expect(indicator.attributes('style')).toContain('left: 210px');
    expect(indicator.attributes('style')).toContain('width: 90px');
  });

  it('сдавшееся место с таймаутом описано в общей вкладке, а не пустой строкой', () => {
    const resigned = {
      ...RESULTS.players[1],
      alive: false,
      fighter: null,
      hp: 0,
      resigned: true,
      resignReason: 'timeout',
      outSeq: 3,
      diedRound: null,
      diedBy: null,
    };
    const wrapper = mount(MatchStats, {
      props: {
        results: { ...RESULTS, players: [RESULTS.players[0], resigned] },
        ids: ['total', 'dorothy'],
      },
    });

    expect(wrapper.find('[data-stats-total]').text()).toContain('Выбыл: время вышло');
  });

  it('сдавшееся место с известным только heroId подписано именем героя, а не прочерком', () => {
    const resigned = {
      ...RESULTS.players[1],
      playerId: 'eva',
      heroId: 'eva',
      heroName: null,
      portrait: null,
      alive: false,
      hp: 0,
      resigned: true,
      resignReason: 'menu',
      outSeq: 3,
      diedRound: null,
      diedBy: null,
    };
    const wrapper = mount(MatchStats, {
      props: {
        results: { ...RESULTS, players: [RESULTS.players[0], resigned] },
        ids: ['total', 'anubis', 'eva'],
      },
    });

    expect(tabLabels(wrapper)).toEqual(['Общее', 'Анубис', 'Ева']);
  });

  it('общая вкладка: плашки участников с уроном, боями и картами', () => {
    const detailed = {
      ...RESULTS,
      round: 7,
      mode: 'table',
      cells: 19,
      players: [
        {
          ...RESULTS.players[0],
          place: 1,
          color: '#7DD3FC',
          hp: 2,
          cardsTotal: 30,
          stats: { ...RESULTS.players[0].stats, maxHit: 5, defensesWon: 2 },
        },
        {
          ...RESULTS.players[1],
          place: 2,
          color: '#D9532F',
          cardsTotal: 30,
          outSeq: 1,
          diedBy: 'anubis',
          stats: { ...RESULTS.players[1].stats, maxHit: 2, defensesWon: 0 },
        },
      ],
    };
    const wrapper = mount(MatchStats, {
      props: { results: detailed, ids: ['total', 'anubis', 'dorothy'] },
    });

    const rows = wrapper.findAll('[data-stats-seat]');
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      const badges = row.findAll('[data-stats-badge]');
      expect(badges.length).toBeGreaterThanOrEqual(1);
      expect(badges.length).toBeLessThanOrEqual(2);
    }
    expect(rows[0].findAll('[data-stats-badge]').map(badge => badge.text())).toEqual([
      'На волоске',
      'Первая кровь',
    ]);
    expect(rows[1].findAll('[data-stats-badge]').map(badge => badge.text())).toEqual([
      'Магнит для тумаков',
    ]);

    expect(rows[0].text()).toContain('Урон');
    expect(rows[0].text()).toContain('12');
    expect(rows[0].text()).toContain('Бои');
    expect(rows[0].text()).toContain('3');
    expect(rows[0].text()).toContain('Карты');
    expect(rows[0].text()).toContain('7/30');
    expect(rows[1].text()).toContain('6');
    expect(rows[1].text()).toContain('4');
    expect(rows[1].text()).toContain('5/30');
    expect(rows[0].find('[data-stats-card-bar]').attributes('style')).toContain('23.333');
    expect(wrapper.find('[data-stats-compare]').exists()).toBe(false);
  });

  it('идущая партия: живые выше по здоровью, выбывший получает место с конца', () => {
    const alive = {
      ...RESULTS.players[0],
      place: null,
      alive: true,
      hp: 9,
      maxHp: 15,
      outSeq: 0,
      stats: { ...RESULTS.players[0].stats, damageDealt: 8, combatsWon: 2 },
    };
    const ongoing = {
      ...RESULTS,
      finished: false,
      winner: null,
      players: [
        { ...alive, playerId: 'anubis', heroId: 'anubis', heroName: 'Анубис', seat: 1 },
        {
          ...alive,
          playerId: 'dorothy',
          heroId: 'dorothy',
          heroName: 'Дороти',
          seat: 2,
          hp: 12,
          maxHp: 14,
        },
        { ...alive, playerId: 'eva', heroId: 'eva', heroName: 'Ева', seat: 3, hp: 5 },
        {
          ...RESULTS.players[1],
          playerId: 'ifrit',
          heroId: 'ifrit',
          heroName: 'Ифрит',
          seat: 4,
          place: null,
          alive: false,
          hp: 0,
          maxHp: 16,
          outSeq: 1,
          diedRound: 4,
          diedBy: 'dorothy',
        },
      ],
    };
    const wrapper = mount(MatchStats, {
      props: {
        results: ongoing,
        ids: ['total', 'anubis', 'dorothy', 'eva', 'ifrit'],
      },
      global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
    });

    expect(tabLabels(wrapper)).toEqual(['Общее', 'Дороти', 'Анубис', 'Ева', 'Ифрит']);

    const rows = wrapper.findAll('[data-stats-seat]');
    expect(rows.map(row => row.text())).toEqual([
      expect.stringContaining('Дороти'),
      expect.stringContaining('Анубис'),
      expect.stringContaining('Ева'),
      expect.stringContaining('Ифрит'),
    ]);
    expect(rows[0].text()).toContain('12/14 ОЗ');
    expect(rows[0].text()).toContain('Жив');
    expect(rows[0].find('[data-stats-health]').exists()).toBe(true);
    expect(rows[3].text()).toContain('Место 4');
    expect(rows[3].text()).toContain('Погиб в 4-м раунде');
    expect(rows[3].find('[data-stats-health]').exists()).toBe(false);
    expect(wrapper.findAll('[data-stats-badge]')).toHaveLength(0);

    const triggers = wrapper.findAll('[role="tab"]');
    expect(triggers[1].attributes('disabled')).toBeDefined();
    expect(triggers[2].attributes('disabled')).toBeDefined();
    expect(triggers[3].attributes('disabled')).toBeDefined();
    expect(triggers[4].attributes('disabled')).toBeUndefined();
  });

  it('бейджи участника: от 0 до 2, лишние обрезаются', () => {
    const withBadges = {
      ...RESULTS,
      players: [
        { ...RESULTS.players[0], place: 1, badges: [] },
        { ...RESULTS.players[1], place: 2, badges: ['Один'] },
        {
          ...RESULTS.players[1],
          playerId: 'eva',
          heroId: 'eva',
          heroName: 'Ева',
          place: 3,
          badges: ['Один', 'Два', 'Три'],
        },
      ],
    };
    const wrapper = mount(MatchStats, {
      props: {
        results: withBadges,
        ids: ['total', 'anubis', 'dorothy', 'eva'],
      },
    });

    const rows = wrapper.findAll('[data-stats-seat]');
    expect(rows[0].findAll('[data-stats-badge]')).toHaveLength(0);
    expect(rows[1].findAll('[data-stats-badge]')).toHaveLength(1);
    expect(rows[2].findAll('[data-stats-badge]')).toHaveLength(2);
  });

  it('вкладка героя: бой, колода, поле, статусы и достижения', () => {
    const hero = {
      ...RESULTS.players[0],
      terrainsCreated: { lava: 5 },
      visitedTerrains: ['jungle', 'desert'],
      statusesApplied: { blinded: 1, frozen: 1 },
      statusesReceived: { frozen: 1 },
      stats: stats({
        damageDealt: 12,
        damageTaken: 5,
        firstDamageRound: 2,
        cardsPlayed: 7,
        combatsWon: 3,
        combatsLost: 0,
        heroKills: 1,
        kills: 2,
        maxAttackDamage: 6,
        maxDamageTakenBattle: 3,
        maxBlocked: 4,
        effectsCancelled: 2,
        cardsCancelled: 1,
        healed: 3,
        cardsPlayedAttack: 2,
        cardsPlayedDefense: 1,
        cardsPlayedHybrid: 1,
        cardsPlayedEffect: 2,
        cardsDiscarded: 3,
        cardsDrawnExtra: 2,
        cellsMoved: 5,
        maneuvers: 3,
        exhaustionDamage: 2,
      }),
      bestCard: { id: 'anubis_01', title: 'Кара стража', type: 'attack', value: 6, kind: 'damage' },
    };
    const wrapper = mount(MatchStats, {
      props: { results: { ...RESULTS, players: [hero] }, ids: ['anubis'] },
      global: { stubs: { Icon: IconStub, NuxtIcon: IconStub } },
    });
    const heroTab = wrapper.find('[data-stats-hero="anubis"]');
    const text = heroTab.text();

    expect(text).toContain('Урон: нанёс 12 · получил 5');
    expect(text).toContain('Битвы: выиграл 3 · проиграл 0');
    expect(text).toContain('Убито: героев 1 · помощников 1');
    expect(text).toContain('Макс. удар: 6');
    expect(text).toContain('Макс. получено: 3');
    expect(text).toContain('Сыграно: 7 · Сброшено: 3 · Осталось в колоде: 4');
    expect(text).toContain('По типам: атаки 2 · защиты 1 · гибриды 1 · эффекты 2');
    expect(text).toContain('Лучшая карта: Кара стража (6 урона)');
    expect(text).toContain('Поле: пройдено 5 клеток · перемещений 3');
    expect(text).toContain('Земли: посещено джунгли, пустыня');
    expect(text).toContain('Статусы: наложено 2 (ослепление, заморозка) · получил 1 (заморозка)');
    expect(heroTab.findAll('[data-stats-achievement]')).toHaveLength(3);
    expect(text).toContain('Вопреки всему');
    expect(text).toContain('Победил, получив за матч больше всех урона среди всех участников');
    expect(text).toContain('Универсал');
    expect(text).toContain(
      'Разыграл за матч карты всех четырёх типов (атака, защита, гибрид, эффекты) и победил',
    );
    expect(text).toContain('Первая кровь');
    expect(text).toContain('Нанес первый чистый урон по здоровью в этой партии');
    expect(heroTab.find('[data-icon="lucide:swords"]').exists()).toBe(true);
  });

  it('вкладка героя: в идущей партии достижения недоступны', async () => {
    const ongoing = {
      ...RESULTS,
      finished: false,
      winner: null,
      players: [{ ...RESULTS.players[1], place: null, alive: false, outSeq: 1 }],
    };
    const wrapper = mount(MatchStats, {
      props: { results: ongoing, ids: ['dorothy'] },
    });
    await nextTick();

    expect(wrapper.find('[data-stats-hero="dorothy"]').text()).toContain(
      'Особые достижения пока недоступны',
    );
    expect(wrapper.findAll('[data-stats-achievement]')).toHaveLength(0);
  });
});
