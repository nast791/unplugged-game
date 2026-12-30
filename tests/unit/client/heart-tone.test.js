import { describe, expect, it } from 'vitest';
import { heartToneKey } from '../../../app/constants/health.js';

describe('тон сердца героя', () => {
  it('делит здоровье по порогам 60% и 30%', () => {
    expect(heartToneKey(100)).toBe('ok');
    expect(heartToneKey(60)).toBe('ok');
    expect(heartToneKey(59.9)).toBe('mid');
    expect(heartToneKey(30)).toBe('mid');
    expect(heartToneKey(29.9)).toBe('low');
    expect(heartToneKey(0)).toBe('low');
  });

  it('без процента сердце остаётся обычным', () => {
    expect(heartToneKey(null)).toBe('ok');
    expect(heartToneKey(undefined)).toBe('ok');
  });
});
