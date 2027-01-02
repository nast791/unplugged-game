import { GAME_LOG_KEY_EVENTS } from './useGameLog.js';

export const GAME_LOG_EXPORT_FORMATS = [
  { id: 'json', label: 'JSON', icon: 'lucide:braces' },
  { id: 'md', label: 'Markdown', icon: 'lucide:file-text' },
  { id: 'txt', label: 'Текст', icon: 'lucide:type' },
];

const KIND_TITLES = {
  move: 'Перемещение',
  battle: 'Битва',
  effect: 'Эффект',
};

const keyEventLines = log => {
  const events = log?.keyEvents ?? [];
  if (!events.length) return [];
  return events.map(event => {
    const meta = GAME_LOG_KEY_EVENTS[event.type];
    return { label: meta?.label ?? String(event.type ?? ''), text: String(event.text ?? ''), round: event.round };
  });
};

const entryTitle = entry => {
  const kind = KIND_TITLES[entry?.kind] ?? String(entry?.kind ?? '');
  return [entry?.action != null ? `${entry.action}.` : null, entry?.text || kind]
    .filter(Boolean)
    .join(' ');
};

const rowText = row => {
  if (!row || row.type === 'divider') return '';
  if (row.type === 'text' || row.type === 'move') return `${row.label ?? ''}${row.text ?? ''}`;
  if (row.type === 'result') return `Результат: ${row.text ?? ''}`;
  if (row.type === 'hint') {
    const result = Array.isArray(row.resultParts) && row.resultParts.length
      ? row.resultParts.map(part => part.text ?? '').join('')
      : row.result ?? '';
    return result ? `${row.text ?? ''} — Результат: ${result}` : String(row.text ?? '');
  }
  return String(row.text ?? '');
};

export const formatGameLogJson = (log, { exportedAt = new Date().toISOString() } = {}) =>
  JSON.stringify(
    {
      version: 1,
      exportedAt,
      entries: log?.entries ?? [],
      keyEvents: log?.keyEvents ?? [],
    },
    null,
    2,
  );

export const formatGameLogMarkdown = log => {
  const lines = ['# Журнал партии'];
  const events = keyEventLines(log);
  if (events.length) {
    lines.push('', '## Ключевые события');
    for (const event of events) lines.push(`- **${event.label}:** ${event.text}`);
  }

  for (const entry of log?.entries ?? []) {
    if (entry.kind === 'round') {
      lines.push('', `## ${entry.text}`);
      continue;
    }
    if (entry.kind === 'turn') {
      lines.push('', `### ${entry.text}`);
      continue;
    }
    lines.push('', `#### ${entryTitle(entry)}`);
    for (const row of entry.rows ?? []) {
      const text = rowText(row);
      if (text) lines.push(`- ${text}`);
    }
  }
  return `${lines.join('\n')}\n`;
};

export const formatGameLogText = log => {
  const lines = ['ЖУРНАЛ ПАРТИИ'];
  const events = keyEventLines(log);
  if (events.length) {
    lines.push('', 'КЛЮЧЕВЫЕ СОБЫТИЯ');
    for (const event of events) lines.push(`${event.label}: ${event.text}`);
  }

  for (const entry of log?.entries ?? []) {
    if (entry.kind === 'round') {
      lines.push('', `=== ${entry.text} ===`);
      continue;
    }
    if (entry.kind === 'turn') {
      lines.push('', `--- ${entry.text} ---`);
      continue;
    }
    lines.push('', entryTitle(entry));
    for (const row of entry.rows ?? []) {
      const text = rowText(row);
      if (text) lines.push(`  ${text}`);
    }
  }
  return `${lines.join('\n')}\n`;
};

export const formatGameLog = (log, format = 'json') => {
  if (format === 'md') return formatGameLogMarkdown(log);
  if (format === 'txt') return formatGameLogText(log);
  return formatGameLogJson(log);
};

const fileName = (gameId, extension) => {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const id = String(gameId ?? '').replace(/[^a-z0-9_-]/gi, '') || 'party';
  return `unplugged-log-${id}-${stamp}.${extension}`;
};

export const downloadGameLog = (log, format = 'json', { gameId = '' } = {}) => {
  if (typeof document === 'undefined') return;
  const meta = GAME_LOG_EXPORT_FORMATS.find(item => item.id === format) ?? GAME_LOG_EXPORT_FORMATS[0];
  const mime =
    meta.id === 'json' ? 'application/json' : meta.id === 'md' ? 'text/markdown' : 'text/plain';
  const blob = new Blob([formatGameLog(log, meta.id)], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName(gameId, meta.id);
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
