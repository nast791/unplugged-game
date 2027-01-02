import { describe, expect, it } from 'vitest';
import {
  formatGameLogJson,
  formatGameLogMarkdown,
  formatGameLogText,
} from '../../../app/composables/game/useGameLogExport.js';

const log = {
  keyEvents: [
    { id: 1, type: 'heal', round: 1, text: 'Кристальная ворона: лечение 1 (стало 2/2)' },
  ],
  entries: [
    { id: 1, kind: 'round', text: 'Раунд 1' },
    { id: 2, kind: 'turn', text: 'Ход • А' },
    {
      id: 3,
      kind: 'battle',
      action: 1,
      text: '',
      rows: [
        { type: 'card', text: 'Атака' },
        {
          type: 'hint',
          text: 'Свойство',
          resultParts: [
            { text: 'Кристальная ворона: лечение 1 (стало 2/2)', tone: 'text-info' },
          ],
        },
        { type: 'move', label: 'Кристальная ворона: ', text: 'клетка 1 → клетка 2.' },
        { type: 'divider' },
        { type: 'heal', text: 'Кристальная ворона: лечение 1 (стало 2/2)' },
      ],
    },
  ],
};

describe('экспорт журнала', () => {
  it('Markdown сохраняет ключевые события и строки результата', () => {
    const text = formatGameLogMarkdown(log);

    expect(text.trim().startsWith('#')).toBe(true);
    expect(text).toContain(log.keyEvents[0].text);
    expect(text).toContain('Атака');
    expect(text).toContain('Свойство');
    expect(text).toContain('Кристальная ворона: лечение 1 (стало 2/2)');
    expect(text).toContain('Кристальная ворона: клетка 1 → клетка 2.');
  });

  it('текст не содержит Markdown-разметки и пишет те же события', () => {
    const text = formatGameLogText(log);

    expect(text).not.toContain('#');
    expect(text).toContain(log.keyEvents[0].text);
    expect(text).toContain('Кристальная ворона: клетка 1 → клетка 2.');
  });

  it('JSON отдаёт исходные записи и ключевые события', () => {
    const parsed = JSON.parse(formatGameLogJson(log, { exportedAt: '2027-01-01T00:00:00.000Z' }));

    expect(parsed.exportedAt).toBe('2027-01-01T00:00:00.000Z');
    expect(parsed.entries).toHaveLength(3);
    expect(parsed.keyEvents).toEqual(log.keyEvents);
  });
});
