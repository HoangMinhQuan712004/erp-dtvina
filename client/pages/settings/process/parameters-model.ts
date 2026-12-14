import type { ProcessParameter } from './data.js';

/** The values of a type's parameters as the form holds them: a switch is a boolean, a number is the text typed. */
export type Draft = Record<string, string | boolean>;

export function draftOf(parameters: readonly ProcessParameter[]): Draft {
  return Object.fromEntries(
    parameters.map((item) => [
      item.name,
      typeof item.value === 'boolean' ? item.value : String(item.value),
    ]),
  );
}

/** The problem of one number in the draft, as a translation key and its values; none when it fits. */
export function problemOf(
  parameter: ProcessParameter,
  value: string | boolean,
): { key: string; values?: object } | null {
  if (typeof value === 'boolean') return null;
  if (value.trim() === '') return { key: 'process.admin.parameters.required' };
  const number = Number(value);
  if (!Number.isFinite(number))
    return { key: 'process.admin.parameters.notNumber' };
  if (
    parameter.type !== 'number' &&
    parameter.type !== 'percent' &&
    !Number.isInteger(number)
  )
    return { key: 'process.admin.parameters.whole' };
  if (
    (parameter.min !== undefined && number < parameter.min) ||
    (parameter.max !== undefined && number > parameter.max)
  )
    return {
      key: 'process.admin.parameters.range',
      values: { min: parameter.min, max: parameter.max },
    };
  return null;
}
