// Use UTC only as an arithmetic grid for date-only strings. Never read the machine clock.
export function shiftDay(day, delta) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isSafeInteger(delta)) throw new Error('Invalid calendar date')
  const date = new Date(day + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== day) throw new Error('Invalid calendar date')
  date.setUTCDate(date.getUTCDate() + delta)
  const result = date.toISOString()
  if (!/^\d{4}-/.test(result) || result.startsWith('0000')) throw new Error('Unsupported date range')
  return result.slice(0,10)
}
