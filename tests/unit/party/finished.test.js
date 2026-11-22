import { describe, expect, it } from 'vitest';
import { load, save } from '../../../server/party.js';

describe('party: завершённая партия', () => {
  // Экран итогов переживает перезагрузку вкладки: партия на gameEnd остаётся в памяти, а действия
  // на ней отклоняет `runAction` («партия завершена»), а не отсутствие состояния
  it('партия на gameEnd остаётся в памяти', () => {
    save({ id: 'finished_1', hook: 'gameEnd', winner: '0', players: [] });
    expect(load('finished_1')?.winner).toBe('0');
  });

  it('идущая партия хранится', () => {
    save({ id: 'running_1', hook: 'turn', winner: null, players: [] });
    expect(load('running_1')?.hook).toBe('turn');
  });
});
