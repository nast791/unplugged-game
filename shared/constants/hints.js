import { plural } from '../helpers/plural.js';

/**
 * Словарь подсказок партии — **все тексты, которые игрок читает сверху экрана, в одном файле**.
 *
 *
 * **Правила словаря:**
 * 1. **Ключ — `<имя фазы>.<ключ>`**, ровно как в `hints` самой фазы (`HINTS.place.placeFighters` ↔
 *    `phases/place.js: hints.placeFighters`); группа `client` — подсказки клиента, движок их не знает.
 *    Совпадение ключей один к одному стережёт `tests/unit/content/hints.test.js`.
 * 2. **Значение — функция**, даже для неподвижного текста: у неё один аргумент — контекст с уже
 *    посчитанными значениями (`{ name }`, `{ limit, count }`, `{ cells }`). Статическая подсказка
 *    контекст игнорирует, поэтому в фазе стоит прямой ссылкой (`text: HINTS.place.placeFighters`),
 *    а динамическая — обёрткой, которая считает контекст (`text: state => HINTS.attack.waitingDefense({ … })`).
 * 3. **Ветки формулировки — тоже текст, и живут здесь.** «Выберите клетку» против «выберите бойца»,
 *    хвост необязательного окна, «защиту съели» — это варианты одной подсказки, а не разные подсказки:
 *    фаза передаёт признак (`{ cells: true }`, `{ required: true }`), словарь выбирает слова. Так в фазу
 *    не возвращается ни одна строка.
 * 4. **«Когда показывать» остаётся в фазе** — поле `active` рядом с тем состоянием, которое оно читает.
 *    Условия разные (`combat.stage`, `isDefender`, открытое окно эффекта), и переносить их сюда значило бы
 *    тащить в константы внутренности фаз. Словарь знает слова, фаза — момент.
 * 5. **Текст окна умения — из контента** (`choose.skillWindow`): его пишет пак героя
 *    (`server/content/heroes/*`), словарь только приводит его к строке — переводить его сюда нельзя.
 */

/** Хвост необязательного окна эффекта: у обязательного выбора его нет. Один на все окна боя. */
const optionalTail = ' — или закончите эффект без выбора';
const optional = pick => `${pick}${optionalTail}`;

/** Род героя/помощника: в подсказках глагол прошедшего времени согласуется с ним. */
const isFemale = gender => ['female', 'f'].includes(String(gender));
const verbFor = (gender, male, female) => (isFemale(gender) ? female : male);

/** Что выбрал игрок в окне вариантов эффекта: одна строка для него и для остальных. */
const chosenLine = context => {
  const { name, choices, gender } = context ?? {};
  const list = Array.isArray(choices) ? choices.map(String).filter(Boolean) : [];
  const who = String(name ?? '').trim() || 'Игрок';
  const chose = verbFor(gender, 'выбрал', 'выбрала');
  const made = verbFor(gender, 'сделал', 'сделала');
  return list.length
    ? `${who} ${chose}: ${list.map(choice => `«${choice}»`).join(', ')}`
    : `${who} ${made} выбор`;
};

/** Урон эффекта: одна строка для выбравшего и для остальных. */
const effectDamageLine = context => {
  const { name, targets, gender } = context ?? {};
  const list = (Array.isArray(targets) ? targets : [])
    .map(target => {
      const label = String(target?.name ?? '').trim() || '—';
      return `${label} — ${Number(target?.amount) || 0}`;
    })
    .filter(Boolean);
  const who = String(name ?? '').trim() || 'Игрок';
  const dealt = verbFor(gender, 'нанёс', 'нанесла');
  return list.length ? `${who} ${dealt} урон: ${list.join(', ')}` : `${who} ${dealt} урон`;
};

/** Строка о победителе: одна формулировка на оба окна итогов, разница только в «!». */
const winnerLine = ({ hero, owner, gender } = {}) =>
  `${verbFor(gender, 'Победил', 'Победила')} ${hero}${owner == null ? '' : ` (${owner})`}`;

