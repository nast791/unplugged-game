import { describe, expect, it } from 'vitest';
import { runAction, runUi } from '#shared/publicApi.js';
import { load, save } from '../../../server/party.js';
import { createGame } from '../../../server/create.js';

const vsAiBody = {
  mapId: 'generated',
  mode: 'vs_ai',
  heroes: [
    { heroId: 'medusa', team: 'A', order: 1, control: 'human' },
    { heroId: 'dorothy', team: 'B', order: 2, control: 'ai' },
  ],
};

describe('party state', () => {
  it('save сохраняет next state после расстановки кликом', () => {
    createGame(vsAiBody, { testId: 'state_place', testSeed: 3 });
    const current = load('state_place');
    const medusa = current.players.find(player => player.id === 'medusa');
    const assistant = medusa.fighters.find(
      fighterEntry => fighterEntry.type === 'assistant' && fighterEntry.currentPosition == null,
    );
    // клетку берём из подсветки: карту собирает генератор, и номер стартовой клетки заранее неизвестен
    const cellId = runUi(current, 'medusa', { selectedFighterId: assistant.id })
      .highlightedCellIds[0];

    const next = runAction(current, {
      type: 'PICK',
      kind: 'cell',
      playerId: 'medusa',
      fighterId: assistant.id,
      id: cellId,
    });
    save(structuredClone(next));

    const stored = load('state_place');
    expect(
      stored.players
        .find(player => player.id === 'medusa')
        .fighters.find(fighterEntry => fighterEntry.id === assistant.id)?.currentPosition,
    ).toBe(cellId);
  });
});
