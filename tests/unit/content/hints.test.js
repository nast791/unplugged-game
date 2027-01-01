import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HINTS } from '#shared/constants/hints.js';
import { lifecycleHooks } from '#shared/lifecycle/registry.js';

/**
 * Сторож словаря подсказок (`shared/constants/hints.js`).
 *
 * Смысл словаря — «все тексты подсказок в одном файле», и держится он только договором: фаза может
 * снова написать строку у себя, и никто этого не заметит. Тест проверяет три вещи: ключи словаря и фаз
 * совпадают, у статической подсказки в фазе стоит ссылка на словарь (а не своя копия текста), и в
 * исходниках фаз нет строковых литералов в `text:`.
 *
 * Подсказки окна умения (`choose.skillWindow`) — исключение: текст приходит из пака героя, поэтому
 * значение словаря только приводит его к строке (и у окна-переключателя добавляет, чем отметить цель
 * и что сделает кнопка), а в фазе стоит обёртка.
 */

/** Фазы всех хуков: `hooks[turn].phases` — массив бриков, у каждого своё `hints`. */
const phases = () => [...new Set(Object.values(lifecycleHooks).flatMap(hook => hook.phases ?? []))];

/** Функции без параметров — статические подсказки: в фазе они должны стоять по ссылке. */
const isStatic = hint => typeof hint === 'function' && hint.length === 0;

/** Группы словаря, которых нет у фаз: подсказки клиента и тексты окон итогов. */
const NOT_PHASE_GROUPS = ['client', 'results'];

/** Контекст-образец: каждой подсказке — правдоподобные поля, чтобы она отдала свой текст. */
const SAMPLE = {
  'choose.effectChoice': { name: 'Ифрит', choices: ['Возьмите 2 карты.'] },
  'waiting.effectChoice': { name: 'Ифрит', choices: ['Возьмите 2 карты.'] },
  'choose.effectDamage': { name: 'Анубис', targets: [{ name: 'Ифрит', amount: 3 }] },
  'waiting.effectDamage': { name: 'Анубис', targets: [{ name: 'Ифрит', amount: 3 }] },
  'choose.skillWindow': { text: 'Обменяйте Дороти и Тото' },
  'handLimit.discardCards': { limit: 5, count: 2 },
  'attack.waitingDefense': { name: 'Анубис' },
  'waiting.battle': {
    attacker: 'Амат (Элизиф)',
    defender: 'Тото (Гость)',
    numbers: '4 против 2, урон 2',
  },
  'waiting.waitingMovement': { name: 'Анубис' },
  'waiting.waitingChoice': { name: 'Анубис' },
  'waiting.waitingTurn': { name: 'Анубис' },
  'place.cellTaken': { name: 'Амат' },
  'finished.finished': { name: 'Дороти' },
  'client.timerExpired': { limit: '30 с' },
  'client.placementExpired': { limit: '2 мин' },
  // тексты окон итогов: окно передаёт героя, владельца места и цифры сводки
  'results.winner': { hero: 'Анубис', owner: 'бот' },
  'results.winnerLoud': { hero: 'Анубис', owner: 'бот' },
  'results.round': { round: 12 },
  'results.stateFallen': { round: 6 },
  'results.stateFallenBy': { round: 6, hero: 'Анубис' },
  'results.health': { hp: 9, maxHp: 15 },
  'results.damage': { dealt: 12, taken: 5 },
  'results.combats': { won: 3, lost: 1 },
  'results.kills': { heroes: 1, assistants: 2 },
  'results.cards': { played: 7, left: 4 },
  'results.seat': { seat: 2 },
};