export const HINTS = {
  /** `pickNumHero` — выбор героя на номерную клетку (у кого героев больше одного). */
  pickNumHero: {
    /** Герой ещё не выбран — открыта модалка с портретами. */
    chooseHero: () => 'Выберите одного из героев, который будет размещен на номерной клетке поля',
    /** Герой выбран и стоит на номерной клетке как предпросмотр — ждём подтверждения. */
    confirmHero: () => 'Подтвердите выбор героя',
  },

  /** `place` — расстановка бойцов в области героя. */
  place: {
    /** Все бойцы стоят на клетках, но игрок ещё не подтвердил — «ОК» единственный шаг. */
    confirmFighters: () => 'Все бойцы расставлены — подтвердите расстановку кнопкой «ОК»',
    /** Пока игрок не подтвердил свою расстановку. */
    placeFighters: () =>
      'Разместите на поле всех своих бойцов: поставьте их на подсвеченные клетки в одной области с героем. Бойца можно переставить кликом по нему.',
    /** Клетку бойца занял другой игрок: боец вернулся на полку, его ставят заново. */
    cellTaken: ({ name }) =>
      `Клетку занял другой игрок: поставьте ${name} заново на свободную подсвеченную клетку`,
    /** Своя расстановка подтверждена, но кто-то ещё расставляет. */
    waitingForAllPlayers: () => 'Ожидание расстановки бойцов всех игроков',
  },

  /** `handLimit` — начало хода с переполненной рукой. */
  handLimit: {
    /**
     * `limit` — лимит руки, `count` — сколько осталось сбросить, `base` — обычный лимит партии.
     * Лимит бывает снижен умением противника, тогда об этом и говорим: «больше 5» без причины непонятно.
     */
    discardCards: ({ limit, count, base = limit }) =>
      Number(limit) < Number(base)
        ? `Противник снизил лимит руки до ${limit} карт: сбросьте ещё ${count}`
        : `Рука больше ${limit} карт: сбросьте ещё ${count}`,
  },

  /** `choose` — фаза объявления действия в свой ход. */
  choose: {
    /** Показан выбор игрока в окне вариантов эффекта: пауза на чтение для всех. */
    effectChoice: chosenLine,
    /** Показан урон разыгранного эффекта: пауза на чтение для всех. */
    effectDamage: effectDamageLine,
    /** Открыто окно умения героя: текст приходит из пака. */
    skillWindow: ({ text, toggle, picked, required }) => {
      const base = text ?? '';
      if (!toggle) return base;
      if (Number(picked) > 0) {
        return `${base} Цель отмечена: «Завершить умение» применит выбор, повторный клик снимает отметку.`;
      }
      return required
        ? `${base} Отметьте цель кликом, затем нажмите «Завершить умение».`
        : `${base} Отметьте цель кликом, затем нажмите «Завершить умение» — без отметки умение пропускается.`;
    },
    /** Открыт выбор цели: клетки и бойцы звучат по-разному (`cells` — что именно подсвечено). */
    /**
     * Открыт выбор цели: клетки и бойцы звучат по-разному (`cells` — что именно подсвечено).
     * `required: false` — свойство необязательное («можете…»): подсказка говорит, что выбор можно
     * и не делать, иначе игрок читает «выберите» как приказ и тратит карту/жизнь (замечание владельца
     * про «Инвентаризацию поверхностей»).
     */
    pickTarget: ({ cells, count, picked, required = true }) => {
      if (Number(count) > 1) {
        const text = cells
          ? 'Отметьте нужные клетки среди подсвеченных'
          : 'Отметьте нужные цели среди подсвеченных бойцов';
        const full = `${text} (выбрано ${Number(picked) || 0} из ${Number(count)})`;
        return required ? full : optional(full);
      }
      const one = cells
        ? 'Выберите клетку среди подсвеченных'
        : 'Выберите цель среди подсвеченных бойцов';
      return required ? one : optional(one);
    },
    /** Обычный ход: ничего не открыто, есть действия. */
    chooseAction: () =>
      'Ваш ход: переместите бойца и доберите карту, нажав на кнопку перемещения на верхней панели, или разыграйте активную карту из руки.',
  },

  /** `movement` — окно перемещения. */
  movement: {
    /**
     * `fromEffect` — двигает свойство карты (закрывается «Закончить эффект»), иначе обычный маневр;
     * `picked` — боец уже выбран кликом; `throughEnemies` — правило разрешило проход сквозь врагов.
     */
    moveFighters: ({ fromEffect, picked, throughEnemies }) => {
      const through = throughEnemies ? ', в том числе сквозь бойцов противника,' : '';
      if (picked) {
        return fromEffect
          ? `Ведите бойца по подсвеченным клеткам${through} или закончите эффект`
          : `Двигайте бойца по подсвеченным клеткам${through} или закончите действие`;
      }
      return fromEffect
        ? `Нажмите на бойца, чтобы увидеть, куда он может пройти${through}, — или закончите эффект`
        : `Нажмите на своего бойца, чтобы увидеть, куда он может пройти${through}, — или закончите действие`;
    },
  },

  /** `attack` — объявление атаки. */
  attack: {
    /** Боец ещё не выбран. */
    pickAttacker: () => 'Выберите бойца, который атакует этой картой',
    /** Боец выбран, ждём цель. */
    pickTarget: () => 'Выберите цель среди подсвеченных бойцов противника',
    /** Карта объявлена, отвечает защитник: `name` — имя защищающегося. */
    waitingDefense: ({ name }) => `Ожидание защиты игрока ${name}`,
  },

  /** `defense` — защита и паузы свойств карт боя. */
  defense: {
    /** Открыто окно вариантов свойства: `required` — отказаться нельзя; `count` больше 1 — отмечают несколько. */
    effectOption: ({ required, count, picked }) => {
      if (Number(count) > 1) {
        const text = `Отметьте нужные варианты свойств карты (выбрано ${Number(picked) || 0} из ${Number(count)})`;
        return required ? `${text} — после выбора нажмите «Подтвердить».` : optional(text);
      }
      return required
        ? 'Выберите один из вариантов свойств карты — после выбора нажмите «Подтвердить».'
        : 'Выберите вариант свойства карты или закончите эффект';
    },
    /** Окно цели эффекта: `cells` — выбор клетки, иначе бойца; `required` — отказаться нельзя. */
    effectTarget: ({ cells, required, count, picked }) => {
      if (Number(count) > 1) {
        const text = cells
          ? 'Отметьте нужные клетки среди подсвеченных'
          : 'Отметьте нужные цели среди подсвеченных бойцов';
        const full = `${text} (выбрано ${Number(picked) || 0} из ${Number(count)})`;
        return required ? full : optional(full);
      }
      if (cells)
        return required
          ? 'Выберите клетку среди подсвеченных'
          : optional('Выберите подсвеченную клетку');
      return required
        ? 'Выберите цель среди подсвеченных бойцов'
        : optional('Выберите подсвеченного бойца');
    },
    /** Пауза эффекта: `movement` — он двигает бойцов, иначе выбирает карту из руки. */
    combatChoice: ({ movement }) =>
      movement
        ? 'Передвиньте бойцов по подсвеченным клеткам'
        : optional('Выберите карту для эффекта'),
    /** Защитнику нечем отвечать. */
    noDefenseCards: () => 'Карт защиты нет: закончите действие — защита 0 и весь урон по бойцу',
    /** Обычный ответ на атаку; `afterCancel` — защиту отменили, нужна вторая карта. */
    defend: ({ afterCancel }) =>
      afterCancel
        ? 'Защиту съели: выложите другую карту защиты или гибрид'
        : 'Защититесь картой защиты или гибридной',
  },

  /** `waiting` — чужой ход: игрок ничего не делает, только ждёт. */
  waiting: {
    /**
     * Идёт чужая битва: полное окно битвы видят только её участники, остальным достаётся краткая
     * сводка строкой. Карту боя проекция прячет до вскрытия, поэтому в сводке её нет — только стороны
     * (`attacker`/`defender` — имена бойцов с игроками), `numbers` (когда числа уже вскрыты) и `stage`.
     */
    battle: context => {
      const { attacker, defender, numbers } = context ?? {};
      if (!attacker) return 'Идёт чужая битва';
      if (defender == null) return `Идёт битва: ${attacker} выбирает противника`;
      return numbers == null
        ? `Идёт битва: ${attacker} против ${defender}`
        : `Идёт битва: ${attacker} против ${defender} — ${numbers}`;
    },
    /** Показан выбор игрока в окне вариантов эффекта: пауза на чтение для всех. */
    effectChoice: chosenLine,
    /** Показан урон разыгранного эффекта: пауза на чтение для всех. */
    effectDamage: effectDamageLine,
    /** `name` — чьи бойцы сейчас двигаются. */
    waitingMovement: ({ name }) => `Ждём перемещения бойцов: ${name}`,
    /** `name` — кто выбирает карту для эффекта. */
    waitingChoice: ({ name }) => `Оппонент выбирает карту для эффекта: ${name}`,
    /** `name` — чей ход. */
    waitingTurn: ({ name }) => `Ход игрока ${name}`,
  },

  /** `finished` — партия кончилась: `name` пустое, если победитель почему-то не записан. */
  finished: {
    finished: ({ name }) =>
      name == null ? 'Партия завершена' : `Партия завершена: победа — ${name}`,
  },

  /**
   * Подсказки клиента — их движок не отдаёт: окно показывает их, пока подсказки фазы нет или она устарела
   * (`app/composables/game/useGameHint.js`). Живут здесь, чтобы «где искать подсказку» был один ответ.
   */
  client: {
    /** Ход считает компьютер (`vs_ai`). */
    aiThinking: () => 'Компьютер думает…',
    /** Действие отправлено и ждёт ответа сервера. */
    sending: () => 'Ход отправляется…',
    /** Лимит времени на действие вышел: `limit` — подпись лимита («30 с», «2 мин»). */
    timerExpired: ({ limit }) => `Время действия вышло (${limit}) — игрок выбывает из партии.`,
    /** То же для лимита на расстановку (плашка в расстановке ведёт свой счёт). */
    placementExpired: ({ limit }) =>
      `Время расстановки вышло (${limit}) — кто не успел, выбывает из партии.`,
    /** Итог битвы на экране: ход ждёт, пока окно не закроют (`useBattleGate`). */
    battleResult: ({ summary } = {}) =>
      [summary && `${summary}.`, 'Ждём закрытия окна битвы.'].filter(Boolean).join(' '),
    /** Действие отклонено, пока свой итог битвы не закрыт: сначала прочитать. */
    battleWait: () => 'Ознакомьтесь с результатами битвы и закройте окно.',
    /** Карта ушла в сброс на усиление перемещения: `name` — герой, `card` — название, `bonus` — число. */
    discardBonus: ({ name, card, bonus } = {}) => {
      const who = String(name ?? '').trim() || 'Игрок';
      const title = String(card ?? '').trim() || '—';
      const amount = Number(bonus) || 0;
      return `${who}. В сброс ушла карта «${title}» для увеличения дальности перемещения на ${amount}.`;
    },
  },

  /**
   * Окна итогов партии — они стоят поверх экрана и говорят теми же фразами, что подсказки:
   * «Вы проиграли», «Победил Анубис (бот)». Живут здесь по той же причине, что и `client`:
   * «где искать текст окна» должен иметь один ответ (`.docs/game-screen.md`, «Итоги партии»).
   */
  results: {
    defeat: () => 'Вы проиграли',
    /** Подпись под «Вы проиграли», когда места выбыли по таймеру, а не смертью героев. */
    timeout: () => 'Время на действие вышло',
    victory: () => 'Вы победили!',
    /** `hero` — имя героя-победителя, `owner` — «бот» или имя места, `gender` — род героя. */
    winner: ({ hero, owner, gender }) => winnerLine({ hero, owner, gender }),
    winnerLoud: ({ hero, owner, gender }) => `${winnerLine({ hero, owner, gender })}!`,
    ownerBot: () => 'бот',
    ownerPlayer: () => 'игрок',
    continues: () => 'Партия продолжается',
    playersLeft: ({ count } = {}) => `Осталось игроков: ${Number(count) || 0}`,
    watch: () => 'Смотреть партию',
    leave: () => 'Выйти',
    totalTab: () => 'Общее',
    logTab: () => 'Журнал',
    /** Подпись над владельцем героя в «Общем»: ник места или «бот». */
    playedBy: () => 'Играл',
    round: ({ round }) => `Раунд ${round}`,
    stateAlive: ({ gender } = {}) => verbFor(gender, 'Жив', 'Жива'),
    stateFallen: ({ round, gender } = {}) =>
      `${verbFor(gender, 'Погиб', 'Погибла')} в ${round}-м раунде`,
    // Имя в именительном падеже: склонение не угадать («Амат», «Бета», «Тото»), поэтому впереди глагол.
    // Род павшего — для «Погиб/Погибла», род и число убийцы — для «добил/добила/добили».
    stateFallenBy: ({ round, hero, gender = 'male', fallenGender = 'male', plural = false } = {}) => {
      const verb = plural ? 'добили' : verbFor(gender, 'добил', 'добила');
      return `${verbFor(fallenGender, 'Погиб', 'Погибла')} в ${round}-м раунде · ${verb} ${hero}`;
    },
    stateResigned: ({ gender } = {}) =>
      verbFor(gender, 'Выбыл: сдался', 'Выбыла: сдалась'),
    stateTimeout: ({ gender } = {}) =>
      verbFor(gender, 'Выбыл: время вышло', 'Выбыла: время вышло'),
    health: ({ hp, maxHp }) => (maxHp == null ? `Здоровье: ${hp}` : `Здоровье: ${hp} из ${maxHp}`),
    healthShort: ({ hp, maxHp } = {}) =>
      maxHp == null ? `${Number(hp) || 0} ОЗ` : `${Number(hp) || 0}/${Number(maxHp) || 0} ОЗ`,
    damage: ({ dealt, taken, gender } = {}) =>
      `Урон: ${verbFor(gender, 'нанёс', 'нанесла')} ${dealt} · ${verbFor(gender, 'получил', 'получила')} ${taken}`,
    combats: ({ won, lost, gender } = {}) =>
      `Битвы: ${verbFor(gender, 'выиграл', 'выиграла')} ${won} · ${verbFor(gender, 'проиграл', 'проиграла')} ${lost}`,
    kills: ({ heroes, assistants }) => `Убито: героев ${heroes} · помощников ${assistants}`,
    cards: ({ played, left, gender } = {}) =>
      `Карты: ${verbFor(gender, 'разыграл', 'разыграла')} ${played} · в колоде ${left}`,
    cardsSummary: ({ played, discarded, left } = {}) =>
      `Сыграно: ${Number(played) || 0} · Сброшено: ${Number(discarded) || 0} · Осталось в колоде: ${Number(left) || 0}`,
    cardTypes: ({ attack, defense, hybrid, effect } = {}) =>
      `По типам: атаки ${Number(attack) || 0} · защиты ${Number(defense) || 0} · гибриды ${Number(hybrid) || 0} · эффекты ${Number(effect) || 0}`,
    bestCardShort: ({ title, value = 0, kind = 'damage' } = {}) => {
      if (!title) return 'Лучшая карта: —';
      return kind === 'save'
        ? `Лучшая карта: ${title} (спасла от летального удара)`
        : `Лучшая карта: ${title} (${Number(value) || 0} урона)`;
    },
    sectionCombat: () => 'Битва',
    maxAttack: ({ value } = {}) => `Макс. урон за одну атаку: ${Number(value) || 0}`,
    maxStrike: ({ value } = {}) => `Макс. удар: ${Number(value) || 0}`,
    maxReceived: ({ value } = {}) => `Макс. получено: ${Number(value) || 0}`,
    maxBlocked: ({ value } = {}) => `Макс. заблокированный урон: ${Number(value) || 0}`,
    cancelled: ({ effects, cards } = {}) =>
      `Отменено эффектов / карт: ${Number(effects) || 0} / ${Number(cards) || 0}`,
    healed: ({ value } = {}) => `Восстановлено здоровья: ${Number(value) || 0}`,
    sectionDeck: () => 'Колода и карты',
    sectionField: () => 'Поле и статусы',
    sectionAchievements: () => 'Достижения в партии',
    cardBreakdown: ({ attack, defense, hybrid, effect } = {}) =>
      `По типам: атаки ${Number(attack) || 0} · защиты ${Number(defense) || 0} · универсальные ${Number(hybrid) || 0} · уловки (эффекты) ${Number(effect) || 0}`,
    bestCard: ({ title = '—', value = 0, kind = 'damage' } = {}) =>
      kind === 'save'
        ? `Самая результативная карта: ${title} — спасла от летального удара`
        : `Самая результативная карта: ${title} — ${Number(value) || 0} урона`,
    cardsDiscarded: ({ value } = {}) => `Сброшено карт: ${Number(value) || 0}`,
    cardsDrawnExtra: ({ value } = {}) => `Взято карт дополнительно: ${Number(value) || 0}`,
    sectionMovement: () => 'Движение и позиционирование',
    cellsMoved: ({ value } = {}) => `Пройдено клеток: ${Number(value) || 0}`,
    fieldMovement: ({ cells = 0, maneuvers = 0 } = {}) =>
      `Поле: пройдено ${Number(cells) || 0} ${plural(cells, 'клетка', 'клетки', 'клеток')} · перемещений ${Number(maneuvers) || 0}`,
    terrainsVisited: ({ names = [] } = {}) =>
      `Земли: посещено ${names.length ? names.join(', ') : '—'}`,
    statusesSummary: ({
      applied = 0,
      received = 0,
      appliedNames = [],
      receivedNames = [],
      gender,
    } = {}) => {
      const list = names => (names.length ? ` (${names.join(', ')})` : '');
      return `Статусы: наложено ${Number(applied) || 0}${list(appliedNames)} · ${verbFor(gender, 'получил', 'получила')} ${Number(received) || 0}${list(receivedNames)}`;
    },
    achievementsUnavailable: () => 'Особые достижения пока недоступны',
    achievementsNone: () => 'Особых достижений в этой партии нет',
    maneuvers: ({ value } = {}) => `Перемещений (добор + перемещение): ${Number(value) || 0}`,
    exhaustionDamage: ({ value } = {}) =>
      `Урон от истощения: ${Number(value) || 0}`,
    seat: ({ seat }) => (seat == null ? '—' : `Место ${seat}`),
    duration: ({ ms } = {}) => {
      const total = Math.max(0, Math.floor(Number(ms) / 1000) || 0);
      const minutes = Math.floor(total / 60);
      const seconds = total % 60;
      return minutes ? `${minutes} мин ${seconds} сек` : `${seconds} сек`;
    },
    rounds: ({ round } = {}) => {
      const count = Math.max(0, Number(round) || 0);
      return `${count} ${plural(count, 'раунд', 'раунда', 'раундов')}`;
    },
    cells: ({ cells } = {}) => {
      const count = Math.max(0, Number(cells) || 0);
      return `${count} ${plural(count, 'клетка', 'клетки', 'клеток')}`;
    },
    metricDamage: () => 'Урон',
    metricCombats: () => 'Бои',
    metricCards: () => 'Карты',
    compareDamage: () => 'Урон',
    compareCombats: () => 'Выигранные бои',
    compareCards: () => 'Разыгранные карты',
  },
};

export default HINTS;
