const UNITS: [unit: Intl.RelativeTimeFormatUnit, seconds: number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3600],
  ['minute', 60]
];

/** "3 minutes ago", for a date in the past. */
export const timeAgo = (date: Date | string, now = Date.now()): string => {
  const seconds = Math.round((now - new Date(date).getTime()) / 1000);
  if (!Number.isFinite(seconds)) return '';
  for (const [unit, size] of UNITS) {
    if (seconds >= size)
      return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(
        -Math.floor(seconds / size),
        unit
      );
  }
  return 'just now';
};
