/**
 * Year embedded in generated business IDs (asset tags, PO numbers, RMA numbers).
 *
 * Pinned to at least 2027 so IDs created before the calendar rollover still
 * carry 2027; from 2027 onward it follows the real calendar year automatically.
 */
export function generatedIdYear(): number {
  return Math.max(2027, new Date().getFullYear());
}