/** Ветки подсказок: у каждой свой набор контекстов. */
const BRANCHES = {
  'choose.skillWindow': [
    { text: 'Обменяйте Дороти и Тото' },
    { text: 'Пламя преисподней', toggle: true, picked: 0 },
    { text: 'Пламя преисподней', toggle: true, picked: 1 },
    { text: 'Взвешивание сердца', toggle: true, picked: 0, required: true },
  ],
  'choose.pickTarget': [
    { cells: true },
    { cells: false },
    { cells: false, count: 2, picked: 0 },
    { cells: true, count: 2, picked: 1 },
  ],
  'movement.moveFighters': [
    { fromEffect: true },
    { fromEffect: false },
    { fromEffect: true, picked: true },
    { fromEffect: false, picked: true },
    { fromEffect: true, picked: true, throughEnemies: true },
    { fromEffect: true, picked: false, throughEnemies: true },
  ],
  'defense.effectOption': [
    { required: true },
    { required: false },
    { required: true, count: 2, picked: 0 },
    { required: false, count: 2, picked: 1 },
  ],
  'defense.effectTarget': [
    { cells: true, required: true },
    { cells: true, required: false },
    { cells: false, required: true },
    { cells: false, required: false },
    { cells: false, required: true, count: 2, picked: 1 },
    { cells: true, required: false, count: 2, picked: 0 },
  ],
  'defense.combatChoice': [{ movement: true }, { movement: false }],
  'defense.defend': [{ afterCancel: true }, { afterCancel: false }],
  'waiting.battle': [
    {},
    { attacker: 'Амат (Элизиф)' },
    { attacker: 'Амат (Элизиф)', defender: 'Тото (Гость)' },
    {
      attacker: 'Амат (Элизиф)',
      defender: 'Тото (Гость)',
      numbers: '4 против 2, урон 2',
    },
  ],
};

/** Все тексты, которые словарь отдаёт: по одному образцу на подсказку плюс известные ветки. */
const renderedHints = () => {
  const rendered = [];
  for (const [group, entries] of Object.entries(HINTS)) {
    for (const [key, hint] of Object.entries(entries)) {
      const path = `${group}.${key}`;
      if (BRANCHES[path]) {
        for (const context of BRANCHES[path]) rendered.push([path, hint(context)]);
        continue;
      }
      rendered.push([path, hint(SAMPLE[path] ?? {})]);
    }
  }
  return rendered;
};

