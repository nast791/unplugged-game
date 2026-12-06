// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, nextTick, ref, watch } from 'vue';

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
    ({ anubis: 'Анубис', dorothy: 'Дороти', eva: 'Ева (Евлентий)' })[String(id)] ?? null;
  return {
    useHeroArt: () => ({ nameOf, imageOf: () => null, artOf: () => null }),
  };
});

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
      stats: stats({ damageDealt: 6, damageTaken: 14, cardsPlayed: 5, combatsLost: 4 }),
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
    expect(hero.text()).toContain('Погиб в 6-м раунде · добил Анубис');
    expect(hero.text()).toContain('Урон: нанёс 6 · получил 14');
    expect(hero.text()).toContain('Битвы: выиграл 0 · проиграл 4');
    expect(hero.text()).toContain('Карты: разыграл 5 · в колоде 2');
  });

  it('переключение вкладки показывает цифры выбранного героя', async () => {
    const wrapper = mountStats(['total', 'dorothy']);
    const triggers = wrapper.findAll('[role="tab"]');
    await triggers[1].trigger('mousedown');
    await triggers[1].trigger('click');
    await nextTick();

    expect(wrapper.find('[data-stats-hero="dorothy"]').exists()).toBe(true);
  });

  it('героя без павших бойцов описывает по месту, а не пустой строкой', () => {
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
      props: { results: { ...RESULTS, players: [RESULTS.players[0], resigned] }, ids: ['dorothy'] },
    });

    expect(wrapper.text()).toContain('Выбыл: время вышло');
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

    expect(tabLabels(wrapper)).toEqual(['Общее', 'Анубис', 'Ева (Евлентий)']);
  });
});
