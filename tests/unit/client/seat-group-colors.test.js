import { describe, expect, it } from 'vitest';
import { SEAT_GROUP_COLORS } from '../../../shared/constants/tuning.js';
import { seatGroupColors, seatOwnerOf } from '../../../app/composables/game/useGameHelpers.js';

/** Место стола: `name` — имя аккаунта (у компьютера его нет), `control` — человек или компьютер. */
const seat = (order, name = '', control = 'human') => ({
  id: `p${order}`,
  order,
  name,
  control,
});

const colorsOf = players => {
  const colors = seatGroupColors(players);
  return players.map(player => colors.get(seatOwnerOf(player)));
};

const [first, second, third, fourth] = SEAT_GROUP_COLORS;

describe('цвет группы по владельцу места', () => {
  it('четверо разных владельцев получают четыре разных цвета по порядку мест', () => {
    const players = [seat(1, 'Аня'), seat(2, 'Боря'), seat(3, 'Вера'), seat(4, 'Гоша')];

    expect(colorsOf(players)).toEqual([first, second, third, fourth]);
  });

  it('два места одного аккаунта — один цвет, следующий аккаунт берёт второй, компьютер — третий', () => {
    // места 1–2 — один аккаунт «Аня», место 3 — «Боря», место 4 — компьютер
    const players = [seat(1, 'Аня'), seat(2, 'Аня'), seat(3, 'Боря'), seat(4, '', 'ai')];

    expect(colorsOf(players)).toEqual([first, first, second, third]);
  });

  it('порядок цветов считается по order, а не по порядку в массиве', () => {
    const players = [seat(4, 'Гоша'), seat(1, 'Аня'), seat(3, 'Вера'), seat(2, 'Боря')];

    expect(colorsOf(players)).toEqual([fourth, first, third, second]);
  });

  it('два компьютера — одна группа: у их мест один цвет, а места без имени не смешиваются с ботом', () => {
    const players = [seat(1, '', 'ai'), seat(2, '', 'ai'), seat(3, 'Аня'), seat(4)];

    // боты — одна группа (решение владельца), дальше по порядку идут аккаунт и место без имени
    expect(colorsOf(players)).toEqual([first, first, second, third]);
  });

  it('пятый владелец берёт цвет по кругу, а пустой список ничего не ломает', () => {
    const players = [
      seat(1, 'Аня'),
      seat(2, 'Боря'),
      seat(3, 'Вера'),
      seat(4, 'Гоша'),
      seat(5, 'Даша'),
    ];

    expect(colorsOf(players)[4]).toBe(first);
    expect(seatGroupColors([]).size).toBe(0);
    expect(seatGroupColors().size).toBe(0);
  });

  it('владелец узнаётся по имени аккаунта, а все компьютеры — одна группа', () => {
    expect(seatOwnerOf(seat(1, 'Аня'))).toBe('owner:Аня');
    expect(seatOwnerOf(seat(2, '  Аня  '))).toBe('owner:Аня');
    expect(seatOwnerOf(seat(3, '', 'ai'))).toBe('bot');
    expect(seatOwnerOf(seat(4, '', 'ai'))).toBe('bot');
    expect(seatOwnerOf(seat(5))).toBe('seat:p5');
  });
});
