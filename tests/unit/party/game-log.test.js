import { describe, expect, it } from 'vitest';
import { runAction } from '#shared/publicApi.js';
import { logPartyTransition } from '../../../server/game-log.js';
import { card, createState, PHASES, player } from '../../fixtures/state.js';

const lineMap = {
  id: 'line',
  nodes: [
    { id: 1, neighbors: [2], terrain: 'ice' },
    { id: 2, neighbors: [1, 3], terrain: 'ice' },
    { id: 3, neighbors: [2], terrain: 'ice' },
  ],
};

const turnState = () => {
  const state = createState({
    phase: PHASES.turn,
    map: lineMap,
    turn: { index: 1, playerId: '0', actedRound: ['0'] },
    _enteredHooks: { gameStart: true, turn: true },
  });
  const alpha = player(state, '0').fighters.find(fighter => fighter.id === 'alpha');
  alpha.currentPosition = 1;
  alpha.attackRange = 2;
  alpha.startHp = 15;
  const pawn = player(state, '0').fighters.find(fighter => fighter.id === 'pawn');
  pawn.currentPosition = null;
  pawn.startHp = 4;
  const beta = player(state, '1').fighters.find(fighter => fighter.id === 'beta');
  beta.currentPosition = 3;
  beta.startHp = 13;
  return state;
};

const play = (current, context, action) => {
  const next = runAction(current, action);
  return logPartyTransition({ current, next, action, context });
};

