export {
  commonMoves,
  UI_OK,
  UI_BACK,
  UI_EFFECT_REVEAL,
  UI_DISCARD_REVEAL,
  UI_EFFECT_CHOICE,
  UI_EFFECT_RESULT,
  UI_BATTLE_REVEAL,
  UI_BATTLE_STEP,
  UI_CLOSE_BATTLE,
  RESIGN,
} from './moves.js';
export { SET_ACTIONS, SET_TURN_BONUS, SET_RESIGNED } from './base.js';
export { SET_CARDS } from './cards.js';
export { SET_HEALTH } from './health.js';
export { SET_FIGHTER_CELL } from './fighter.js';
export { SWAP_FIGHTERS } from './swap.js';
export { SET_MOVEMENT } from './movement.js';
export { SET_COMBAT } from './combat.js';
export { SET_TARGETING } from './targeting.js';
export { REVIVE_FIGHTER } from './revive.js';
export { RECALL_PLAYED_CARD } from './recall.js';
export { SET_ITEM } from './items.js';
export { SET_REVEAL } from './reveal.js';
export { SET_STATUS, CLEAR_STATUSES } from './status.js';
export { SET_HAND_LIMIT } from './handLimit.js';
export { SET_SKILL } from './skill.js';
export { SET_CELL_TERRAIN } from './terrain.js';
export { SET_REMEMBER } from './remember.js';

import { SET_ACTIONS, SET_TURN_BONUS, SET_RESIGNED } from './base.js';
import { SET_CARDS } from './cards.js';
import { SET_COMBAT } from './combat.js';
import { SET_FIGHTER_CELL } from './fighter.js';
import { SWAP_FIGHTERS } from './swap.js';
import { SET_HEALTH } from './health.js';
import { SET_MOVEMENT } from './movement.js';
import { SET_TARGETING } from './targeting.js';
import { REVIVE_FIGHTER } from './revive.js';
import { RECALL_PLAYED_CARD } from './recall.js';
import { SET_ITEM } from './items.js';
import { SET_REVEAL } from './reveal.js';
import { SET_STATUS, CLEAR_STATUSES } from './status.js';
import { SET_HAND_LIMIT } from './handLimit.js';
import { SET_SKILL } from './skill.js';
import { SET_CELL_TERRAIN } from './terrain.js';
import { SET_REMEMBER } from './remember.js';

/** Универсальные actions (CAPS) — манипуляторы доменами; вызываются из фаз и из phase.moves. */
export const actions = {
  SET_FIGHTER_CELL,
  SWAP_FIGHTERS,
  SET_ACTIONS,
  SET_TURN_BONUS,
  SET_RESIGNED,
  SET_CARDS,
  SET_HEALTH,
  SET_MOVEMENT,
  SET_COMBAT,
  SET_TARGETING,
  REVIVE_FIGHTER,
  RECALL_PLAYED_CARD,
  SET_ITEM,
  SET_REVEAL,
  SET_STATUS,
  CLEAR_STATUSES,
  SET_HAND_LIMIT,
  SET_SKILL,
  SET_CELL_TERRAIN,
  SET_REMEMBER,
};
