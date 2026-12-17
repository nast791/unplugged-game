import { describe, expect, it } from 'vitest';
import { adaptPartyView } from '../../../app/composables/game/useGameView.js';
import { createGame } from '../../../server/create.js';
import { view } from '../../../server/party.js';

/** Дуэль на настоящем сервере: проекция `view()` — ровно то, что приходит клиенту. */
const duel = () =>
  createGame(
    {
      mapId: 'generated',
      mode: 'hotseat',
      heroes: [
        { heroId: 'medusa', team: 'A', order: 1, control: 'human' },
        { heroId: 'dorothy', team: 'B', order: 2, control: 'human' },
      ],
    },
    { testId: 'adapt_view', testSeed: 7 },
  );

describe('adaptPartyView: проекция сервера → view клиента', () => {
  it('хук становится phase, объект turn — числами, из зон остаются рука, сброс и число карт в колоде', () => {
    const state = duel();
    const [first, second] = state.players;
    const raw = view(state, first.id);
    const adapted = adaptPartyView(raw);

    expect(adapted.phase).toBe(raw.hook);
    expect(adapted.currentPlayer).toBe(raw.turn.playerId);
    expect(adapted.turn).toBe(raw.turn.index);
    expect(adapted.actionsLeft).toBe(raw.turn.actionsLeft);
    // счётчик карточки — числа движка: «осталось/всего» хода и выданный в этом ходу запас
    expect(adapted.actionsTotal).toBe(raw.turn.actionsTotal);
    expect(adapted.actionsBonus).toBe(raw.turn.bonus.actions);
    expect(adapted.winner).toBeNull();

    const mine = adapted.players.find(p => String(p.id) === String(first.id));
    const enemy = adapted.players.find(p => String(p.id) === String(second.id));

    // своя рука — список карт, чужая закрыта сервером и превращается в пустой список
    expect(mine.hand.length).toBeGreaterThan(0);
    expect(mine.hand[0].instanceId ?? mine.hand[0].id).toBeTruthy();
    expect(enemy.hand).toEqual([]);
    // колода закрыта всем: клиент показывает её размером; сброс открыт всем и приезжает картами
    expect(mine.deckCount).toBeGreaterThan(0);
    expect(typeof enemy.deckCount).toBe('number');
    // рука закрыта картами, но её размер открыт: чужие числа видит ярлычок карточки места
    expect(enemy.handCount).toBe(
      raw.players.find(p => String(p.id) === String(second.id)).hand.count,
    );
    expect(enemy.handCount).toBeGreaterThan(0);
    expect(mine.handCount).toBe(mine.hand.length);
    expect(mine.discard).toEqual([]);
    expect(mine.discardCount).toBe(0);

    // сброс непустой: карты доезжают до клиента — из них собирается стопка и модалка сброса
    state.players[0].discard.cards.push(state.players[0].deck.cards.pop());
    const withDiscard = adaptPartyView(view(state, first.id));
    const after = withDiscard.players.find(p => String(p.id) === String(first.id));
    expect(after.discard).toHaveLength(1);
    expect(after.discardCount).toBe(1);

    // уничтоженные — тоже публичная стопка: её видит и владелец, и соперник
    state.players[0].destroyed.cards.push(state.players[0].deck.cards.pop());
    const withDestroyed = adaptPartyView(view(state, second.id));
    const buried = withDestroyed.players.find(p => String(p.id) === String(first.id));
    expect(buried.destroyed).toHaveLength(1);
    expect(buried.destroyedCount).toBe(1);

    // карты колоды не едут никому, пока правило их не раскрыло: у клиента от колоды только число
    expect(mine.deck).toEqual([]);
    expect(mine.deckVisible).toBe(false);

    // раскрытая колода (умение «посмотреть верхние карты») приезжает картами и будит кнопку
    const peeked = adaptPartyView({
      ...raw,
      players: raw.players.map(player =>
        String(player.id) === String(first.id)
          ? {
              ...player,
              deck: { visibility: [], count: 3, cards: [{ id: 'top', title: 'Верхняя карта' }] },
            }
          : player,
      ),
    });
    const peeker = peeked.players.find(p => String(p.id) === String(first.id));
    expect(peeker.deck).toHaveLength(1);
    expect(peeker.deckVisible).toBe(true);
  });

  it('пустой ответ — null: клиент не падает на несостоявшемся запросе', () => {
    expect(adaptPartyView(null)).toBeNull();
    expect(adaptPartyView(undefined)).toBeNull();
  });
});
