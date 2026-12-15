// The index can refer to an incomplete list from a legacy backup. Only show
// the one-based position explicitly entered by the knitter.
export type SizeChoice = { labels: string[]; index: number; position?: number; highlight?: boolean }
export const hasSizeList = (choice?: SizeChoice): choice is SizeChoice =>
  !!choice && choice.position === choice.index + 1 && choice.labels.length > 1
export function validSize(value: SizeChoice) {
  return (
    !!value &&
    (value.highlight === undefined || typeof value.highlight === 'boolean') &&
    (value.position === undefined ||
      (Number.isSafeInteger(value.position) && value.position > 0 && value.position <= 99999)) &&
    Number.isInteger(value.index) &&
    value.index >= 0 &&
    Array.isArray(value.labels) &&
    value.labels.length >= 1 &&
    value.labels.length <= 40 &&
    value.index < value.labels.length &&
    value.labels.every((s) => typeof s === 'string' && s.length <= 24 && s.trim()) &&
    new Set(value.labels).size === value.labels.length
  )
}
export const sizeName = (choice: SizeChoice) => choice.labels[choice.index]
