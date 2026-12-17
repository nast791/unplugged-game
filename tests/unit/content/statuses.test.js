import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SET_FIGHTER_CELL } from '#shared/actions/fighter.js';
import { CLEAR_STATUSES, FIGHTER_STATUSES, SET_STATUS } from '#shared/actions/status.js';
import {
  NEGATIVE_STATUS_IDS,
  STATUSES,
  STATUS_IDS,
  STATUS_TONES,
  blockingStatus,
  fighterStatuses,
  hasStatus,
  releaseStatuses,
  statusOf,
} from '#shared/constants/statuses.js';
import { buildStatusPalette } from '../../../server/builders.js';
import { STATUS_CONTENT_IDS, statusInfo } from '../../../server/content/statuses/index.js';
import { createState, player } from '../../fixtures/state.js';

describe('вид статусов: контент', () => {
  it('у каждого статуса есть название, описание, цвет и картинка плашки', () => {
    for (const id of STATUS_CONTENT_IDS) {
      const status = statusInfo(id);

      expect(status.id, id).toBe(id);
      expect(status.title.length, id).toBeGreaterThan(0);
      expect(status.text.length, id).toBeGreaterThan(0);
      expect(status.color, id).toMatch(/^#[0-9a-f]{6}$/);
      expect(status.art, id).toMatch(/^[a-z-]+\.webp$/);
      expect(existsSync(`server/content/statuses/images/${status.art}`), status.art).toBe(true);
      expect(status.glyph, id).toBeUndefined();
    }
    expect(statusInfo('нет-такого')).toBeNull();
  });

  it('контент и реестр правил знают одни и те же id', () => {
    expect([...STATUS_CONTENT_IDS].sort()).toEqual([...STATUS_IDS].sort());
  });

  it('цвета и картинки статусов различаются', () => {
    const colors = STATUS_CONTENT_IDS.map(id => statusInfo(id).color);
    const arts = STATUS_CONTENT_IDS.map(id => statusInfo(id).art);
    expect(new Set(colors).size).toBe(colors.length);
    expect(new Set(arts).size).toBe(arts.length);
  });

  it('палитра отдаёт адрес картинки из контента', () => {
    const palette = buildStatusPalette();
    for (const id of STATUS_CONTENT_IDS) {
      expect(palette[id].art, id).toBe(`/api/content/statuses/images/${statusInfo(id).art}`);
    }
  });

  it('в папке картинок нет файлов, которых не объявил контент', () => {
    const declared = new Set(STATUS_CONTENT_IDS.map(id => statusInfo(id).art));
    const extra = readdirSync('server/content/statuses/images').filter(file => !declared.has(file));
    expect(extra).toEqual([]);
  });
});

describe('реестр правил статусов', () => {
  it('у каждого статуса есть id, тон и что он делает с правилами', () => {
    for (const id of STATUS_IDS) {
      const status = STATUSES[id];

      expect(status.id, id).toBe(id);
      // статус либо что-то запрещает, либо меняет число: «Заморозка» не даёт ходить,
      // «Ослепление» сводит дальность атаки к 1
      expect((status.forbids ?? []).length > 0 || status.attackRange != null, id).toBe(true);
      // тон нужен `CLEAR_STATUSES`: без него статус не попадёт ни в снимаемые, ни в неснимаемые
      expect(STATUS_TONES, id).toContain(status.tone);
    }
  });

  it('отрицательные статусы собраны из тона реестра', () => {
    expect(NEGATIVE_STATUS_IDS).toEqual(STATUS_IDS.filter(id => STATUSES[id].tone === 'negative'));
    // оба нынешних статуса — помехи: лечится картой «Бригадир песчаного карьера»
    expect(NEGATIVE_STATUS_IDS).toEqual(['frozen', 'blinded']);
  });

  it('движок валидирует статусы ровно по реестру', () => {
    expect(FIGHTER_STATUSES).toEqual(STATUS_IDS);
  });

  it('«Заморозка» запрещает шаг и телепорт, а срока в реестре нет', () => {
    expect(STATUSES.frozen).toMatchObject({
      forbids: ['move', 'teleport'],
    });
    expect(statusOf('frozen')).toBe(STATUSES.frozen);
    expect(statusOf('нет-такого')).toBeNull();
    // срок — условие правила, которое статус поставило, а не свойство статуса
    expect(STATUSES.frozen).not.toHaveProperty('until');
    expect(STATUSES.frozen).not.toHaveProperty('duration');
  });

  it('«Ослепление» ничего не запрещает, но сводит дальность атаки к 1 и значение карт — на 1', () => {
    expect(STATUSES.blinded).toMatchObject({
      forbids: [],
      attackRange: 1,
      cardValueDelta: -1,
    });
    // запретов нет — значит шаг и телепорт им не закрыты
    expect(blockingStatus({ blinded: true }, 'move')).toBeNull();
    // и срока в реестре тоже нет
    expect(STATUSES.blinded).not.toHaveProperty('until');
  });

  it('действующие статусы бойца — в порядке реестра, пусто — пустой список', () => {
    expect(fighterStatuses({ frozen: true }).map(status => status.id)).toEqual(['frozen']);
    expect(fighterStatuses({})).toEqual([]);
    expect(fighterStatuses(null)).toEqual([]);
    // `false` — не статус
    expect(fighterStatuses({ frozen: false })).toEqual([]);
  });

  it('blockingStatus отвечает за вид запрета', () => {
    expect(blockingStatus({ frozen: true }, 'move')).toBe('frozen');
    expect(blockingStatus({ frozen: true }, 'teleport')).toBe('frozen');
    expect(blockingStatus({}, 'move')).toBeNull();
    expect(blockingStatus(null, 'move')).toBeNull();
  });
});

describe('статус на бойце: постановка, запрет, снятие', () => {
  const alpha = state => player(state, '0').fighters.find(fighter => fighter.id === 'alpha');
  it('SET_STATUS ставит и снимает, неизвестный статус — ошибка', () => {
    const state = createState();

    SET_STATUS(state, { playerId: '0', fighterIds: ['alpha'], status: 'frozen', value: true });
    expect(fighterStatuses(alpha(state)).map(status => status.id)).toEqual(['frozen']);
    expect(() =>
      SET_STATUS(state, { playerId: '0', fighterIds: ['alpha'], status: 'нет-такого' }),
    ).toThrow(/неизвестный статус/);

    SET_STATUS(state, { playerId: '0', fighterIds: ['alpha'], status: 'frozen', value: false });
    expect(fighterStatuses(alpha(state))).toEqual([]);
  });

  it('CLEAR_STATUSES снимает все отрицательные и не трогает остальное', () => {
    const state = createState();
    const pawn = player(state, '0').fighters.find(fighter => fighter.id === 'pawn');
    SET_STATUS(state, { playerId: '0', fighterIds: ['alpha'], status: 'frozen', value: true });
    SET_STATUS(state, { playerId: '0', fighterIds: ['alpha'], status: 'blinded', value: true });
    SET_STATUS(state, { playerId: '0', fighterIds: ['pawn'], status: 'frozen', value: true });
    // неизвестный реестру статус не отрицательный, а прямое поле старого вида — наоборот, снимается
    alpha(state).statuses.blessing = { until: 'turnEnd' };
    alpha(state).frozen = true;

    CLEAR_STATUSES(state, { fighterIds: ['alpha'] });

    // `fighterStatuses` показывает только статусы реестра, поэтому положительный смотрим в записи
    expect(Object.keys(alpha(state).statuses)).toEqual(['blessing']);
    expect(fighterStatuses(alpha(state))).toEqual([]);
    expect(alpha(state).frozen).toBeUndefined();
    // статус чужого бойца не тронут: действие чистит только названных
    expect(fighterStatuses(pawn).map(status => status.id)).toEqual(['frozen']);
    expect(() => CLEAR_STATUSES(state, { fighterIds: ['нет-такого'] })).toThrow(/не найден/);
  });

  it('замороженный не шагает и не телепортируется, сосед без статуса — шагает', () => {
    const state = createState();
    SET_STATUS(state, { playerId: '0', fighterIds: ['alpha'], status: 'frozen', value: true });

    expect(() => SET_FIGHTER_CELL(state, { fighterId: 'alpha', cellId: 9 })).toThrow(/заморожен/);
    expect(() =>
      SET_FIGHTER_CELL(state, { fighterId: 'alpha', cellId: 9, teleport: true }),
    ).toThrow(/заморожен/);
    // статус — про бойца, а не про владельца: помощник того же игрока ходит
    expect(() => SET_FIGHTER_CELL(state, { fighterId: 'pawn', cellId: 10 })).not.toThrow();
  });
});

/**
 * Срок статуса живёт **на экземпляре** (`fighter.statuses[id].until`), а не в реестре: один и тот же
 * `frozen` бывает «до конца текущего хода» и «до конца своего хода». Снимает статус конец хода
 * (`releaseStatuses` зовётся из `shared/lifecycle/turnEnd.js`), а досрочно — правило карты с
 * `value: false`.
 */
describe('срок статуса: до конца текущего хода и до конца своего', () => {
  const frozenOn = (until = undefined) => {
    const state = createState();
    SET_STATUS(state, {
      playerId: '0',
      fighterIds: ['alpha'],
      status: 'frozen',
      value: true,
      ...(until === undefined ? {} : { until }),
    });
    return state;
  };
  const alpha = state => player(state, '0').fighters.find(fighter => fighter.id === 'alpha');

  it('по умолчанию — `turnEnd`: снимается на ближайшем конце хода, чей бы он ни был', () => {
    const state = frozenOn();
    expect(fighterStatuses(alpha(state))[0]).toMatchObject({ id: 'frozen', until: 'turnEnd' });

    // ход заканчивает противник — срок всё равно вышел
    expect(releaseStatuses(alpha(state), { playerId: '1', ownerId: '0' })).toEqual(['frozen']);
    expect(hasStatus(alpha(state), 'frozen')).toBe(false);
  });

  it('`ownerTurnEnd` переживает чужой ход и снимается в конце хода владельца', () => {
    const state = frozenOn('ownerTurnEnd');
    expect(fighterStatuses(alpha(state))[0]).toMatchObject({ id: 'frozen', until: 'ownerTurnEnd' });

    // ход чужой: заморозка остаётся
    expect(releaseStatuses(alpha(state), { playerId: '1', ownerId: '0' })).toEqual([]);
    expect(hasStatus(alpha(state), 'frozen')).toBe(true);
    // и боец по-прежнему не ходит
    expect(() => SET_FIGHTER_CELL(state, { fighterId: 'alpha', cellId: 9 })).toThrow(/заморожен/);

    // дошла очередь владельца — снялась
    expect(releaseStatuses(alpha(state), { playerId: '0', ownerId: '0' })).toEqual(['frozen']);
    expect(hasStatus(alpha(state), 'frozen')).toBe(false);
  });

  it('`sourceTurnEnd` переживает ход жертвы и снимается в конце следующего хода наложившего', () => {
    // Ослепление Евы: наложено в её ход (index 6) на чужого бойца
    const state = createState({ turn: { playerId: '0', index: 6 } });
    const beta = player(state, '1').fighters.find(fighter => fighter.id === 'beta');
    SET_STATUS(state, {
      playerId: '0',
      fighterIds: ['beta'],
      status: 'blinded',
      value: true,
      until: 'sourceTurnEnd',
    });
    expect(beta.statuses.blinded).toMatchObject({ until: 'sourceTurnEnd', by: '0', atTurn: 6 });
    expect(fighterStatuses(beta)[0].untilText).toBe('до конца следующего хода наложившего');

    // конец того же хода Евы — статус ещё в силе (боец не успел им воспользоваться)
    expect(releaseStatuses(beta, { playerId: '0', ownerId: '1', turnIndex: 6 })).toEqual([]);
    // весь ход жертвы (Анубис, index 7) — тоже: баг «снялось после хода Анубиса» не должен вернуться
    expect(releaseStatuses(beta, { playerId: '1', ownerId: '1', turnIndex: 7 })).toEqual([]);
    expect(hasStatus(beta, 'blinded')).toBe(true);
    // следующий ход наложившей — снимается
    expect(releaseStatuses(beta, { playerId: '0', ownerId: '1', turnIndex: 8 })).toEqual([
      'blinded',
    ]);
    expect(hasStatus(beta, 'blinded')).toBe(false);
  });

  it('`sourceTurnEnd` снимается сразу, если наложивший выбыл: его следующего хода не будет', () => {
    const state = createState({ turn: { playerId: '1', index: 7 } });
    const beta = player(state, '1').fighters.find(fighter => fighter.id === 'beta');
    SET_STATUS(state, {
      playerId: '0',
      fighterIds: ['beta'],
      status: 'blinded',
      value: true,
      until: 'sourceTurnEnd',
    });

    // ход не наложившего, номер хода не больше atTurn — но игрока «0» уже нет среди живых
    expect(
      releaseStatuses(beta, {
        playerId: '1',
        ownerId: '1',
        turnIndex: 7,
        sourceAliveIds: new Set(['1']),
      }),
    ).toEqual(['blinded']);
    expect(hasStatus(beta, 'blinded')).toBe(false);
  });

  it('`ownerNextTurnEnd` переживает свой ход и снимается в конце следующего хода владельца', () => {
    const state = createState({ turn: { index: 5, playerId: '0' } });
    const alpha = state => player(state, '0').fighters.find(fighter => fighter.id === 'alpha');

    SET_STATUS(state, {
      playerId: '0',
      fighterIds: ['alpha'],
      status: 'frozen',
      value: true,
      until: 'ownerNextTurnEnd',
    });
    expect(alpha(state).statuses.frozen).toEqual({ until: 'ownerNextTurnEnd', atTurn: 5 });

    // конец своего же хода статус не снимает, ход противника — тоже
    expect(releaseStatuses(alpha(state), { playerId: '0', ownerId: '0', turnIndex: 5 })).toEqual([]);
    expect(releaseStatuses(alpha(state), { playerId: '1', ownerId: '0', turnIndex: 6 })).toEqual([]);
    // конец следующего хода владельца — снимает
    expect(releaseStatuses(alpha(state), { playerId: '0', ownerId: '0', turnIndex: 7 })).toEqual([
      'frozen',
    ]);
    expect(hasStatus(alpha(state), 'frozen')).toBe(false);
  });

  it('неизвестный срок — ошибка, а не молчаливое «до конца хода»', () => {
    const state = createState();

    expect(() =>
      SET_STATUS(state, { fighterIds: ['alpha'], status: 'frozen', value: true, until: 'никогда' }),
    ).toThrow(/неизвестный срок/);
    expect(hasStatus(alpha(state), 'frozen')).toBe(false);
  });

  it('досрочное снятие правилом стирает и срок, и запись', () => {
    const state = frozenOn('ownerTurnEnd');

    SET_STATUS(state, { playerId: '0', fighterIds: ['alpha'], status: 'frozen', value: false });

    expect(alpha(state).statuses).toBeUndefined();
    expect(fighterStatuses(alpha(state))).toEqual([]);
  });

  it('старый вид записи (`frozen: true` прямо на бойце`) читается и снимается как `turnEnd`', () => {
    // такие партии могут быть в памяти сервера или в sessionStorage после перезапуска
    const state = createState();
    alpha(state).frozen = true;

    expect(fighterStatuses(alpha(state))[0]).toMatchObject({ id: 'frozen', until: 'turnEnd' });
    expect(blockingStatus(alpha(state), 'move')).toBe('frozen');

    expect(releaseStatuses(alpha(state), { playerId: '1', ownerId: '0' })).toEqual(['frozen']);
    expect(alpha(state).frozen).toBeUndefined();
    expect(hasStatus(alpha(state), 'frozen')).toBe(false);
  });
});
