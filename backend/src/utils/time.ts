// FieldIn runs in India: IST is a fixed UTC+05:30 offset with no daylight saving.
const IST_MS = 330 * 60_000;
export const pad = (n: number) => String(n).padStart(2, '0');
/** Today's date in IST as YYYY-MM-DD. */
export const istDate = (d = new Date()) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
/** Instant for a given IST calendar date + hour. */
export const istInstant = (date: string, hour: number) => new Date(`${date}T${pad(hour)}:00:00+05:30`);
export const isValidDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime())
  && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
export const istHourOf = (d: Date) => new Date(d.getTime() + IST_MS).getUTCHours();
