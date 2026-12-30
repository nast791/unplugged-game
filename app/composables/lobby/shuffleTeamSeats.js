import { shuffleBySeed } from '#shared/helpers/random.js';

/**
 * «Случайные места» в лобби. В FFA перемешиваются все места, а в командной игре — только места
 * внутри команд (места 1–2 — команда A, 3–4 — B): состав команд не меняется, меняется лишь,
 * кто из пары ходит первым.
 */
export const shuffleTeamSeats = (slots, seed, { teams = false } = {}) => {
  if (!teams) return shuffleBySeed(slots, seed);
  const out = [];
  for (let start = 0; start < slots.length; start += 2) {
    out.push(...shuffleBySeed(slots.slice(start, start + 2), seed + start));
  }
  return out;
};
