import { findFighter } from '#shared/helpers/base.js';

/**
 * SET_REMEMBER — записать значение в память шага, чтобы следующее окно того же свойства его увидело.
 * params: { key, value }
 *
 * Зачем. Двухшаговое свойство («выберите бойца противника — поместите его на свободную клетку рядом»)
 * спрашивает игрока дважды, и второй клик приходит **следующим действием**: переменные `var:` живут один
 * прогон правил, поэтому выбор первого шага к второму не доживает. Память шага — та же переменная, только
 * со сроком: она лежит в слоте эффекта (`state.effect.remember`) и читается правилом как
 * `$remembered.<ключ>` (`shared/helpers/vars.js`).
 *
 * Срок — ровно до конца эффекта/действия: слот освободился — память ушла (`shared/rules/run.js` снимает
 * транзиент, как только эффекта больше нет). Пока эффект открыт, память переживает любое число прогонов
 * правил, поэтому второй клик видит выбор первого.
 *
 * Значение — любое, что понимает `resolveVars`: id, список, объект. `$remembered.<ключ>.0` берёт первый
 * элемент списка, `$remembered.<ключ>.<поле>` — поле объекта.
 */
export const SET_REMEMBER = (partyState, action = {}) => {
  const key = action.key == null ? null : String(action.key);
  if (!key) throw new Error('SET_REMEMBER: нужен key');

  const value = action.value ?? null;
  partyState._remember = { ...(partyState._remember ?? {}), [key]: value };

  return partyState;
};

export default SET_REMEMBER;
