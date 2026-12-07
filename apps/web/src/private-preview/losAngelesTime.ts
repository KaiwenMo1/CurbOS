const zone = 'America/Los_Angeles'
const display = new Intl.DateTimeFormat('en-US', {
  timeZone: zone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
})
const offset = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' })

export function localTime(value: string) {
  return display.format(new Date(value))
}

export function departureInstants(value: string) {
  const civil = new Date(value + 'Z')
  const stamp = civil.getTime()
  if (!Number.isFinite(stamp) || civil.toISOString().slice(0, 16) !== value) return []
  function offsetAt(time: number) {
    const name = offset.formatToParts(time).find(({ type }) => type === 'timeZoneName')?.value
    const match = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(name ?? '')
    return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3] ?? 0)) * 60_000 : NaN
  }
  // On a Los Angeles clock-change day, both offsets are present within this window.
  const day = 86_400_000
  return [...new Set([offsetAt(stamp - day), offsetAt(stamp + day)])]
    .map((candidate) => stamp - candidate)
    .filter((instant) => instant + offsetAt(instant) === stamp)
    .sort((a, b) => a - b)
    .map((instant) => new Date(instant).toISOString())
}
