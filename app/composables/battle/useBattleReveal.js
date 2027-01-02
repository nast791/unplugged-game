import { computed, nextTick, onScopeDispose, ref, watch } from 'vue';
import { TIMEOUTS } from '#shared/constants/tuning.js';
import { battleClosesByHuman } from '#shared/helpers/combat.js';
import { cardKey } from '#shared/helpers/cards.js';
import { useHeroArt } from '~/composables/api/heroes.js';
import { useStatuses } from '~/composables/api/statuses.js';
import { useGameSession } from '~/composables/game/useGameSession.js';
import { useSettings } from '~/composables/settings/useSettings.js';
import { battleSides, battleSteps } from './useBattleView.js';
import {
  registerBattleDismiss,
  setBattleResultShown,
  setBattleResultSummary,
} from './useBattleGate.js';
import {
  setBattleFinishReady,
  setBattleRevealActive,
  setBattleRevealHints,
} from './useBattleRevealGate.js';

const cardsIn = players =>
  (players ?? []).flatMap(player => [...(player?.hand ?? []), ...(player?.discard ?? [])]);

const cardByKey = (key, pools = []) => {
  if (key == null) return null;
  const wanted = String(key);
  return pools.filter(Boolean).find(card => cardKey(card) === wanted) ?? null;
};

const finishKeyOf = finish =>
  [
    finish?.attackerPlayerId,
    finish?.defenderPlayerId,
    finish?.attackerFighterId,
    finish?.targetFighterId,
    finish?.attackValue,
    finish?.defenseValue,
    finish?.combatDamage,
    finish?.attackCardId,
    finish?.defenseCardId,
    (finish?.effects ?? []).map(step => `${step.order}:${step.status}:${step.damage ?? 0}`),
  ].join('|');

const hasDefenseCard = combat => {
  if (!combat) return false;
  if (combat.defenseCard != null) return true;
  return (
    combat.defendedWithCard === true &&
    ['reveal', 'resolve', 'close'].includes(String(combat.stage ?? ''))
  );
};

/**
 * Показ битвы без старого окна: карты в центре (рубашкой до вскрытия), свойства и урон — в окне
 * подсказок. Очередь свойств проигрывается по шагам, значения карт меняются в момент шага.
 */
