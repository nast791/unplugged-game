import { describe, expect, it } from 'vitest';
import { battleReadLeft } from '../../../app/composables/game/useGameAi.js';
import { TIMEOUTS } from '#shared/constants/tuning.js';

/**
 * Минимальное время окна боя бота: компьютер закрывает бой своим `UI_CLOSE_BATTLE`, и без паузы окно
 * мелькало — прочитать раскрытые карты было нельзя (замечание владельца, партия `game_mwrtj2an_lexnri`).
 */
describe('сколько ещё окно битвы должно висеть', () => {
  it('пока битва не показана — ждать нечего', () => {
    expect(battleReadLeft(null)).toBe(0);
  });

  it('окно только что появилось — ждём всё минимальное время', () => {
    expect(battleReadLeft(1000, 1000)).toBe(TIMEOUTS.botBattleRead);
  });

  it('часть времени уже прошла — ждём остаток', () => {
    expect(battleReadLeft(1000, 1000 + 15000)).toBe(TIMEOUTS.botBattleRead - 15000);
  });

  it('окно висит дольше минимума — закрываем сразу', () => {
    expect(battleReadLeft(1000, 1000 + TIMEOUTS.botBattleRead + 5000)).toBe(0);
  });

  it('минимум боя без людей — тридцать секунд', () => {
    // владелец попросила 30 с: за 20 с лента свойств и карты не читались
    expect(TIMEOUTS.botBattleRead).toBe(30000);
  });
});