describe('словарь подсказок', () => {
  it('у каждой подсказки фазы есть строка в словаре — и наоборот', () => {
    const fromPhases = {};
    for (const phase of phases()) {
      for (const key of Object.keys(phase.hints ?? {})) {
        fromPhases[`${phase.name}.${key}`] = true;
      }
    }

    const fromDict = [];
    for (const [group, entries] of Object.entries(HINTS)) {
      // `client` — подсказки клиента, `results` — тексты окон итогов: их движок не отдаёт,
      // у фаз их нет по определению
      if (NOT_PHASE_GROUPS.includes(group)) continue;
      for (const key of Object.keys(entries)) fromDict.push(`${group}.${key}`);
    }

    expect(fromDict.filter(path => !fromPhases[path])).toEqual([]);
    expect(Object.keys(fromPhases).filter(path => !fromDict.includes(path))).toEqual([]);
  });

  it('статическая подсказка в фазе — ссылка на словарь, а не своя копия', () => {
    const own = [];
    for (const phase of phases()) {
      for (const [key, hint] of Object.entries(phase.hints ?? {})) {
        const text = HINTS[phase.name]?.[key];
        if (!isStatic(text)) continue;
        if (hint.text !== text) own.push(`${phase.name}.${key}`);
      }
    }

    expect(own).toEqual([]);
  });

  it('в исходниках фаз не осталось строк-подсказок', () => {
    const dir = new URL('../../../shared/phases/', import.meta.url);
    const files = readdirSync(dir).filter(file => file.endsWith('.js'));

    const inline = [];
    for (const file of files) {
      const source = readFileSync(new URL(file, dir), 'utf8');
      // `text:` со строкой или шаблоном рядом — признак текста, который живёт в фазе
      for (const match of source.matchAll(/text:\s*(?:\([^)]*\)\s*=>\s*)?['"`]/g)) {
        inline.push(`${file}: ${match[0].trim()}`);
      }
    }

    expect(inline).toEqual([]);
  });

  it('тексты словаря — непустые строки, а подстановки заполнены', () => {
    const empty = [];
    for (const [path, value] of renderedHints()) {
      if (typeof value !== 'string' || value.trim() === '' || value.includes('undefined')) {
        empty.push(`${path}: ${JSON.stringify(value)}`);
      }
    }

    expect(empty).toEqual([]);
  });

  it('в подсказке с ветками каждый вариант — непустая строка', () => {
    const broken = [];
    for (const [path, variants] of Object.entries(BRANCHES)) {
      const [group, key] = path.split('.');
      for (const context of variants) {
        const value = HINTS[group][key](context);
        if (typeof value !== 'string' || value.trim() === '')
          broken.push(`${path} ${JSON.stringify(context)}`);
      }
    }

    expect(broken).toEqual([]);
  });

  /**
   * Подсказка говорит с игроком по-русски: служебные ключи движка (`defense`, `hybrid`, `|`) в ней
   * остаются только по недосмотру. Так в окне защиты висело «Защититесь картой defense|hybrid
   * или закончите действие без карты» — игрок читал ключи вместо названия карты (m00799).
   */
  it('в текстах нет служебных ключей движка вместо слов', () => {
    const keys =
      /(^|[^A-Za-zА-Яа-яёЁ])(attack|defense|hybrid|effect|movement|targeting)([^A-Za-zА-Яа-яёЁ]|$)/i;
    const leaked = renderedHints()
      .filter(([, value]) => typeof value === 'string')
      .filter(([, value]) => value.includes('|') || keys.test(value))
      .map(([path, value]) => `${path}: ${value}`);

    expect(leaked).toEqual([]);
  });

  it('женский герой получает женские формы глаголов', () => {
    const female = 'female';
    expect(
      HINTS.choose.effectChoice({ name: 'Снежная королева', choices: ['Восстановите 2'], gender: female }),
    ).toContain('выбрала');
    expect(
      HINTS.waiting.effectChoice({ name: 'Снежная королева', choices: ['Восстановите 2'], gender: female }),
    ).toContain('выбрала');
    expect(
      HINTS.choose.effectDamage({ name: 'Снежная королева', targets: [], gender: female }),
    ).toContain('нанесла');
    expect(HINTS.results.winner({ hero: 'Снежная королева', gender: female })).toContain('Победила');
    expect(HINTS.results.stateAlive({ gender: female })).toContain('Жива');
    expect(HINTS.results.stateFallen({ round: 6, gender: female })).toContain('Погибла');
    expect(
      HINTS.results.stateFallenBy({
        round: 6,
        hero: 'Амат',
        gender: female,
        fallenGender: female,
      }),
    ).toContain('Погибла');
    expect(
      HINTS.results.stateFallenBy({
        round: 6,
        hero: 'Амат',
        gender: female,
        fallenGender: female,
      }),
    ).toContain('добила Амат');
    expect(HINTS.results.stateResigned({ gender: female })).toContain('Выбыла: сдалась');
    expect(HINTS.results.stateTimeout({ gender: female })).toContain('Выбыла: время вышло');
    expect(HINTS.results.damage({ dealt: 2, taken: 3, gender: female })).toContain('нанесла');
    expect(HINTS.results.damage({ dealt: 2, taken: 3, gender: female })).toContain('получила');
    expect(HINTS.results.combats({ won: 1, lost: 2, gender: female })).toContain('выиграла');
    expect(HINTS.results.combats({ won: 1, lost: 2, gender: female })).toContain('проиграла');
    expect(HINTS.results.cards({ played: 2, left: 3, gender: female })).toContain('разыграла');
    expect(
      HINTS.results.statusesSummary({ applied: 1, received: 2, gender: female }),
    ).toContain('получила');
  });
});
