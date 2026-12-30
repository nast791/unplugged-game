import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

vi.mock('~/components/atoms/AInput.vue', () => ({ default: {} }));
vi.mock('~/components/atoms/ASelect.vue', () => ({ default: {} }));
vi.mock('~/components/atoms/ASwitch.vue', () => ({ default: {} }));
vi.mock('~/composables/ui/useSortable', () => ({
  useSortable: () => ({
    draggingIndex: ref(-1),
    overIndex: ref(-1),
    handleProps: () => ({}),
    targetProps: () => ({}),
    moveBy: () => null,
  }),
}));

const { useGameSetup } = await import('../../../app/composables/lobby/useGameSetup.js');
const { shuffleTeamSeats } = await import(
  '../../../app/composables/lobby/shuffleTeamSeats.js'
);

const HEROES = ['eva', 'anubis', 'dorothy', 'ifrit'].map(id => ({ id, name: id }));

const setup = () => {
  const gameSetup = useGameSetup(HEROES);
  gameSetup.setFieldValue('teams', true);
  return gameSetup;
};

describe('случайные места в командной игре', () => {
  it('в FFA перемешиваются все места', () => {
    const slots = ['a', 'b', 'c', 'd'];
    const out = shuffleTeamSeats(slots, 7);
    expect(out).toHaveLength(4);
    expect([...out].sort()).toEqual(slots);
  });

  it('в командах места меняются только внутри пары: 1–2 и 3–4', () => {
    const slots = ['a', 'b', 'c', 'd'];
    const out = shuffleTeamSeats(slots, 7, { teams: true });
    expect([...out.slice(0, 2)].sort()).toEqual(['a', 'b']);
    expect([...out.slice(2, 4)].sort()).toEqual(['c', 'd']);
  });

  it('prepareParty не меняет состав команд, а только порядок мест в них', () => {
    const gameSetup = setup();
    gameSetup.setFieldValue('randomPlaces', true);
    gameSetup.setFieldValue('seedText', '42');

    const { body } = gameSetup.prepareParty('Игрок');
    expect(body.mode).toBe('teams');
    expect(body.heroes.map(entry => entry.team)).toEqual(['A', 'A', 'B', 'B']);
    expect(
      body.heroes
        .filter(entry => entry.team === 'A')
        .map(entry => entry.heroId)
        .sort(),
    ).toEqual(['anubis', 'eva']);
    expect(
      body.heroes
        .filter(entry => entry.team === 'B')
        .map(entry => entry.heroId)
        .sort(),
    ).toEqual(['dorothy', 'ifrit']);
    expect(body.heroes.map(entry => entry.order)).toEqual([1, 2, 3, 4]);
  });

  it('тот же сид даёт тот же стол', () => {
    const first = setup();
    first.setFieldValue('randomPlaces', true);
    first.setFieldValue('seedText', '42');
    const second = setup();
    second.setFieldValue('randomPlaces', true);
    second.setFieldValue('seedText', '42');

    expect(first.prepareParty('Игрок').body.heroes).toEqual(
      second.prepareParty('Игрок').body.heroes,
    );
  });

  it('без случайных мест порядок мест прежний', () => {
    const gameSetup = setup();
    gameSetup.setFieldValue('seedText', '42');
    const { body } = gameSetup.prepareParty('Игрок');

    expect(body.heroes.map(entry => entry.heroId)).toEqual([
      'eva',
      'anubis',
      'dorothy',
      'ifrit',
    ]);
  });
});
