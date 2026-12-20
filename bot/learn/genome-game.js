import { playDuel } from '../play/duel.js';
import { clearBotGenomes, setBotGenome } from '../play/policy.js';

/**
 * Одна партия с чужим геномом: на время игры ставит оверрайды (герой или тело), играет `playDuel` и
 * снимает их. Возвращает только то, что нужно эволюции, — статус, победителя и число шагов; полный
 * отчёт со состоянием наружу не нужен.
 */
export const playGenomeDuel = spec => {
  clearBotGenomes();
  try {
    for (const [key, genes] of Object.entries(spec?.genomes ?? {})) {
      setBotGenome(key, genes);
    }
    const report = playDuel(spec);
    return {
      seed: report.seed,
      status: report.status,
      winner: report.state?.winner ?? null,
      steps: report.steps,
    };
  } catch (error) {
    return {
      seed: spec?.seed,
      status: 'invalid',
      winner: null,
      steps: 0,
      detail: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearBotGenomes();
  }
};

export default playGenomeDuel;
