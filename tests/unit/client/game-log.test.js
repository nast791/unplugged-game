import { describe, expect, it } from 'vitest';
import { filterGameLog, gameLogRounds } from '../../../app/composables/game/useGameLog.js';

const entries = [
  { id: 1, kind: 'round', text: 'Раунд 1' },
  { id: 2, kind: 'turn', text: 'Ход • А' },
  { id: 3, kind: 'move', text: 'А' },
  { id: 4, kind: 'turn', text: 'Ход • Б' },
  { id: 5, kind: 'battle', text: '' },
  { id: 6, kind: 'round', text: 'Раунд 2' },
  { id: 7, kind: 'turn', text: 'Ход • А' },
  { id: 8, kind: 'effect', text: '«Эффект»' },
];

describe('фильтр журнала', () => {
  it('показывает выбранный вид действия и только его заголовки', () => {
    expect(filterGameLog(entries, 'move').map(entry => entry.kind)).toEqual([
      'round',
      'turn',
      'move',
    ]);
    expect(filterGameLog(entries, 'battle').map(entry => entry.kind)).toEqual([
      'round',
      'turn',
      'battle',
    ]);
    expect(filterGameLog(entries, 'effect').map(entry => entry.kind)).toEqual([
      'round',
      'turn',
      'effect',
    ]);
  });

  it('во вкладке «Все» возвращает весь журнал, а без совпадений — пусто', () => {
    expect(filterGameLog(entries, 'all')).toBe(entries);
    expect(filterGameLog(entries, 'unknown')).toEqual([]);
  });
});

const playerEntries = [
  { id: 1, kind: 'round', text: 'Раунд 1' },
  { id: 2, kind: 'turn', text: 'Ход • А' },
  { id: 3, kind: 'move', text: '', playerIds: ['a'] },
  { id: 4, kind: 'turn', text: 'Ход • Б' },
  { id: 5, kind: 'battle', text: '', playerIds: ['a', 'b'] },
  { id: 6, kind: 'round', text: 'Раунд 2' },
  { id: 7, kind: 'turn', text: 'Ход • Б' },
  { id: 8, kind: 'effect', text: '', playerIds: ['b'] },
];

describe('фильтр по героям и раунды', () => {
  it('оставляет записи только выбранного героя и его ходы', () => {
    expect(filterGameLog(playerEntries, 'move', ['a']).map(entry => entry.id)).toEqual([
      1, 2, 3,
    ]);
    expect(filterGameLog(playerEntries, 'all', ['b']).map(entry => entry.id)).toEqual([
      1, 4, 5, 6, 7, 8,
    ]);
  });

  it('раскладывает записи по раундам и не показывает пустые раунды', () => {
    expect(gameLogRounds(playerEntries, { playerIds: ['a'] })).toEqual([
      {
        round: playerEntries[0],
        entries: [playerEntries[1], playerEntries[2], playerEntries[3], playerEntries[4]],
      },
    ]);
    expect(gameLogRounds(playerEntries, { tab: 'battle' })).toEqual([
      {
        round: playerEntries[0],
        entries: [playerEntries[3], playerEntries[4]],
      },
    ]);
  });
});
