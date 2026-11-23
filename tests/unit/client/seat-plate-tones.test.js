import { describe, expect, it } from 'vitest';
import {
  HEX_PLATE_COLOR,
  HEX_PLATE_COLOR_2,
  HEX_PLATE_COLOR_3,
  HEX_PLATE_COLOR_4,
} from '../../../shared/constants/tuning.js';
import { seatOwnerOf, seatPlateTones } from '../../../app/composables/game/useGameHelpers.js';

/** Место стола: `name` — имя аккаунта (у компьютера его нет), `control` — человек или компьютер. */
const seat = (order, name = '', control = 'human') => ({
  id: `p${order}`,
  order,
  name,
  control,
});

const tonesOf = players => {
  const tones = seatPlateTones(players);
  return players.map(player => tones.get(seatOwnerOf(player)));
};

describe('фон гекса по владельцу места', () => {
  it('четверо разных владельцев получают четыре разных тона по порядку мест', () => {
    const players = [seat(1, 'Аня'), seat(2, 'Боря'), seat(3, 'Вера'), seat(4, 'Гоша')];

    expect(tonesOf(players)).toEqual([
      HEX_PLATE_COLOR,
      HEX_PLATE_COLOR_2,
      HEX_PLATE_COLOR_3,
      HEX_PLATE_COLOR_4,
    ]);
  });

  it('два места одного аккаунта — один тон, следующий аккаунт берёт второй, компьютер — третий', () => {
    // места 1–2 — один аккаунт «Аня», место 3 — «Боря», место 4 — компьютер
    const players = [seat(1, 'Аня'), seat(2, 'Аня'), seat(3, 'Боря'), seat(4, '', 'ai')];

    expect(tonesOf(players)).toEqual([
      HEX_PLATE_COLOR,
      HEX_PLATE_COLOR,
      HEX_PLATE_COLOR_2,
      HEX_PLATE_COLOR_3,
    ]);
  });

  it('порядок тонов считается по order, а не по порядку в массиве', () => {
    const players = [seat(4, 'Гоша'), seat(1, 'Аня'), seat(3, 'Вера'), seat(2, 'Боря')];

    // место 1 → первый тон, место 2 → второй, место 3 → третий, место 4 → четвёртый
    expect(tonesOf(players)).toEqual([
      HEX_PLATE_COLOR_4,
      HEX_PLATE_COLOR,
      HEX_PLATE_COLOR_3,
      HEX_PLATE_COLOR_2,
    ]);
  });

  it('два компьютера — одна группа: у их мест один тон, а места без имени не смешиваются с ботом', () => {
    const players = [seat(1, '', 'ai'), seat(2, '', 'ai'), seat(3, 'Аня'), seat(4)];

    // боты — одна группа (решение владельца), дальше по порядку идут аккаунт и место без имени
    expect(tonesOf(players)).toEqual([
      HEX_PLATE_COLOR,
      HEX_PLATE_COLOR,
      HEX_PLATE_COLOR_2,
      HEX_PLATE_COLOR_3,
    ]);
  });

  it('пятый владелец берёт тон по кругу, а пустой список ничего не ломает', () => {
    const players = [
      seat(1, 'Аня'),
      seat(2, 'Боря'),
      seat(3, 'Вера'),
      seat(4, 'Гоша'),
      seat(5, 'Даша'),
    ];

    expect(tonesOf(players)[4]).toBe(HEX_PLATE_COLOR);
    expect(seatPlateTones([]).size).toBe(0);
    expect(seatPlateTones().size).toBe(0);
  });

  it('владелец узнаётся по имени аккаунта, а все компьютеры — одна группа', () => {
    expect(seatOwnerOf(seat(1, 'Аня'))).toBe('owner:Аня');
    expect(seatOwnerOf(seat(2, '  Аня  '))).toBe('owner:Аня');
    expect(seatOwnerOf(seat(3, '', 'ai'))).toBe('bot');
    expect(seatOwnerOf(seat(4, '', 'ai'))).toBe('bot');
    expect(seatOwnerOf(seat(5))).toBe('seat:p5');
  });
});
