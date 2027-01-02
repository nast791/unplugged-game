import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS } from '../../../shared/constants/tuning.js';
import { load, remove, save, touch, gameLogContext, setGameLogContext } from '../../../server/party.js';

/**
 * Память партий (`server/party.js`): лимит вытеснения не трогает партию, чья вкладка ещё открыта.
 * Открытость определяется отметкой обращения (`seen`): экран партии шлёт `party/touch`, действия и
 * просмотр вида обновляют её сами. Время подменяем таймерами, лимиты берём из `LIMITS`.
 */

const stateOf = id => ({ id, players: [], turn: { index: 1, playerId: 'a' } });

const party = id => save(stateOf(id));

/** Тестовая партия «с отметкой в прошлом»: сохранили и ушли вперёд во времени. */
const stale = ids => {
  for (const id of ids) party(id);
  vi.setSystemTime(Date.now() + LIMITS.partiesOpen + 1000);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('память партий: лимит и открытая вкладка', () => {
  it('сохраняет и отдаёт партию снимком, не отдавая её же объект', () => {
    const state = stateOf('round');
    save(state);
    state.players.push({ id: 'подмена' });

    const loaded = load('round');
    expect(loaded.id).toBe('round');
    expect(loaded.players).toEqual([]);
    remove('round');
  });

  it('вытесняет давно закрытую партию, а свежие держит', () => {
    const staleId = 'stale-1';
    party(staleId);
    // вкладка ушла, отметка постарела; дальше идут свежие партии
    vi.setSystemTime(Date.now() + LIMITS.partiesOpen + 1000);
    for (let index = 0; index < LIMITS.parties; index += 1) party(`fresh-${index}`);

    expect(load(staleId)).toBeNull();
    expect(load('fresh-0')).not.toBeNull();
    for (let index = 0; index < LIMITS.parties; index += 1) remove(`fresh-${index}`);
  });

  it('партия открытой вкладки остаётся, даже когда новых партий больше лимита', () => {
    const open = 'open-tab';
    party(open);
    // вкладка «на связи»: отметку обновляем, пока пишутся новые партии
    for (let index = 0; index < LIMITS.parties + 5; index += 1) {
      touch(open);
      party(`other-${index}`);
    }

    expect(load(open)).not.toBeNull();
    for (let index = 0; index < LIMITS.parties + 5; index += 1) remove(`other-${index}`);
    remove(open);
  });

  it('жёсткий предел памяти режет даже открытые партии — самые давние', () => {
    // отметки у всех свежие (окно открытости не истекло), поэтому защита не спасает: включается предохранитель
    const open = 'open-old';
    party(open);
    for (let index = 0; index < LIMITS.partiesHard; index += 1) party(`hard-${index}`);

    expect(load(open)).toBeNull();
    expect(load(`hard-${LIMITS.partiesHard - 1}`)).not.toBeNull();
    for (let index = 0; index < LIMITS.partiesHard; index += 1) remove(`hard-${index}`);
  });

  it('на пределе выживает та, к которой обращались позже всех', () => {
    const open = 'open-tab';
    party(open);
    for (let index = 0; index < LIMITS.partiesHard; index += 1) {
      touch(open);
      party(`touch-${index}`);
    }

    expect(load(open)).not.toBeNull();
    expect(load('touch-0')).toBeNull();
    remove(open);
    for (let index = 0; index < LIMITS.partiesHard; index += 1) remove(`touch-${index}`);
  });

  it('отметка «вкладка открыта» не создаёт партию и не падает на незнакомой', () => {
    expect(touch('нет-такой')).toBe(false);
    expect(load('нет-такой')).toBeNull();

    party('known');
    expect(touch('known')).toBe(true);
    remove('known');
  });

  it('закрытая вкладка перестаёт защищать партию после окна открытости', () => {
    const id = 'idle';
    party(id);
    // экран молчит дольше partiesOpen — сервер считает вкладку закрытой
    vi.setSystemTime(Date.now() + LIMITS.partiesOpen + 1000);
    for (let index = 0; index < LIMITS.parties; index += 1) party(`late-${index}`);

    expect(load(id)).toBeNull();
    for (let index = 0; index < LIMITS.parties; index += 1) remove(`late-${index}`);
  });

  it('порядок вытеснения — по последнему обращению, а не по созданию', () => {
    const first = 'old-but-read';
    party('old-fresh');
    party(first);
    vi.setSystemTime(Date.now() + LIMITS.partiesOpen + 1000);
    // обе постарели; перед новой волной читаем первую — она становится свежей
    expect(load(first)).not.toBeNull();
    for (let index = 0; index < LIMITS.parties; index += 1) party(`wave-${index}`);

    expect(load(first)).not.toBeNull();
    expect(load('old-fresh')).toBeNull();
    remove(first);
    for (let index = 0; index < LIMITS.parties; index += 1) remove(`wave-${index}`);
  });

  it('хранит контекст журнала в записи партии, а не в состоянии', () => {
    const id = 'log-context';
    party(id);
    setGameLogContext(id, { pendingAction: { kind: 'movement' } });
    save({ ...stateOf(id), hook: 'turn' });

    expect(gameLogContext(id)).toEqual({ pendingAction: { kind: 'movement' } });
    expect(load(id)).not.toHaveProperty('logContext');
    remove(id);
  });
});
