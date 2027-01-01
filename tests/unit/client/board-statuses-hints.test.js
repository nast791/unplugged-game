import { describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';

vi.mock('~/composables/api/terrains.js', () => ({
  useTerrains: () => ({ nameOf: id => String(id) }),
}));

vi.mock('~/composables/api/statuses.js', () => ({
  useStatuses: () => ({
    statusOf: id =>
      id === 'frozen'
        ? { id, title: 'Заморозка', text: 'Не может двигаться', art: 'frozen.webp' }
        : null,
  }),
}));

const { useBoardHints } = await import('../../../app/composables/board/useBoardHints.js');
const { useBoardHighlights } = await import(
  '../../../app/composables/board/useBoardHighlights.js'
);
const { useBoardMap } = await import('../../../app/composables/board/useBoardMap.js');
const { statusRevealPlan, useBoardStatuses } = await import(
  '../../../app/composables/board/useBoardStatuses.js'
);

const token = {
  fighter: { id: 'alpha', name: 'Альфа', currentHp: 5, startHp: 10, attackRange: 1, move: 2 },
};

describe('подсказка бойца и плашки статусов на доске', () => {
  it('подсказка бойца перечисляет только названия действующих статусов', () => {
    const hints = useBoardHints({
      statusBadgesOf: () => [{ title: 'Заморозка', text: 'Не может двигаться' }],
    });
    hints.hoverFighter(token);

    expect(hints.tipOf.value).toContain('Альфа');
    expect(hints.tipOf.value).toContain('Заморозка');
    expect(hints.tipOf.value).not.toContain('Не может двигаться');
  });

  it('подсказка берёт текущую фишку по id — статус, наложенный после наведения, виден', () => {
    const live = { fighter: { ...token.fighter }, x: 1, y: 2 };
    const hints = useBoardHints({
      statusBadgesOf: current =>
        current === live ? [{ title: 'Заморозка', text: 'Не может двигаться' }] : [],
      fighterOf: () => live,
    });
    hints.hoverFighter(token);

    expect(hints.tipOf.value).toContain('Заморозка');
  });

  it('у выбранного и доступного для выбора бойца плашки статусов скрыты, у стоящего — на месте', () => {
    const board = {
      radius: ref(72),
      fighterStatusBadges: () => [
        {
          id: 'frozen',
          title: 'Заморозка',
          text: 'Не может двигаться',
          anchor: { x: 0, y: 0, size: 10, outer: 7 },
        },
      ],
    };
    const tokens = ref([
      {
        key: 'selected',
        token: { fighter: {}, x: 0, y: 0 },
        position: [0, 0, 0],
        selected: true,
      },
      {
        key: 'available',
        token: { fighter: {}, x: 0, y: 0 },
        position: [0, 0, 0],
        selected: false,
        selectable: true,
      },
      {
        key: 'picked',
        token: { fighter: {}, x: 0, y: 0 },
        position: [0, 0, 0],
        selected: false,
        picked: true,
      },
      {
        key: 'resting',
        token: { fighter: {}, x: 0, y: 0 },
        position: [0, 0, 0],
        selected: false,
      },
    ]);
    const { statusItems } = useBoardStatuses({ board, tokens });

    expect(statusItems.value.map(item => item.key)).toEqual(['resting-frozen']);
  });

  it('плашки статусов скрыты, пока фишка не приземлилась', () => {
    const board = {
      radius: ref(72),
      fighterStatusBadges: () => [
        {
          id: 'frozen',
          title: 'Заморозка',
          text: 'Не может двигаться',
          anchor: { x: 0, y: 0, size: 10, outer: 7 },
        },
      ],
    };
    const tokens = ref([
      {
        key: 'B-alpha',
        token: { fighter: {}, x: 0, y: 0 },
        position: [0, 0, 0],
        selected: false,
      },
    ]);
    const detailsHidden = ref(new Set(['B-alpha']));
    const { visibleStatusItems } = useBoardStatuses({ board, tokens, detailsHidden });

    expect(visibleStatusItems.value).toEqual([]);

    detailsHidden.value = new Set();
    expect(visibleStatusItems.value.map(item => item.key)).toEqual(['B-alpha-frozen']);
  });

  it('статус на клетке маршрута всплывает, когда идущий дошёл до неё', () => {
    const plan = statusRevealPlan({
      statusAdds: [
        { playerId: 'B', fighterId: 'alpha', statuses: ['blinded'] },
        { playerId: 'B', fighterId: 'beta', statuses: ['blinded'] },
      ],
      paths: { mover: ['1', '2', '3', '4'] },
      cellOf: add => (add.fighterId === 'alpha' ? '3' : '4'),
      tokenMove: 300,
    });

    expect(plan).toEqual([
      { key: 'B-alpha-blinded', delay: 600 },
      { key: 'B-beta-blinded', delay: 900 },
    ]);
  });

  it('клетка старта маршрута статус не всплывает: на неё не наступали', () => {
    expect(
      statusRevealPlan({
        statusAdds: [{ playerId: 'B', fighterId: 'alpha', statuses: ['blinded'] }],
        paths: { mover: ['1', '2'] },
        cellOf: () => '1',
        tokenMove: 300,
      }),
    ).toEqual([]);
  });

  it('токен статуса чужого шага скрыт до прихода и появляется после отрезка пути', () => {
    vi.useFakeTimers();
    const scope = effectScope();
    try {
      const piece = {
        key: 'B-alpha',
        token: {
          playerId: 'B',
          fighter: { id: 'alpha', currentPosition: '3' },
          x: 0,
          y: 0,
        },
        position: [0, 0, 0],
      };
      const board = {
        radius: ref(72),
        viewerId: ref('B'),
        movementReplay: ref({
          id: '1',
          playerId: 'A',
          paths: { eva: ['1', '2', '3'] },
          statusAdds: [{ playerId: 'B', fighterId: 'alpha', statuses: ['frozen'] }],
        }),
        fighterStatusBadges: () => [
          {
            id: 'frozen',
            title: 'Заморозка',
            text: 'Не может двигаться',
            anchor: { x: 0, y: 0, size: 10, outer: 7 },
          },
        ],
      };
      const tokens = ref([piece]);
      const statuses = scope.run(() => useBoardStatuses({ board, tokens }));

      expect(statuses.statusItems.value.map(item => item.key)).toEqual(['B-alpha-frozen']);
      expect(statuses.visibleStatusItems.value).toEqual([]);

      vi.advanceTimersByTime(10000);

      expect(statuses.visibleStatusItems.value.map(item => item.key)).toEqual(['B-alpha-frozen']);
    } finally {
      scope.stop();
      vi.useRealTimers();
    }
  });

  it('свой шаг скрывает статус до приземления и показывает его после', () => {
    vi.useFakeTimers();
    const scope = effectScope();
    try {
      const piece = {
        key: 'B-alpha',
        token: { playerId: 'B', fighter: { id: 'alpha' }, x: 0, y: 0 },
        position: [0, 0, 0],
      };
      const board = {
        radius: ref(72),
        viewerId: ref('B'),
        movementReplay: ref(null),
        stepStatusReveal: ref(null),
        fighterStatusBadges: () => [
          {
            id: 'frozen',
            title: 'Заморозка',
            text: 'Не может двигаться',
            anchor: { x: 0, y: 0, size: 10, outer: 7 },
          },
        ],
      };
      const statuses = scope.run(() =>
        useBoardStatuses({ board, tokens: ref([piece]) }),
      );

      expect(statuses.visibleStatusItems.value.map(item => item.key)).toEqual([
        'B-alpha-frozen',
      ]);

      board.stepStatusReveal.value = {
        id: '1',
        adds: [{ playerId: 'B', fighterId: 'alpha', statuses: ['frozen'] }],
      };

      expect(statuses.visibleStatusItems.value).toEqual([]);

      vi.advanceTimersByTime(10000);

      expect(statuses.visibleStatusItems.value.map(item => item.key)).toEqual([
        'B-alpha-frozen',
      ]);
    } finally {
      scope.stop();
      vi.useRealTimers();
    }
  });

  it('пока карта эффекта на экране, выбранный и кандидат не теряют своё состояние', () => {
    const source = {
      highlightedCellIds: ref([]),
      placementCells: ref([]),
      highlightedFighterIds: ref(['beta']),
      pickedFighterIds: ref(['beta']),
      selectedFighterId: ref('beta'),
      battleRoles: ref({}),
      pickFighters: ref(true),
      pickComplete: ref(false),
      highlightsHidden: ref(true),
    };
    const highlights = useBoardHighlights(source);
    const fighter = { fighter: { id: 'beta' } };

    expect(highlights.isSelectedFighter(fighter)).toBe(true);
    expect(highlights.isPickedFighter(fighter)).toBe(true);
    expect(highlights.isSelectableFighter(fighter)).toBe(true);
    expect(highlights.isCandidateFighter(fighter)).toBe(true);
  });

  it('кандидат выбора доступен для выбора, отмеченный — выбран; роли и полный набор учитываются', () => {
    const source = {
      highlightedCellIds: ref([]),
      placementCells: ref([]),
      highlightedFighterIds: ref(['beta']),
      framedFighterIds: ref([]),
      pickedFighterIds: ref([]),
      selectedFighterId: ref(null),
      battleRoles: ref({}),
      phase: ref('choose'),
      pickFighters: ref(true),
      pickComplete: ref(false),
      skillWindow: ref(false),
      movementOpen: ref(false),
      players: ref([]),
    };
    const highlights = useBoardHighlights(source);
    const fighter = { fighter: { id: 'beta' } };
    const other = { fighter: { id: 'gamma' } };

    expect(highlights.isSelectableFighter(fighter)).toBe(true);
    expect(highlights.isCandidateFighter(fighter)).toBe(true);
    expect(highlights.isPickedFighter(fighter)).toBe(false);
    expect(highlights.isCandidateFighter(other)).toBe(false);

    source.battleRoles.value = { attackerFighterId: 'beta', defenderFighterId: 'gamma' };
    expect(highlights.fighterRole(fighter)).toBe('attacker');
    expect(highlights.fighterRole(other)).toBe('defender');

    source.pickedFighterIds.value = ['beta'];
    expect(highlights.isPickedFighter(fighter)).toBe(true);

    source.highlightedFighterIds.value = ['beta', 'gamma'];
    source.pickComplete.value = true;
    expect(highlights.isSelectableFighter(fighter)).toBe(true);
    expect(highlights.isSelectableFighter(other)).toBe(false);
    // роль скрывается, пока боец — кандидат, даже если его стрелка уже скрыта полным набором
    expect(highlights.isCandidateFighter(other)).toBe(true);

    source.pickedFighterIds.value = [];
    source.pickComplete.value = false;
    expect(highlights.isSelectableFighter(other)).toBe(true);
  });

  it('активный ходящий боец стоит по центру клетки — над фишкой, которая на ней стоит', () => {
    const cell = { id: 1, x: 10, y: 20, neighbors: [] };
    const source = {
      map: ref({ settings: { nodeSize: 72 }, nodes: [cell] }),
      players: ref([
        {
          id: 'A',
          color: '#fff',
          placementReady: true,
          fighters: [{ id: 'a', currentPosition: 1 }],
        },
        {
          id: 'B',
          color: '#000',
          placementReady: true,
          fighters: [{ id: 'b', currentPosition: 1 }],
        },
      ]),
      viewerId: ref('A'),
      movingFighterIds: ref(['a']),
      selectedFighterId: ref('a'),
    };
    const { placedFighters } = useBoardMap(source);

    const mover = placedFighters.value.find(token => token.fighter.id === 'a');
    const resting = placedFighters.value.find(token => token.fighter.id === 'b');
    expect([mover.x, mover.y]).toEqual([10, 20]);
    expect([resting.x, resting.y]).toEqual([10, 20]);
  });
});
