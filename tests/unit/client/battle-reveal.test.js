// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick } from 'vue';
import { TIMEOUTS } from '#shared/constants/tuning.js';

/**
 * Новый показ битвы без старого окна: после боя карты вскрываются, сработавшие строки
 * идут в подсказки, значения меняются по шагам, урон считается по всем, а закрытие
 * зависит от настройки «Ручное завершение битвы».
 */
const shared = vi.hoisted(() => ({ session: null, settings: null }));

vi.mock('~/composables/game/useGameSession.js', async () => {
  const { ref } = await import('vue');
  const session = {
    combat: ref(null),
    lastCombat: ref(null),
    awaitingBattleClose: ref(null),
    players: ref([]),
    targeting: ref(null),
    movement: ref(null),
    onCloseBattle: vi.fn(async () => {
      session.awaitingBattleClose.value = null;
    }),
    finishBattleReveal: vi.fn(),
    nextBattleStep: vi.fn(),
    choiceEntries: ref([]),
    choiceCards: ref([]),
    choiceCount: ref(1),
    choicePicked: ref([]),
    choiceRequired: ref(false),
    pending: ref(false),
    onChoiceClick: vi.fn(),
    onFinishAction: vi.fn(),
  };
  shared.session = session;
  return { useGameSession: () => session };
});

vi.mock('~/composables/settings/useSettings.js', async () => {
  const { ref } = await import('vue');
  const battleManualFinish = ref(true);
  const settings = { duration: () => 0, battleManualFinish };
  shared.settings = settings;
  return { useSettings: () => settings };
});

vi.mock('~/composables/api/statuses.js', () => ({
  useStatuses: () => ({ statusOf: () => null }),
}));

vi.mock('~/composables/api/heroes.js', () => ({
  useHeroArt: () => ({
    nameOf: id => ({ eva: 'Ева', anubis: 'Анубис', dorothy: 'Дороти' })[id] ?? null,
  }),
}));

vi.mock('~/composables/battle/useBattleView.js', () => ({
  battleSides: combat =>
    combat
      ? [
          {
            side: 'attacker',
            printed: Number(combat.attackCard?.value) || 0,
            card: combat.attackCard ?? null,
          },
          {
            side: 'defender',
            printed: Number(combat.defenseCard?.value) || 0,
            card: combat.defenseCard ?? null,
          },
        ]
      : [],
  battleSteps: combat => combat?.__steps ?? [],
}));

const { useBattleReveal } =
  await import('../../../app/composables/battle/useBattleReveal.js');
const { registerBattleDismiss, setBattleResultShown } =
  await import('../../../app/composables/battle/useBattleGate.js');
const { setBattleRevealActive, setBattleRevealHints, setBattleFinishReady } =
  await import('../../../app/composables/battle/useBattleRevealGate.js');

const players = () => [
  {
    id: 'human',
    control: 'human',
    heroId: 'eva',
    fighters: [
      { id: 'a1', name: 'Амат' },
      { id: 'bystander', name: 'Сосед' },
    ],
    lost: [],
  },
  {
    id: 'ai',
    control: 'ai',
    heroId: 'anubis',
    fighters: [{ id: 'other', name: 'Запасной' }],
    lost: [],
  },
];

const liveCombat = () => ({
  stage: 'defense',
  attackerPlayerId: 'human',
  defenderPlayerId: 'ai',
  attackerFighterId: 'a1',
  targetFighterId: 'other',
  attackCard: { id: 'atk', value: 3 },
  defenseCard: null,
  attackValue: 3,
  defenseValue: 0,
  effects: [],
});

const finishedCombat = () => ({
  ...liveCombat(),
  stage: 'close',
  attackCard: { id: 'atk', value: 3 },
  defenseCard: { id: 'def', value: 2 },
  attackValue: 7,
  defenseValue: 2,
  combatDamage: 3,
  __steps: [
    {
      order: 0,
      side: 'attacker',
      moment: 'status',
      status: 'status',
      property: 'Ослепление',
      statusIcon: 'lucide:eye-off',
      statusTone: 'text-brick',
      valueKind: 'status',
      valueSide: 'attacker',
      valueDelta: -1,
    },
    {
      order: 1,
      side: 'attacker',
      moment: 'duringCombat',
      status: 'applied',
      rawKey: 'step-1',
      property: 'Свойство',
      statusIcon: 'lucide:check',
      statusTone: 'text-success',
      attackValue: 7,
      defenseValue: 2,
      hurt: [{ fighterId: 'bystander', amount: 5, name: 'Сосед' }],
      heal: [],
      resultParts: [
        {
          before: 'Раскрыта карта «',
          card: { name: 'Карта', text: 'Описание карты', options: [] },
          after: '» · атака · значение 1 · бонус 2',
        },
      ],
    },
    {
      order: 2,
      side: 'defender',
      moment: 'duringCombat',
      status: 'skipped',
      property: 'Не сработало',
    },
  ],
});