describe('журнал партии', () => {
  it('пишет раунд и ход один раз, а перемещение — только после закрытия действия', () => {
    let current = turnState();
    let context = null;

    let transition = play(current, context, { type: 'PICK', kind: 'deck', playerId: '0' });
    current = transition.state;
    context = transition.context;
    expect(current.action).toMatchObject({ kind: 'movement' });
    expect(current.log.entries.map(entry => entry.kind)).toEqual(['round', 'turn']);

    transition = play(current, context, {
      type: 'PICK',
      kind: 'cell',
      id: 2,
      fighterId: 'alpha',
      playerId: '0',
    });
    current = transition.state;
    context = transition.context;
    expect(current.log.entries.filter(entry => entry.kind === 'move')).toHaveLength(0);

    transition = play(current, context, { type: 'UI_OK', playerId: '0' });
    current = transition.state;
    const move = current.log.entries.find(entry => entry.kind === 'move');
    expect(move).toMatchObject({ action: 1, playerId: '0', text: '', playerIds: ['0'] });
    expect(move.rows[0].label).toBe('Alpha: ');
    expect(move.rows[0].text).toContain('клетка 1');
    expect(move.rows[0].text).toContain('клетка 2');
    expect(move.rows.some(row => row.text?.includes('взял'))).toBe(true);
  });

  it('повторяет строки боя и приписывает к урону остаток здоровья', () => {
    let current = turnState();
    let context = null;

    let transition = play(current, context, {
      type: 'PICK',
      kind: 'card',
      id: 'atk_0',
      playerId: '0',
    });
    current = transition.state;
    context = transition.context;
    expect(current.action).toMatchObject({ kind: 'attack' });

    transition = play(current, context, {
      type: 'PICK',
      kind: 'fighter',
      id: 'beta',
      playerId: '0',
    });
    current = transition.state;
    context = transition.context;

    transition = play(current, context, {
      type: 'PICK',
      kind: 'card',
      id: 'bdef_0',
      playerId: '1',
    });
    current = transition.state;
    context = transition.context;
    expect(current.log.entries.filter(entry => entry.kind === 'battle')).toHaveLength(0);

    transition = play(current, context, { type: 'UI_CLOSE_BATTLE', playerId: '0' });
    current = transition.state;
    const battle = current.log.entries.find(entry => entry.kind === 'battle');
    expect(battle).toMatchObject({ action: 1, playerId: '0' });
    expect(battle.rows.map(row => row.type)).toEqual([
      'card',
      'card',
      'divider',
      'damage',
    ]);
    expect(battle.rows.at(-1).text).toContain('Beta');
    expect(battle.rows.at(-1).text).toContain('12/13');
  });

  it('повторяет строки боя: статусы, свойства, бонус, урон и лечение', () => {
    const state = turnState();
    const beta = player(state, '1').fighters.find(fighter => fighter.id === 'beta');
    beta.statuses = { blinded: { until: 'turnEnd' } };
    let current = state;
    let context = null;

    let transition = play(current, context, {
      type: 'PICK',
      kind: 'card',
      id: 'atk_0',
      playerId: '0',
    });
    current = transition.state;
    context = transition.context;

    const next = structuredClone(current);
    next.action = null;
    next.combat = null;
    player(next, '1').fighters.find(fighter => fighter.id === 'beta').currentHp = 11;
    next.lastCombat = {
      attackerPlayerId: '0',
      defenderPlayerId: '1',
      attackerFighterId: 'alpha',
      targetFighterId: 'beta',
      attackCard: { title: 'Атака', type: 'attack', value: 5, bonus: 2 },
      defenseCard: { title: 'Защита', type: 'defense', value: 4, bonus: 1 },
      attackValue: 5,
      defenseValue: 3,
      combatDamage: 2,
      defendedWithCard: true,
      turnAttackBonus: 1,
      effects: [
        {
          side: 'attacker',
          moment: 'immediately',
          status: 'applied',
          cardId: 'atk_0',
          ruleOrder: 1,
          text: 'Свойство атаки.',
          hurt: [{ fighterId: 'beta', amount: 1, hp: 12, maxHp: 13 }],
          discarded: [
            { key: 'discard_1', title: 'Сброс', type: 'effect', value: 0, bonus: 1 },
          ],
        },
        {
          side: 'attacker',
          moment: 'duringCombat',
          status: 'skipped',
          cardId: 'atk_0',
          ruleOrder: 2,
          text: 'Не сработавшее свойство.',
        },
        {
          side: 'defender',
          moment: 'afterCombat',
          status: 'applied',
          cardId: 'bdef_0',
          ruleOrder: 1,
          text: 'Свойство защиты.',
          heal: [{ fighterId: 'beta', amount: 1, hp: 11, maxHp: 13 }],
        },
      ],
      health: { beta: { hp: 11, maxHp: 13 } },
    };

    const result = logPartyTransition({ current, next, action: null, context });
    const battle = result.state.log.entries.find(entry => entry.kind === 'battle');
    expect(battle.playerIds).toEqual(expect.arrayContaining(['0', '1']));
    expect(result.state.log.keyEvents.map(event => event.type)).toEqual(
      expect.arrayContaining(['battle', 'heal']),
    );
    expect(battle.rows.map(row => row.type)).toEqual([
      'card',
      'card',
      'hint',
      'hint',
      'hint',
      'hint',
      'hint',
      'divider',
      'damage',
      'heal',
    ]);
    expect(battle.rows[2]).toMatchObject({ icon: 'lucide:eye-off', tone: 'brick' });
    expect(battle.rows[3].text).toContain('Alpha. Свойство атаки.');
    expect(battle.rows[3].result).toContain('в сброс ушла карта');
    expect(battle.rows[3].result).toContain('Beta: урон 1');
    expect(battle.rows[4]).toMatchObject({
      icon: 'lucide:x',
      tone: 'dim',
      text: 'Alpha. Не сработавшее свойство.',
    });
    expect(battle.rows[4].result).toBeUndefined();
    expect(battle.rows[5].text).toContain('следующая атака');
    expect(battle.rows[6].text).toContain('Beta. Свойство защиты.');
    expect(battle.rows[6].result).toContain('Beta: лечение 1');
    expect(battle.rows[8].text).toContain('урон 3');
    expect(battle.rows[8].text).toContain('11/13');
    expect(battle.rows[9].text).toContain('лечение 1');
    expect(battle.rows[9].text).toContain('11/13');
  });

  it('пишет разыгранную эффектную карту и добор без имён карт', () => {
    let current = turnState();
    let context = null;
    const effectCard = {
      id: 'fx',
      instanceId: 'fx_0',
      title: 'Fx',
      type: 'effect',
      value: 0,
      bonus: 0,
      fighter: 'alpha',
      text: 'Возьмите 1 карту.',
      rules: [
        {
          moment: 'effect',
          text: 'Возьмите 1 карту.',
          then: [{ action: 'SET_CARDS', op: 'draw', count: 1 }],
        },
        {
          moment: 'effect',
          text: 'Сбросьте карту.',
          then: [{ action: 'SET_CARDS', op: 'discard', cardIds: ['extra_0'] }],
        },
      ],
    };
    const extra = {
      id: 'extra',
      instanceId: 'extra_0',
      title: 'Extra',
      type: 'attack',
      value: 2,
      bonus: 1,
      fighter: 'alpha',
    };
    player(current, '0').hand = { visibility: [], cards: [effectCard, extra] };

    let transition = play(current, context, {
      type: 'PICK',
      kind: 'card',
      id: 'fx_0',
      playerId: '0',
      reveal: true,
    });
    current = transition.state;
    context = transition.context;
    expect(current.action).toMatchObject({ kind: 'effect' });
    expect(current.log.entries.filter(entry => entry.kind === 'effect')).toHaveLength(0);

    transition = play(current, context, {
      type: 'UI_EFFECT_REVEAL',
      playerId: '0',
      seq: current.effectReveal.seq,
    });
    current = transition.state;
    const effect = current.log.entries.find(entry => entry.kind === 'effect');
    expect(effect).toMatchObject({ action: 1, playerId: '0' });
    expect(effect.text).toContain('Fx');
    expect(effect.rows.some(row => row.text?.includes('взял 1 карту'))).toBe(true);
    expect(effect.rows.some(row => row.text?.includes('Extra'))).toBe(true);
    expect(effect.rows.some(row => row.text?.includes('DeckA'))).toBe(false);
  });

  it('пишет сработавшее умение с результатом и отдельной записью предмета', () => {
    const seedState = turnState();
    let current = seedState;
    let context = null;
    const seeded = logPartyTransition({
      current,
      next: structuredClone(current),
      action: null,
      context,
    });
    current = seeded.state;
    context = seeded.context;

    player(current, '0').skill = {
      id: 'ifrit_skill',
      type: 'skill',
      title: 'Пламя преисподней',
      text: 'Умение',
      rules: [
        { moment: 'turnStart', text: 'Начало' },
        {
          moment: 'picked',
          text: 'Можете убить своего пепельного духа — получите 1 действие.',
          then: [
            { action: 'SET_HEALTH', fighterIds: ['pawn'], delta: -1 },
            { action: 'SET_ACTIONS', delta: 1 },
          ],
        },
      ],
    };
    const next = structuredClone(current);
    const nextPlayer = player(next, '0');
    const pawn = nextPlayer.fighters.find(fighter => fighter.id === 'pawn');
    nextPlayer.fighters = nextPlayer.fighters.filter(fighter => fighter.id !== 'pawn');
    nextPlayer.lost = [
      ...(nextPlayer.lost ?? []),
      { ...pawn, currentHp: 0, currentPosition: null },
    ];
    next.turn.actionsLeft += 1;
    next.turn.actionsTotal += 1;
    next.journal = true;
    next.skillEvents = [
      { playerId: '0', skillId: 'ifrit_skill', moment: 'turnStart', text: 'Начало', ruleIndex: 0 },
      {
        playerId: '0',
        skillId: 'ifrit_skill',
        moment: 'picked',
        text: 'Можете убить своего пепельного духа — получите 1 действие.',
        ruleIndex: 1,
      },
    ];
    next.lastSkill = next.skillEvents[1];

    const transition = logPartyTransition({ current, next, action: null, context });
    const skill = transition.state.log.entries.find(
      entry => entry.kind === 'effect' && entry.icon === 'lucide:wand-sparkles',
    );
    expect(skill).toMatchObject({ action: null, playerId: '0' });
    expect(skill.rows[0]).toMatchObject({ type: 'result' });
    expect(skill.rows[0].text).toContain('Pawn');
    expect(skill.rows[0].text).toContain('+1');
  });

  it('пишет возврат Евы и отдельно расход предмета «Жизнь»', () => {
    const state = turnState();
    const me = player(state, '0');
    const hero = me.fighters.find(fighter => fighter.id === 'alpha');
    hero.name = 'Ева';
    hero.gender = 'female';
    hero.startHp = 9;
    hero.currentHp = 0;
    hero.currentPosition = null;
    me.fighters = me.fighters.filter(fighter => fighter.id !== 'alpha');
    me.lost = [...(me.lost ?? []), hero];
    me.skill = {
      id: 'eva_skill',
      type: 'skill',
      title: 'Девять жизней',
      text: 'Умение',
      rules: [
        {
          moment: 'picked',
          text: 'Верните Еву на поле с 9 здоровья и потратьте «Жизнь».',
          then: [
            { action: 'SET_ITEM', group: 'life', from: 'active', to: 'inactive', count: 1 },
            { action: 'REVIVE_FIGHTER', group: 'eva', cellId: '$picked', hp: 9 },
          ],
        },
      ],
    };
    me.items = [
      {
        id: 'life',
        group: 'life',
        name: 'Жизнь',
        state: 'active',
        states: [
          { id: 'active', label: 'активна', src: 'lucide:heart' },
          { id: 'inactive', label: 'не активна', src: 'lucide:heart', visibility: 'muted' },
        ],
      },
    ];

    const next = structuredClone(state);
    const nextMe = player(next, '0');
    const revived = nextMe.lost.find(fighter => fighter.id === 'alpha');
    nextMe.lost = nextMe.lost.filter(fighter => fighter.id !== 'alpha');
    revived.currentHp = 9;
    revived.currentPosition = 2;
    nextMe.fighters = [...nextMe.fighters, revived];
    nextMe.items[0].state = 'inactive';
    next.journal = true;
    next.skillEvents = [
      {
        playerId: '0',
        skillId: 'eva_skill',
        moment: 'picked',
        text: 'Верните Еву на поле с 9 здоровья и потратьте «Жизнь».',
        ruleIndex: 0,
      },
    ];
    next.lastSkill = next.skillEvents[0];

    const result = logPartyTransition({ current: state, next, action: null, context: null });
    const skill = result.state.log.entries.find(
      entry => entry.kind === 'effect' && entry.icon === 'lucide:wand-sparkles',
    );
    expect(skill.rows[0].text).toContain('Ева возвращена на клетку 2 (Лёд), здоровье 9/9.');
    const item = result.state.log.entries.find(
      entry => entry.kind === 'effect' && entry.icon === 'lucide:heart',
    );
    expect(item).toMatchObject({ action: null, playerId: '0' });
    expect(item.text).toContain('Жизнь');
    expect(item.text).toContain('не активна');
  });

  it('пишет смену лимита руки у противников', () => {
    const state = turnState();
    player(state, '0').skill = {
      id: 'snow-queen_skill',
      type: 'skill',
      title: 'Вечная мерзлота',
      text: 'Умение',
      rules: [
        {
          moment: 'turnEnd',
          text: 'Пока в сбросе 5 и более осколков, лимит руки противников — 5.',
        },
      ],
    };
    player(state, '1').handLimit = 7;
    const next = structuredClone(state);
    player(next, '1').handLimit = 5;
    next.lastSkill = {
      playerId: '0',
      skillId: 'snow-queen_skill',
      moment: 'turnEnd',
      text: 'Пока в сбросе 5 и более осколков, лимит руки противников — 5.',
    };

    const result = logPartyTransition({ current: state, next, action: null, context: null });
    const skill = result.state.log.entries.find(
      entry => entry.kind === 'effect' && entry.icon === 'lucide:wand-sparkles',
    );
    expect(skill.rows[0].text).toContain('лимит руки противников: 7 → 5');
  });

  it('пишет два сработавших умения одного запроса', () => {
    const state = turnState();
    player(state, '0').skill = {
      id: 'skill_a',
      type: 'skill',
      title: 'Умение A',
      text: 'Умение',
      rules: [
        {
          moment: 'turnEnd',
          text: 'A',
          then: [{ action: 'SET_HAND_LIMIT', of: 'enemies', value: 5 }],
        },
      ],
    };
    player(state, '1').skill = {
      id: 'skill_b',
      type: 'skill',
      title: 'Умение B',
      text: 'Умение',
      rules: [
        {
          moment: 'turnEnd',
          text: 'B',
          then: [{ action: 'SET_CARDS', op: 'discard', from: 'deck', count: 1 }],
        },
      ],
    };
    player(state, '1').deck = {
      visibility: [],
      cards: [card({ id: 'top', title: 'Top', type: 'attack', value: 2, bonus: 1 })],
    };
    state.journal = true;
    state.skillEvents = [];

    const next = structuredClone(state);
    player(next, '1').handLimit = 5;
    const top = player(next, '1').deck.cards[0];
    player(next, '1').deck = { visibility: [], cards: [] };
    player(next, '1').discard.cards = [top];
    next.skillEvents = [
      { playerId: '0', skillId: 'skill_a', moment: 'turnEnd', text: 'A', ruleIndex: 0 },
      { playerId: '1', skillId: 'skill_b', moment: 'turnEnd', text: 'B', ruleIndex: 0 },
    ];
    next.lastSkill = next.skillEvents[1];

    const result = logPartyTransition({ current: state, next, action: null, context: null });
    const skills = result.state.log.entries.filter(
      entry => entry.kind === 'effect' && entry.icon === 'lucide:wand-sparkles',
    );
    expect(skills).toHaveLength(2);
    expect(skills.find(entry => entry.playerId === '0').rows[0].text).toContain('лимит руки');
    expect(skills.find(entry => entry.playerId === '1').rows[0].text).toContain('Top');
  });

  it('оставляет запись каждому умению, даже если результат одной категории один на двоих', () => {
    const state = turnState();
    const skill = id => ({
      id,
      type: 'skill',
      title: id,
      text: 'Умение',
      rules: [
        {
          moment: 'turnEnd',
          text: id,
          then: [{ action: 'SET_HEALTH', fighterIds: ['beta'], delta: -2 }],
        },
      ],
    });
    player(state, '0').skill = skill('skill_a');
    player(state, '1').skill = skill('skill_b');
    state.journal = true;
    state.skillEvents = [];

    const next = structuredClone(state);
    player(next, '1').fighters.find(fighter => fighter.id === 'beta').currentHp -= 2;
    next.skillEvents = [
      { playerId: '0', skillId: 'skill_a', moment: 'turnEnd', text: 'skill_a', ruleIndex: 0 },
      { playerId: '1', skillId: 'skill_b', moment: 'turnEnd', text: 'skill_b', ruleIndex: 0 },
    ];
    next.lastSkill = next.skillEvents[1];

    const result = logPartyTransition({ current: state, next, action: null, context: null });
    const skills = result.state.log.entries.filter(
      entry => entry.kind === 'effect' && entry.icon === 'lucide:wand-sparkles',
    );
    expect(skills).toHaveLength(2);
    expect(skills.find(entry => entry.playerId === '0').rows).toEqual([]);
    expect(skills.find(entry => entry.playerId === '1').rows[0].text).toContain('Beta');
  });

  it('копит умения внутри одного действия и пишет оба после его конца', () => {
    const state = turnState();
    player(state, '0').skill = {
      id: 'skill_a',
      type: 'skill',
      title: 'Умение A',
      text: 'Умение',
      rules: [
        {
          moment: 'turnEnd',
          text: 'A',
          then: [{ action: 'SET_HAND_LIMIT', of: 'enemies', value: 5 }],
        },
      ],
    };
    player(state, '1').skill = {
      id: 'skill_b',
      type: 'skill',
      title: 'Умение B',
      text: 'Умение',
      rules: [
        {
          moment: 'turnEnd',
          text: 'B',
          then: [{ action: 'SET_CARDS', op: 'discard', from: 'deck', count: 1 }],
        },
      ],
    };
    player(state, '1').deck = {
      visibility: [],
      cards: [card({ id: 'top', title: 'Top', type: 'attack', value: 2, bonus: 1 })],
    };
    state.journal = true;
    state.skillEvents = [];

    const first = structuredClone(state);
    player(first, '1').handLimit = 5;
    first.action = { playerId: '0', kind: 'attack', number: 1 };
    first.skillEvents = [
      { playerId: '0', skillId: 'skill_a', moment: 'turnEnd', text: 'A', ruleIndex: 0 },
    ];
    first.lastSkill = first.skillEvents[0];
    const opened = logPartyTransition({ current: state, next: first, action: null, context: null });
    expect(
      opened.state.log.entries.filter(
        entry => entry.kind === 'effect' && entry.icon === 'lucide:wand-sparkles',
      ),
    ).toHaveLength(0);

    const second = structuredClone(opened.state);
    second.action = null;
    const top = player(second, '1').deck.cards[0];
    player(second, '1').deck = { visibility: [], cards: [] };
    player(second, '1').discard.cards = [top];
    second.skillEvents = [
      { playerId: '1', skillId: 'skill_b', moment: 'turnEnd', text: 'B', ruleIndex: 0 },
    ];
    second.lastSkill = second.skillEvents[0];
    const closed = logPartyTransition({
      current: opened.state,
      next: second,
      action: null,
      context: opened.context,
    });
    const skills = closed.state.log.entries.filter(
      entry => entry.kind === 'effect' && entry.icon === 'lucide:wand-sparkles',
    );
    expect(skills).toHaveLength(2);
    expect(skills.find(entry => entry.playerId === '1').rows[0].text).toContain('Top');
  });

  it('пишет умение, когда оно проявилось только сменой предмета', () => {
    const state = turnState();
    const me = player(state, '0');
    me.skill = {
      id: 'anubis_skill',
      type: 'skill',
      title: 'Суд Осириса',
      text: 'Умение',
      rules: [
        {
          moment: 'turnStart',
          text: 'Если Амат мертва, «Пелена» рвётся навсегда.',
        },
      ],
    };
    me.items = [
      {
        id: 'shroud',
        group: 'shroud',
        name: 'Пелена',
        state: 'active',
        states: [
          { id: 'active', label: 'активна', src: 'lucide:wind' },
          { id: 'inactive', label: 'не активна', src: 'lucide:wind', visibility: 'muted' },
        ],
      },
    ];
    const next = structuredClone(state);
    player(next, '0').items[0].state = 'inactive';
    next.lastSkill = {
      playerId: '0',
      skillId: 'anubis_skill',
      moment: 'turnStart',
      text: 'Если Амат мертва, «Пелена» рвётся навсегда.',
    };

    const result = logPartyTransition({ current: state, next, action: null, context: null });
    const skill = result.state.log.entries.find(
      entry => entry.kind === 'effect' && entry.icon === 'lucide:wand-sparkles',
    );
    expect(skill).toMatchObject({ action: null, playerId: '0', rows: [] });
    expect(
      result.state.log.entries.some(
        entry => entry.kind === 'effect' && entry.icon === 'lucide:wind',
      ),
    ).toBe(true);
  });

  it('пишет изменение состояния предмета и его собственную иконку', () => {
    const state = turnState();
    const item = {
      id: 'life',
      group: 'life',
      name: 'Жизнь',
      state: 'active',
      states: [
        { id: 'active', label: 'активна', src: 'lucide:heart' },
        { id: 'inactive', label: 'не активна', src: 'lucide:heart', visibility: 'muted' },
      ],
    };
    player(state, '0').items = [structuredClone(item)];
    const next = structuredClone(state);
    player(next, '0').items[0].state = 'inactive';

    const transition = logPartyTransition({ current: state, next, action: null, context: null });
    const change = transition.state.log.entries.find(
      entry => entry.kind === 'effect' && entry.icon === 'lucide:heart',
    );
    expect(change).toMatchObject({ action: null, playerId: '0' });
    expect(change.text).toContain('Жизнь');
    expect(change.text).toContain('активна');
    expect(change.text).toContain('не активна');
  });

  it('называет убийцу и жертву первой смерти', () => {
    const current = turnState();
    const next = structuredClone(current);
    const victimPlayer = player(next, '1');
    const victim = victimPlayer.fighters.find(fighter => fighter.id === 'beta');
    victimPlayer.fighters = victimPlayer.fighters.filter(fighter => fighter.id !== 'beta');
    victimPlayer.lost = [
      ...(victimPlayer.lost ?? []),
      {
        ...victim,
        currentHp: 0,
        diedBy: '0',
        diedByFighter: { id: 'alpha', name: 'Alpha', type: 'hero', plural: false },
      },
    ];

    const result = logPartyTransition({ current, next, action: null, context: null });
    const event = result.state.log.keyEvents.find(entry => entry.type === 'kill');
    expect(event.text).toContain('Alpha');
    expect(event.text).toContain('Beta');
    expect(event.text.indexOf('Alpha')).toBeLessThan(event.text.indexOf('Beta'));
  });

  it('называет источник и цель первого статуса', () => {
    const current = turnState();
    const next = structuredClone(current);
    player(next, '0').statusesApplied = { frozen: 1 };
    player(next, '1').fighters.find(fighter => fighter.id === 'beta').statuses = {
      frozen: { until: 'turnEnd' },
    };

    const result = logPartyTransition({ current, next, action: null, context: null });
    const event = result.state.log.keyEvents.find(entry => entry.type === 'status');
    expect(event.text).toContain('Alpha');
    expect(event.text).toContain('Beta');
    expect(event.text.indexOf('Alpha')).toBeLessThan(event.text.indexOf('Beta'));
  });
});
