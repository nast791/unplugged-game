import { describe, expect, it } from 'vitest';
import {
  achievementPercent,
  formatAchievementDate,
  latestCompletedAchievementId,
} from '../../../app/composables/achievements/useAchievements.js';

describe('вид достижений', () => {
  it('дата выполнения показывается днём, месяцем и годом', () => {
    expect(formatAchievementDate('2026-12-21')).toBe('21.12.2026');
    expect(formatAchievementDate('2026-12-21T19:05:00.000Z')).toBe('21.12.2026');
    expect(formatAchievementDate('')).toBe('');
    expect(formatAchievementDate('не дата')).toBe('не дата');
  });

  it('процент прогресса ограничен и не делит на ноль', () => {
    expect(achievementPercent({ counter: { current: 340, target: 500 } })).toBe(68);
    expect(achievementPercent({ counter: { current: 800, target: 500 } })).toBe(100);
    expect(achievementPercent({ counter: null })).toBe(0);
    expect(achievementPercent({ counter: { current: 5, target: 0 } })).toBe(0);
  });

  it('подсвечивается последнее выполненное достижение', () => {
    const items = [
      { id: 'old', status: 'completed', completedAt: '2026-12-18' },
      { id: 'fresh', status: 'completed', completedAt: '2026-12-21' },
      { id: 'todo', status: 'incomplete', completedAt: null },
    ];

    expect(latestCompletedAchievementId(items)).toBe('fresh');
    expect(latestCompletedAchievementId([{ id: 'todo', status: 'incomplete' }])).toBe('');
    expect(latestCompletedAchievementId([])).toBe('');
  });
});