const botsTable = (humans = 1) => {
  const [human, ai] = players();
  return [
    ...Array.from({ length: humans }, (_, index) => ({
      ...human,
      id: `human_${index + 1}`,
      name: `Человек ${index + 1}`,
    })),
    { ...ai, id: 'ai', name: 'Бот 1', fighters: [{ id: 'other', name: 'Запасной' }] },
    { ...ai, id: 'ai_2', name: 'Бот 2', fighters: [{ id: 'other_2', name: 'Второй' }] },
  ];
};

const botCombat = () => ({
  ...finishedCombat(),
  attackerPlayerId: 'ai',
  defenderPlayerId: 'ai_2',
  attackerFighterId: 'other',
  targetFighterId: 'other_2',
});

const settle = async () => {
  for (let step = 0; step < 30; step += 1) {
    await nextTick();
    await vi.advanceTimersByTimeAsync(1);
  }
};

let scope = null;

const startBattle = async (finish = finishedCombat(), seats = players()) => {
  scope = effectScope();
  const reveal = scope.run(() => useBattleReveal());
  shared.session.players.value = seats;
  shared.session.combat.value = liveCombat();
  await nextTick();
  shared.session.combat.value = null;
  shared.session.lastCombat.value = finish;
  shared.session.awaitingBattleClose.value = {
    playerId: finish.attackerPlayerId ?? 'human',
    attackerPlayerId: finish.attackerPlayerId,
    defenderPlayerId: finish.defenderPlayerId,
  };
  await nextTick();
  await settle();
  return { reveal };
};

beforeEach(() => {
  vi.useFakeTimers();
  setBattleResultShown(false);
  setBattleRevealActive(false);
  setBattleRevealHints(false);
  setBattleFinishReady(false);
  shared.session.combat.value = null;
  shared.session.lastCombat.value = null;
  shared.session.awaitingBattleClose.value = null;
  shared.session.players.value = [];
  shared.session.targeting.value = null;
  shared.session.movement.value = null;
  shared.session.onCloseBattle.mockClear();
  shared.session.finishBattleReveal.mockReset();
  shared.session.nextBattleStep.mockReset();
  shared.session.choiceEntries.value = [];
  shared.session.choiceCards.value = [];
  shared.session.choiceCount.value = 1;
  shared.session.choicePicked.value = [];
  shared.session.choiceRequired.value = false;
  shared.session.pending.value = false;
  shared.session.onChoiceClick.mockClear();
  shared.session.onFinishAction.mockClear();
  shared.settings.battleManualFinish.value = true;
});

afterEach(() => {
  scope?.stop();
  scope = null;
  registerBattleDismiss(null);
  vi.useRealTimers();
});

