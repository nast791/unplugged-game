import { describe, expect, it } from 'vitest';
import { frameColorsOf } from '../../../app/composables/game/useGameHelpers.js';

const seat = (order, color, team) => ({ id: `p${order}`, order, color, team });

describe('цвет рамки гекса', () => {
  it('каждый сам за себя: у каждого цвет своего героя', () => {
    const players = [seat(1, '#a', 'A'), seat(2, '#b', 'B'), seat(3, '#c', 'C')];

    expect([...frameColorsOf(players).values()]).toEqual(['#a', '#b', '#c']);
  });

  it('команда 2 на 2: рамка общая, цвет — у первого героя группы', () => {
    const players = [
      seat(1, '#a', 'A'),
      seat(2, '#b', 'B'),
      seat(3, '#c', 'A'),
      seat(4, '#d', 'B'),
    ];
    const colors = frameColorsOf(players);

    expect(colors.get('p1')).toBe('#a');
    expect(colors.get('p3')).toBe('#a');
    expect(colors.get('p2')).toBe('#b');
    expect(colors.get('p4')).toBe('#b');
  });

  it('первый в группе — по порядку мест, а не по порядку массива', () => {
    const players = [seat(3, '#c', 'A'), seat(1, '#a', 'A'), seat(2, '#b', 'B')];
    const colors = frameColorsOf(players);

    expect(colors.get('p1')).toBe('#a');
    expect(colors.get('p3')).toBe('#a');
    expect(colors.get('p2')).toBe('#b');
  });

  it('без команд у каждого свой цвет, пустой список — пустая карта', () => {
    expect([...frameColorsOf([seat(1, '#a'), seat(2, '#b')]).values()]).toEqual(['#a', '#b']);
    expect(frameColorsOf().size).toBe(0);
  });
});