export const useBattleReveal = () => {
  const {
    view,
    combat,
    lastCombat,
    awaitingBattleClose,
    players,
    targeting,
    movement,
    onCloseBattle,
    finishBattleReveal,
    nextBattleStep,
    choiceEntries,
    choiceCards,
    choiceCount,
    choicePicked,
    choiceRequired,
    pending,
    onChoiceClick,
    onFinishAction,
  } = useGameSession();
  const { statusOf: statusInfo } = useStatuses();
  const { nameOf: heroNameOf } = useHeroArt();
  const { duration, battleManualFinish } = useSettings();

  const visible = ref(false);
  const liveActive = ref(false);
  const attackVisible = ref(false);
  const defenseVisible = ref(false);
  const facesShown = ref(false);
  const hintLines = ref([]);
  const cardsParked = ref(false);
  const cardsDissolving = ref(false);
  const dissolveProgress = ref(0);
  const finishReady = ref(false);
  const activeRecord = ref(null);
  const snapshotPlayers = ref(null);
  const values = ref({ attack: 0, defense: 0 });
  // Бой с клиентским показом: движок ждёт переворота и применяет свойства по одной строке
  const revealStepMode = ref(false);
  const revealIntroStarted = ref(false);

  let runId = 0;
  let closing = false;
  let timers = new Map();
  let seenFinishKey = null;
  let shownStepKeys = new Set();
  let stepLoopActive = false;
  let bonusShown = false;

  const clearTimers = () => {
    for (const [timer, resolve] of timers) {
      clearTimeout(timer);
      resolve();
    }
    timers = new Map();
  };

  const wait = ms =>
    new Promise(resolve => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        resolve();
      }, ms);
      timers.set(timer, resolve);
    });

  const resetReveal = () => {
    runId += 1;
    closing = false;
    clearTimers();
    cardsDissolving.value = false;
    dissolveProgress.value = 0;
    visible.value = false;
    liveActive.value = false;
    attackVisible.value = false;
    defenseVisible.value = false;
    facesShown.value = false;
    hintLines.value = [];
    cardsParked.value = false;
    finishReady.value = false;
    activeRecord.value = null;
    snapshotPlayers.value = null;
    revealStepMode.value = false;
    revealIntroStarted.value = false;
    shownStepKeys = new Set();
    stepLoopActive = false;
    bonusShown = false;
    setBattleRevealActive(false);
    setBattleRevealHints(false);
    setBattleFinishReady(false);
    setBattleResultShown(false);
    setBattleResultSummary('');
  };

  const animateDissolve = ms =>
    new Promise(resolve => {
      if (ms <= 0 || typeof requestAnimationFrame !== 'function') {
        dissolveProgress.value = 1;
        resolve();
        return;
      }
      const current = runId;
      const start = performance.now();
      const tick = now => {
        if (current !== runId) {
          resolve();
          return;
        }
        const progress = Math.min(1, (now - start) / Math.max(1, ms));
        dissolveProgress.value = progress;
        if (progress >= 1) {
          resolve();
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

  const closeReveal = async closerId => {
    if (closing) return;
    const current = runId;
    if (visible.value) {
      closing = true;
      cardsDissolving.value = true;
      dissolveProgress.value = 0;
      await animateDissolve(duration('battleCardDissolve'));
      if (current !== runId) {
        closing = false;
        return;
      }
    }
    closing = false;
    const shouldSend = awaitingBattleClose.value != null;
    resetReveal();
    if (shouldSend) void onCloseBattle(closerId ?? null);
  };

  registerBattleDismiss(closeReveal);

  const displayCombat = computed(() => activeRecord.value?.combat ?? combat.value ?? null);
  const displayPlayers = computed(() => activeRecord.value?.players ?? players.value ?? []);
  const sides = computed(() => battleSides(displayCombat.value, displayPlayers.value));
  const attackerSide = computed(() => sides.value.find(side => side.side === 'attacker') ?? null);
  const defenderSide = computed(() => sides.value.find(side => side.side === 'defender') ?? null);
  const printed = computed(() => ({
    attack: Number(attackerSide.value?.printed ?? 0) || 0,
    defense: Number(defenderSide.value?.printed ?? 0) || 0,
  }));
  const attackCard = computed(() => displayCombat.value?.attackCard ?? null);
  const defenseCard = computed(() => displayCombat.value?.defenseCard ?? null);
  const valueChanged = computed(() => ({
    attack: values.value.attack !== printed.value.attack,
    defense: values.value.defense !== printed.value.defense,
  }));

  // Выбор свойства открыт владельцу: радиокнопки и «ОК» печатаются прямо в окне подсказок.
  const hintOptions = computed(() => {
    const cardIds = new Set(
      (choiceCards?.value ?? []).map(entry => String(entry?.optionId ?? '')),
    );
    return (choiceEntries?.value ?? [])
      .filter(entry => !cardIds.has(String(entry?.optionId ?? '')))
      .map(entry => ({
        id: String(entry.optionId),
        text: entry.title ?? String(entry.optionId),
        disabled: entry.disabled === true,
      }));
  });

  // В бою выбор продолжает расчёт даже после вердикта/конца партии: финальный экран ждёт карты
  const hintChoiceConfirmEnabled = computed(
    () =>
      !pending?.value &&
      ((choicePicked?.value?.length ?? 0) >= (choiceCount?.value ?? 1) ||
        choiceRequired?.value === false),
  );

  // Когда у шага появились результат/выбор, подтягиваем это в уже показанную строку
  const stepResultsSignature = computed(() => {
    const value = combat.value;
    if (!value) return '';
    return (value.effects ?? [])
      .map(entry =>
        [
          entry.status,
          (entry.picked ?? []).join('|'),
          (entry.pickedCards ?? [])
            .map(card => card?.cardId ?? card?.key ?? card?.title ?? '')
            .join(','),
          (entry.cards ?? []).join(','),
          (entry.reveal ?? [])
            .map(reveal => (reveal.cards ?? []).map(card => card?.title ?? '').join(','))
            .join(';'),
          (entry.discard ?? []).map(card => card?.title ?? '').join(','),
          (entry.hurt ?? []).map(hit => `${hit.fighterId}:${hit.amount}`).join(','),
          entry.pickedHiddenCount ?? 0,
        ].join('§'),
      )
      .join('~');
  });

  // Выбор на карте/в окне: подсказка показывает текст свойства вместо одних строк
  const choiceOpen = computed(() =>
    Boolean(targeting.value || movement.value || combat.value?.choice),
  );
  const battleWindowOpen = () => Boolean(targeting.value || movement.value || combat.value?.choice);

  const manualFinishApplies = () => {
    if (!battleManualFinish.value) return false;
    const list = players.value ?? [];
    if (!list.some(player => String(player?.control ?? 'human') !== 'ai')) return false;
    // В локальной партии один человек ведёт все человеческие места: и против ботов, и сам с собой
    // (2–4 героя подряд). Онлайн-комната с несколькими людьми сюда не входит — там своё правило.
    const seating = view?.value?.settings?.seating;
    if (seating != null && seating !== 'local') return false;
    // Ручное завершение — только когда есть кому нажать: человек в бою или единственный
    // человек-владелец (он закрывает и бой двух ботов). Иначе показ закроется сам по таймеру.
    return battleClosesByHuman(awaitingBattleClose.value, list);
  };

  const ownerPrefix = (side, list) => {
    const value = activeRecord.value?.combat ?? combat.value ?? null;
    const id = side === 'attacker' ? value?.attackerPlayerId : value?.defenderPlayerId;
    const player = (list ?? []).find(entry => String(entry?.id) === String(id)) ?? null;
    const name = heroNameOf(player?.heroId) || player?.name || '';
    return name ? `${name}. ` : '';
  };

  const syncValues = value => {
    if (!value) return;
    if (value.attackValue == null && value.defenseValue == null) return;
    values.value = {
      attack: Number(value.attackValue ?? values.value.attack) || 0,
      defense: Number(value.defenseValue ?? values.value.defense) || 0,
    };
  };

  const lineText = (step, list) => {
    const text = String(step.property ?? step.line ?? '');
    return step.moment === 'status' ? text : `${ownerPrefix(step.side, list)}${text}`;
  };

  const addLine = (step, list) => {
    hintLines.value.push({
      icon: step.statusIcon,
      tone: step.statusTone,
      text: lineText(step, list),
      stepKey: step.rawKey ?? null,
      resultParts: [],
    });
  };

  const isOptionChoiceStep = step =>
    String(step.property ?? '').startsWith('Выберите одно свойство');

  /**
   * Догружает строки подсказок результатами шагов: раскрытые/выбранные карты с подсказкой по наведению,
   * сброс, урон. Для шага выбора свойства добавляет строку «Герой. Выбрано свойство — …» вместо
   * общего «выбрано» в результате.
   */
  const refreshHintResults = () => {
    const live = combat.value;
    const record = activeRecord.value;
    const value = live ?? record?.combat ?? null;
    if (!value) return;
    const list = live ? (snapshotPlayers.value ?? players.value) : (record?.players ?? []);
    const steps = battleSteps(value, list, statusInfo);

    for (const step of steps) {
      if (!step.rawKey) continue;
      const line = hintLines.value.find(entry => entry.stepKey === step.rawKey);
      if (!line) continue;

      if (isOptionChoiceStep(step) && (step.picked?.length ?? 0) > 0) {
        const parts = [];
        let skipSeparator = false;
        for (const part of step.resultParts ?? []) {
          if (String(part?.text ?? '').startsWith('выбрано ')) {
            skipSeparator = true;
            continue;
          }
          if (skipSeparator && part?.text === '; ') {
            skipSeparator = false;
            continue;
          }
          skipSeparator = false;
          parts.push(part);
        }
        // убираем повисшие разделители «; » по краям после удаления «выбрано»
        line.resultParts = parts.filter(
          (part, index) =>
            !(part?.text === '; ' && (index === 0 || index === parts.length - 1)),
        );
        const text = `${ownerPrefix(step.side, list)}${
          step.picked.length > 1 ? 'Выбраны свойства' : 'Выбрано свойство'
        } — ${step.picked.join('; ')}`;
        const existing = hintLines.value.find(entry => entry.choiceKey === step.rawKey);
        if (existing) existing.text = text;
        else
          hintLines.value.push({
            icon: 'lucide:check',
            tone: 'text-success',
            text,
            choiceKey: step.rawKey,
          });
        continue;
      }

      if (step.status !== 'pending' && step.resultParts?.length) {
        line.resultParts = step.resultParts;
      }
    }
  };

  const finishWithButtonOrTimer = async id => {
    if (manualFinishApplies()) {
      finishReady.value = true;
      setBattleFinishReady(true);
      return;
    }
    await wait(TIMEOUTS.battleResultAutoClose);
    if (id !== runId) return;
    closeReveal(awaitingBattleClose.value?.playerId ?? null);
  };

  const buildFinished = (finish, recordPlayers) => {
    const pools = cardsIn(recordPlayers);
    const attack = finish.attackCard ?? cardByKey(finish.attackCardId, pools);
    const defense = finish.defenseCard ?? cardByKey(finish.defenseCardId, pools);
    return {
      combat: {
        ...finish,
        stage: 'close',
        attackCard: attack,
        defenseCard: defense,
        effects: finish.effects ?? [],
      },
      players: recordPlayers,
    };
  };

  const applyStepValue = step => {
    if (step.valueKind === 'status' || step.valueKind === 'bonus') {
      const key = step.valueSide === 'defender' ? 'defense' : 'attack';
      values.value = {
        ...values.value,
        [key]: Math.max(0, Number(values.value[key] || 0) + (Number(step.valueDelta) || 0)),
      };
      return;
    }
    if (step.attackValue != null && step.defenseValue != null) {
      values.value = {
        attack: Number(step.attackValue) || 0,
        defense: Number(step.defenseValue) || 0,
      };
    }
  };

  const healthText = (info, verb) => {
    const hp = Number(info?.hp);
    if (!Number.isFinite(hp)) return '';
    if (hp <= 0) return ' (погиб)';
    const maxHp = Number(info?.maxHp);
    return Number.isFinite(maxHp) ? ` (${verb} ${hp}/${maxHp})` : ` (${verb} ${hp})`;
  };

  const damageLinesOf = (record, allSteps) => {
    const names = new Map();
    const health = new Map();
    for (const player of record.players ?? []) {
      for (const fighter of [...(player?.fighters ?? []), ...(player?.lost ?? [])]) {
        names.set(String(fighter.id), String(fighter.name ?? fighter.id));
      }
    }
    for (const [fighterId, info] of Object.entries(record.combat.health ?? {})) {
      health.set(String(fighterId), info);
    }
    const hurt = new Map();
    const heal = new Map();
    const add = (map, fighterId, amount) => {
      if (fighterId == null || !amount) return;
      const key = String(fighterId);
      map.set(key, (map.get(key) ?? 0) + amount);
    };
    for (const step of allSteps) {
      for (const hit of step.hurt ?? []) {
        if (hit.name) names.set(String(hit.fighterId), hit.name);
        add(hurt, hit.fighterId, Number(hit.amount) || 0);
      }
      for (const entry of step.heal ?? []) {
        if (entry.name) names.set(String(entry.fighterId), entry.name);
        add(heal, entry.fighterId, Number(entry.amount) || 0);
      }
    }
    const cardDamage = Number(record.combat.combatDamage) || 0;
    if (cardDamage > 0) add(hurt, record.combat.targetFighterId, cardDamage);

    const damageLines = [...hurt.entries()]
      .filter(([, amount]) => amount > 0)
      .map(([fighterId, amount]) => ({
        damage: true,
        noIcon: true,
        textTone: 'text-gold-light',
        text: `${names.get(fighterId) ?? fighterId}: урон ${amount}${healthText(health.get(fighterId), 'осталось')}`,
      }));
    const healLines = [...heal.entries()]
      .filter(([, amount]) => amount > 0)
      .map(([fighterId, amount]) => ({
        damage: true,
        heal: true,
        noIcon: true,
        textTone: 'text-info',
        text: `${names.get(fighterId) ?? fighterId}: лечение ${amount}${healthText(health.get(fighterId), 'стало')}`,
      }));

    return [...damageLines, ...healLines];
  };

  const runFinishSequence = async (id, record, { preserveAttack, preserveDefense }) => {
    const combo = record.combat;
    const defensePresent = Boolean(combo.defenseCard);
    const newAttack = !preserveAttack;
    const newDefense = defensePresent && !preserveDefense;

    if (newAttack || newDefense) {
      await wait(duration('effectRevealFlight'));
      if (id !== runId) return;
    }
    await wait(duration('effectRevealPause'));
    if (id !== runId) return;

    facesShown.value = true;
    await wait(duration('effectRevealFlip'));
    if (id !== runId) return;
    await wait(duration('effectRevealPause'));
    if (id !== runId) return;

    cardsParked.value = true;
    await nextTick();
    await wait(duration('effectRevealFlight'));
    if (id !== runId) return;

    const allSteps = battleSteps(combo, record.players, statusInfo);
    const statusSteps = allSteps.filter(step => step.valueKind === 'status');
    const effectSteps = allSteps.filter(
      step => step.moment !== 'status' && step.status === 'applied',
    );
    const bonusSteps = allSteps.filter(step => step.valueKind === 'bonus');
    const beforeAfter = effectSteps.filter(step => step.moment !== 'afterCombat');
    const afterCombat = effectSteps.filter(step => step.moment === 'afterCombat');
    const sequence = [...statusSteps, ...beforeAfter, ...bonusSteps, ...afterCombat];

    for (const step of sequence) {
      applyStepValue(step);
      addLine(step, record.players);
      refreshHintResults();
      await wait(duration('battleStep'));
      if (id !== runId) return;
    }

    if (combo.attackValue != null || combo.defenseValue != null) {
      values.value = {
        attack: Number(combo.attackValue ?? values.value.attack) || 0,
        defense: Number(combo.defenseValue ?? values.value.defense) || 0,
      };
    }

    const damage = damageLinesOf(record, allSteps);
    if (damage.length > 0) {
      await wait(duration('battleStep'));
      if (id !== runId) return;
      hintLines.value.push(...damage);
    }

    await finishWithButtonOrTimer(id);
  };

  const startRevealIntro = async () => {
    if (revealIntroStarted.value) return;
    if (!combat.value?.revealMode) return;
    revealStepMode.value = true;
    revealIntroStarted.value = true;
    setBattleRevealHints(true);
    const id = runId;

    if (hasDefenseCard(combat.value)) {
      await wait(duration('effectRevealFlight'));
      if (id !== runId) return;
    }
    await wait(duration('effectRevealPause'));
    if (id !== runId) return;
    facesShown.value = true;
    await wait(duration('effectRevealFlip'));
    if (id !== runId) return;
    await wait(duration('effectRevealPause'));
    if (id !== runId) return;

    cardsParked.value = true;
    await nextTick();
    await wait(duration('effectRevealFlight'));
    if (id !== runId) return;

    const statusSteps = battleSteps(
      combat.value,
      snapshotPlayers.value ?? players.value,
      statusInfo,
    ).filter(step => step.valueKind === 'status');
    for (const step of statusSteps) {
      applyStepValue(step);
      addLine(step, snapshotPlayers.value ?? players.value);
      await wait(duration('battleStep'));
      if (id !== runId) return;
    }

    // Строки статусов уже показаны — движок может готовить первое свойство
    await finishBattleReveal();
    if (id !== runId) return;
    syncValues(combat.value);
    if (combat.value?.awaitingStep) void runRevealStepLoop();
    // если свойств нет, движок уже закрыл бой — дальше итог урона в watcher последнего боя
  };

  const runRevealStepLoop = async () => {
    if (stepLoopActive || !revealStepMode.value) return;
    stepLoopActive = true;
    const id = runId;
    try {
      for (let guard = 0; guard < 200; guard += 1) {
        if (id !== runId) return;
        const value = combat.value;
        if (!value || value.awaitingReveal) return;
        if (battleWindowOpen()) return;
        const awaited = value.awaitingStep;
        if (!awaited || shownStepKeys.has(awaited.key)) return;
        refreshHintResults();

        const list = snapshotPlayers.value ?? players.value;
        if (value.stage === 'close' && !bonusShown) {
          const bonus = battleSteps(value, list, statusInfo).find(step => step.valueKind === 'bonus');
          if (bonus) {
            addLine(bonus, list);
            bonusShown = true;
            await wait(duration('battleStep'));
            if (id !== runId) return;
            if (!combat.value) return;
          }
        }

        shownStepKeys.add(awaited.key);
        hintLines.value.push({
          icon: 'lucide:check',
          tone: 'text-success',
          text: `${ownerPrefix(awaited.side, list)}${awaited.text ?? ''}`,
          stepKey: awaited.key,
          resultParts: [],
        });
        await nextTick();
        if (id !== runId) return;

        // Строка уже на экране — только теперь свойство срабатывает
        await nextBattleStep();
        if (id !== runId) return;
        const after = combat.value;
        refreshHintResults();
        if (after) syncValues(after);
        if (!after) return;
        if (battleWindowOpen()) return;
        await wait(duration('battleStep'));
        if (id !== runId) return;
        if (!combat.value) return;
        if (battleWindowOpen()) return;
        if (!combat.value.awaitingStep) return;
      }
    } finally {
      stepLoopActive = false;
      if (
        id === runId &&
        revealStepMode.value &&
        combat.value?.awaitingStep &&
        !combat.value.awaitingReveal &&
        !shownStepKeys.has(combat.value.awaitingStep.key)
      ) {
        queueMicrotask(() => void runRevealStepLoop());
      }
    }
  };

  const runRevealedFinish = async (id, record) => {
    const allSteps = battleSteps(record.combat, record.players, statusInfo);
    if (!bonusShown) {
      const bonus = allSteps.find(step => step.valueKind === 'bonus');
      if (bonus) {
        addLine(bonus, record.players);
        bonusShown = true;
        await wait(duration('battleStep'));
        if (id !== runId) return;
      }
    }

    const damage = damageLinesOf(record, allSteps);
    if (damage.length > 0) {
      await wait(duration('battleStep'));
      if (id !== runId) return;
      hintLines.value.push(...damage);
    }

    syncValues(record.combat);
    await finishWithButtonOrTimer(id);
  };

  const finalizeRevealedBattle = finish => {
    const id = ++runId;
    clearTimers();
    const recordPlayers = snapshotPlayers.value ?? players.value;
    const record = buildFinished(finish, recordPlayers);
    liveActive.value = false;
    activeRecord.value = record;
    visible.value = true;
    attackVisible.value = true;
    defenseVisible.value = Boolean(record.combat.defenseCard);
    facesShown.value = true;
    finishReady.value = false;
    syncValues(record.combat);
    setBattleRevealActive(true);
    setBattleRevealHints(true);
    setBattleFinishReady(false);
    setBattleResultShown(true);
    refreshHintResults();
    void runRevealedFinish(id, record);
  };

  const startFinished = finish => {
    const id = ++runId;
    clearTimers();
    const recordPlayers = snapshotPlayers.value ?? players.value;
    const record = buildFinished(finish, recordPlayers);
    const wasLive = visible.value && liveActive.value;
    const preserveAttack = wasLive && attackVisible.value;
    const preserveDefense = wasLive && defenseVisible.value;

    liveActive.value = false;
    activeRecord.value = record;
    visible.value = true;
    facesShown.value = false;
    hintLines.value = [];
    cardsParked.value = false;
    cardsDissolving.value = false;
    dissolveProgress.value = 0;
    closing = false;
    finishReady.value = false;
    attackVisible.value = true;
    defenseVisible.value = Boolean(record.combat.defenseCard);
    values.value = { attack: printed.value.attack, defense: printed.value.defense };

    setBattleRevealActive(true);
    setBattleRevealHints(true);
    setBattleFinishReady(false);
    setBattleResultShown(true);

    void runFinishSequence(id, record, { preserveAttack, preserveDefense });
  };

  const startLive = value => {
    runId += 1;
    clearTimers();
    seenFinishKey = null;
    snapshotPlayers.value = players.value;
    activeRecord.value = null;
    visible.value = true;
    liveActive.value = true;
    facesShown.value = false;
    hintLines.value = [];
    cardsParked.value = false;
    cardsDissolving.value = false;
    dissolveProgress.value = 0;
    closing = false;
    finishReady.value = false;
    revealStepMode.value = value?.revealMode === true;
    revealIntroStarted.value = false;
    shownStepKeys = new Set();
    stepLoopActive = false;
    bonusShown = false;
    // Карта атаки вылетает сразу по клику и остаётся рубашкой, пока защитник не ответит
    attackVisible.value = true;
    defenseVisible.value = hasDefenseCard(value);
    values.value = { attack: printed.value.attack, defense: printed.value.defense };
    setBattleRevealActive(true);
    setBattleRevealHints(false);
    setBattleFinishReady(false);
    setBattleResultShown(false);
  };

  watch(
    () => [combat.value, combat.value?.stage],
    ([value]) => {
      if (!value) return;
      // Пока игрок выбирает атакующего/цель, карта остаётся в руке, а поле свободно.
      // Показ битвы начинается только с защиты — тогда карта и вылетает в центр.
      if (value.stage === 'attacker' || value.stage === 'target') return;
      if (liveActive.value && visible.value && activeRecord.value == null) return;
      startLive(value);
    },
    { immediate: true },
  );

  watch(
    attackCard,
    card => {
      if (!card || activeRecord.value) return;
      values.value = { ...values.value, attack: Number(printed.value.attack) || 0 };
    },
    { immediate: true, flush: 'sync' },
  );

  watch(
    defenseCard,
    card => {
      if (!card || activeRecord.value) return;
      values.value = { ...values.value, defense: Number(printed.value.defense) || 0 };
    },
    { immediate: true, flush: 'sync' },
  );

  watch(
    () => [combat.value?.stage, combat.value?.defendedWithCard, combat.value?.defenseCard != null],
    () => {
      const value = combat.value;
      if (!value || activeRecord.value) return;
      if (hasDefenseCard(value)) defenseVisible.value = true;
    },
    { immediate: true, flush: 'post' },
  );

  watch(
    () => [
      combat.value?.revealMode,
      combat.value?.awaitingReveal,
      combat.value?.awaitingStep?.key,
      combat.value?.stage,
    ],
    () => {
      const value = combat.value;
      if (!value || !value.revealMode) return;
      revealStepMode.value = true;
      if (value.awaitingReveal) {
        void startRevealIntro();
        return;
      }
      if (!revealIntroStarted.value) {
        revealIntroStarted.value = true;
        facesShown.value = true;
        setBattleRevealHints(true);
      }
      if (value.awaitingStep) {
        syncValues(value);
        refreshHintResults();
        void runRevealStepLoop();
      }
    },
    { immediate: true, flush: 'post' },
  );

  watch(stepResultsSignature, () => refreshHintResults(), { flush: 'post' });

  watch(
    [lastCombat, awaitingBattleClose, combat],
    () => {
      if (combat.value) return;
      const finish = lastCombat.value;
      const pending = awaitingBattleClose.value;

      if (finish && pending != null) {
        const key = finishKeyOf(finish);
        if (seenFinishKey === key) return;
        seenFinishKey = key;
        if (revealStepMode.value && revealIntroStarted.value) {
          finalizeRevealedBattle(finish);
        } else {
          startFinished(finish);
        }
        return;
      }

      if (activeRecord.value) {
        resetReveal();
        return;
      }
      if (visible.value) resetReveal();
    },
    { immediate: true, flush: 'post' },
  );

  onScopeDispose(() => {
    resetReveal();
    registerBattleDismiss(null);
  });

  return {
    visible,
    attackVisible,
    defenseVisible,
    facesShown,
    hintLines,
    cardsParked,
    cardsDissolving,
    dissolveProgress,
    finishReady,
    sides,
    attackCard,
    defenseCard,
    values,
    valueChanged,
    choiceOpen,
    hintOptions,
    hintChoiceCount: choiceCount,
    hintChoicePicked: choicePicked,
    hintChoiceConfirmEnabled,
    onHintOptionClick: onChoiceClick,
    confirmHintOption: onFinishAction,
  };
};

export default useBattleReveal;