describe('показ битвы', () => {
  it('вскрывает карты, пишет сработавшие строки и урон всех задетых', async () => {
    const { reveal } = await startBattle();

    expect(reveal.visible.value).toBe(true);
    expect(reveal.cardsParked.value).toBe(true);
    expect(reveal.attackVisible.value).toBe(true);
    expect(reveal.defenseVisible.value).toBe(true);
    expect(reveal.facesShown.value).toBe(true);
    expect(reveal.hintLines.value.map(line => line.text)).toEqual([
      'Ослепление',
      'Ева. Свойство',
      'Сосед: урон 5',
      'Запасной: урон 3',
    ]);
    expect(
      reveal.hintLines.value.find(line => line.text === 'Ева. Свойство').resultParts[0].card.name,
    ).toBe('Карта');
    expect(
      reveal.hintLines.value.filter(line => line.damage).map(line => line.noIcon),
    ).toEqual([true, true]);
    expect(reveal.values.value).toEqual({ attack: 7, defense: 2 });
    expect(reveal.valueChanged.value).toEqual({ attack: true, defense: false });
    expect(reveal.finishReady.value).toBe(true);
  });

  it('итоговые строки урона и лечения показывают остаток здоровья бойца', async () => {
    const finish = finishedCombat();
    finish.__steps[1].heal = [{ fighterId: 'other', amount: 1, name: 'Запасной' }];
    finish.health = {
      bystander: { hp: 5, maxHp: 10 },
      other: { hp: 8, maxHp: 9 },
    };

    const { reveal } = await startBattle(finish);

    expect(reveal.hintLines.value.map(line => line.text)).toContain(
      'Сосед: урон 5 (осталось 5/10)',
    );
    expect(reveal.hintLines.value.map(line => line.text)).toContain(
      'Запасной: урон 3 (осталось 8/9)',
    );
    expect(reveal.hintLines.value.map(line => line.text)).toContain(
      'Запасной: лечение 1 (стало 8/9)',
    );
  });

  it('пока выбирают цель, бой не показывается; карта защиты сразу со своим значением', async () => {
    scope = effectScope();
    const reveal = scope.run(() => useBattleReveal());
    shared.session.players.value = players();
    shared.session.combat.value = {
      ...liveCombat(),
      stage: 'target',
      defenderPlayerId: null,
      targetFighterId: null,
      defenseCard: null,
      defenseValue: null,
    };
    await nextTick();

    expect(reveal.visible.value).toBe(false);

    shared.session.combat.value = {
      ...liveCombat(),
      stage: 'defense',
      defenseCard: { id: 'def', value: 2 },
      defenseValue: 2,
    };
    await nextTick();

    expect(reveal.visible.value).toBe(true);
    expect(reveal.values.value).toEqual({ attack: 3, defense: 2 });
  });

  it('скрытая карта оппонента получает значение сразу при вскрытии', async () => {
    scope = effectScope();
    const reveal = scope.run(() => useBattleReveal());
    shared.session.players.value = players();
    shared.session.combat.value = {
      ...liveCombat(),
      stage: 'defense',
      attackerPlayerId: 'ai',
      defenderPlayerId: 'human',
      attackCard: null,
      attackValue: null,
      defenseCard: null,
      defenseValue: null,
    };
    await nextTick();

    expect(reveal.visible.value).toBe(true);
    expect(reveal.values.value).toEqual({ attack: 0, defense: 0 });

    shared.session.combat.value = {
      ...liveCombat(),
      stage: 'reveal',
      attackCard: { id: 'atk', value: 3 },
      defenseCard: { id: 'def', value: 2 },
      attackValue: 3,
      defenseValue: 2,
      defendedWithCard: true,
    };
    await nextTick();

    expect(reveal.values.value).toEqual({ attack: 3, defense: 2 });
  });

  it('в автоматическом режиме закрывает бой по таймеру после результата', async () => {
    shared.settings.battleManualFinish.value = false;
    const { reveal } = await startBattle();

    expect(reveal.finishReady.value).toBe(false);
    expect(reveal.hintLines.value.at(-1).text).toBe('Запасной: урон 3');
    await vi.advanceTimersByTimeAsync(TIMEOUTS.battleResultAutoClose);

    expect(shared.session.onCloseBattle).toHaveBeenCalledTimes(1);
    expect(reveal.visible.value).toBe(false);
  });

  it('в командной игре с несколькими человеческими местами ждёт кнопку', async () => {
    const [human, ai] = players();
    const seats = [
      human,
      ai,
      { ...human, id: 'human_2', control: 'human' },
      { ...ai, id: 'ai_2', control: 'ai' },
    ];
    const { reveal } = await startBattle(finishedCombat(), seats);

    expect(reveal.finishReady.value).toBe(true);
    expect(shared.session.onCloseBattle).not.toHaveBeenCalled();
  });

  it('против себя самой, когда все места человеческие, тоже ждёт кнопку', async () => {
    const seats = players().map(player => ({ ...player, control: 'human' }));
    const { reveal } = await startBattle(finishedCombat(), seats);

    expect(reveal.finishReady.value).toBe(true);
    expect(shared.session.onCloseBattle).not.toHaveBeenCalled();
  });

  it('один человек и бой двух ботов: ручное завершение всё равно ждёт человека', async () => {
    const { reveal } = await startBattle(botCombat(), botsTable(1));

    expect(reveal.finishReady.value).toBe(true);
    expect(shared.session.onCloseBattle).not.toHaveBeenCalled();
  });

  it('несколько людей и бой двух ботов: без закрывающего — автозакрытие', async () => {
    const { reveal } = await startBattle(botCombat(), botsTable(2));

    expect(reveal.finishReady.value).toBe(false);
    await vi.advanceTimersByTimeAsync(TIMEOUTS.battleResultAutoClose);
    expect(shared.session.onCloseBattle).toHaveBeenCalledTimes(1);
    expect(shared.session.onCloseBattle).toHaveBeenCalledWith('ai');
    expect(reveal.visible.value).toBe(false);
  });

  it('режим по шагам: строка свойства показывается раньше его срабатывания', async () => {
    scope = effectScope();
    const reveal = scope.run(() => useBattleReveal());
    shared.session.players.value = players();
    shared.session.combat.value = liveCombat();
    await nextTick();

    expect(reveal.attackVisible.value).toBe(true);

    shared.session.finishBattleReveal.mockImplementation(async () => {
      const combat = shared.session.combat.value;
      delete combat.awaitingReveal;
      combat.awaitingStep = {
        key: 'step-1',
        side: 'attacker',
        moment: 'duringCombat',
        text: 'Свойство',
      };
    });
    let linesWhenStepSent = [];
    shared.session.nextBattleStep.mockImplementation(async () => {
      linesWhenStepSent = reveal.hintLines.value.map(line => line.text);
      shared.session.combat.value = null;
      shared.session.lastCombat.value = finishedCombat();
      shared.session.awaitingBattleClose.value = { playerId: 'human' };
    });

    shared.session.combat.value = {
      ...liveCombat(),
      stage: 'reveal',
      defenseCard: { id: 'def', value: 2 },
      defenseValue: 2,
      defendedWithCard: true,
      revealMode: true,
      awaitingReveal: true,
      __steps: finishedCombat().__steps,
    };
    await nextTick();
    await settle();

    expect(shared.session.finishBattleReveal).toHaveBeenCalledTimes(1);
    expect(shared.session.nextBattleStep).toHaveBeenCalledTimes(1);
    expect(reveal.cardsParked.value).toBe(true);
    expect(linesWhenStepSent).toContain('Ева. Свойство');
    expect(reveal.hintLines.value.map(line => line.text)).toEqual([
      'Ослепление',
      'Ева. Свойство',
      'Сосед: урон 5',
      'Запасной: урон 3',
    ]);
    expect(
      reveal.hintLines.value.find(line => line.text === 'Ева. Свойство').resultParts[0].card.name,
    ).toBe('Карта');
    expect(
      reveal.hintLines.value.filter(line => line.damage).map(line => line.noIcon),
    ).toEqual([true, true]);
    expect(reveal.values.value).toEqual({ attack: 7, defense: 2 });
    expect(reveal.valueChanged.value).toEqual({ attack: true, defense: false });
    expect(reveal.finishReady.value).toBe(true);
  });

  it('варианты свойства отдаются в окно подсказок, карты — нет', () => {
    shared.session.choiceEntries.value = [
      { optionId: 'heal', title: 'Восстановите Дороти 2 здоровья.' },
      { optionId: 'card-1', title: 'Карта', zone: 'hand' },
    ];
    shared.session.choiceCards.value = [{ optionId: 'card-1', title: 'Карта', zone: 'hand' }];
    scope = effectScope();
    const reveal = scope.run(() => useBattleReveal());

    expect(reveal.hintOptions.value).toEqual([
      { id: 'heal', text: 'Восстановите Дороти 2 здоровья.', disabled: false },
    ]);
  });

  it('выбор свойства печатает строку «Выбрано свойство» с выбранным вариантом', async () => {
    const finish = {
      ...finishedCombat(),
      combatDamage: 0,
      __steps: [
        {
          side: 'attacker',
          moment: 'afterCombat',
          status: 'applied',
          rawKey: 'option-1',
          property: 'Выберите одно свойство',
          picked: ['Восстановите Дороти 2 здоровья.'],
          statusIcon: 'lucide:check',
          statusTone: 'text-success',
          resultParts: [{ text: 'выбрано «Восстановите Дороти 2 здоровья.»' }],
        },
      ],
    };
    const { reveal } = await startBattle(finish);

    expect(reveal.hintLines.value.map(line => line.text)).toEqual([
      'Ева. Выберите одно свойство',
      'Ева. Выбрано свойство — Восстановите Дороти 2 здоровья.',
    ]);
    expect(reveal.hintLines.value[0].resultParts).toEqual([]);
  });

  it('без карты защиты вскрывает одну атаку и не печатает пустой урон', async () => {
    const finish = {
      ...finishedCombat(),
      defenseCard: null,
      defenseValue: 0,
      combatDamage: 0,
      __steps: [],
    };
    const { reveal } = await startBattle(finish);

    expect(reveal.defenseVisible.value).toBe(false);
    expect(reveal.attackVisible.value).toBe(true);
    expect(reveal.facesShown.value).toBe(true);
    expect(reveal.hintLines.value).toEqual([]);
    expect(reveal.finishReady.value).toBe(true);
  });
});
