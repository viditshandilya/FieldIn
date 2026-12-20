// Owner insights: pure maths on 4 weeks of booking counts. No database, no network, so it is fully testable.
// Every suggestion carries the numbers it came from, and money figures are labelled estimates.

export interface HourRow { dow: number; hour: number; n: number; revenuePaise: number }
export interface InsightInput {
  openHour: number; closeHour: number; pricePerHourPaise: number; weeks: number;
  rows: HourRow[];
  last14: { bookings: number; revenuePaise: number }; prev14: { bookings: number; revenuePaise: number };
}
export interface Suggestion { kind: 'fill' | 'price' | 'trend' | 'day' | 'good'; title: string; detail: string; estGainRupees?: number }
export interface Insights {
  hours: number[]; heat: number[][]; occupancyPct: number; revenueRupees: number; bookings: number;
  peak: { dow: number; hour: number; fillPct: number }[]; quiet: { dow: number; hour: number; fillPct: number }[];
  bestDay: number | null; quietestDay: number | null; trend: { revenueChangePct: number | null; bookingsChangePct: number | null };
  suggestions: Suggestion[]; headline: string;
}

export const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const hourWord = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 || h === 24 ? 'AM' : 'PM'}`;
const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** Group neighbouring hours of one day into ranges like "6 PM to 9 PM" so the owner reads 3 lines, not 12. */
export function runs(cells: { dow: number; hour: number }[]): { dow: number; from: number; to: number }[] {
  const out: { dow: number; from: number; to: number }[] = [];
  [...cells].sort((a, b) => a.dow - b.dow || a.hour - b.hour).forEach((c) => {
    const last = out[out.length - 1];
    if (last && last.dow === c.dow && last.to === c.hour) last.to = c.hour + 1; else out.push({ dow: c.dow, from: c.hour, to: c.hour + 1 });
  });
  return out;
}

export function buildInsights(i: InsightInput): Insights {
  const hours = Array.from({ length: Math.max(0, i.closeHour - i.openHour) }, (_, k) => i.openHour + k);
  const weeks = Math.max(1, i.weeks);
  const grid = Array.from({ length: 7 }, () => new Map<number, number>());
  let bookings = 0, revenue = 0;
  for (const r of i.rows) { if (r.dow < 0 || r.dow > 6) continue; grid[r.dow].set(r.hour, (grid[r.dow].get(r.hour) ?? 0) + r.n); bookings += r.n; revenue += r.revenuePaise; }
  const heat = grid.map((m) => hours.map((h) => clamp(((m.get(h) ?? 0) / weeks) * 100)));
  const cells = heat.flatMap((row, dow) => row.map((fillPct, k) => ({ dow, hour: hours[k], fillPct })));
  const occupancyPct = cells.length ? clamp(cells.reduce((s, c) => s + c.fillPct, 0) / cells.length) : 0;
  const dayAvg = heat.map((row) => (row.length ? row.reduce((s, v) => s + v, 0) / row.length : 0));
  const bestDay = bookings ? dayAvg.indexOf(Math.max(...dayAvg)) : null;
  const quietestDay = bookings ? dayAvg.indexOf(Math.min(...dayAvg)) : null;
  const peak = cells.filter((c) => c.fillPct >= 75).sort((a, b) => b.fillPct - a.fillPct).slice(0, 8);
  const quiet = cells.filter((c) => c.fillPct <= 25).sort((a, b) => a.fillPct - b.fillPct).slice(0, 12);
  const trend = { revenueChangePct: pct(i.last14.revenuePaise, i.prev14.revenuePaise), bookingsChangePct: pct(i.last14.bookings, i.prev14.bookings) };
  const price = Math.round(i.pricePerHourPaise / 100);
  const out: Suggestion[] = [];

  if (bookings < 3) {
    out.push({ kind: 'fill', title: 'Not enough bookings to find a pattern yet', detail: 'Insights get sharper after about 10 bookings. Meanwhile, add photos, set your amenities and post an open game so players find you.' });
  } else {
    // 1) Weekday quiet hours: players with a free evening are the easiest to win.
    const weekdayQuiet = cells.filter((c) => c.dow >= 1 && c.dow <= 5 && c.fillPct <= 25 && c.hour >= 16 && c.hour <= 22);
    if (weekdayQuiet.length >= 3) {
      const best = runs(weekdayQuiet).sort((a, b) => (b.to - b.from) - (a.to - a.from))[0];
      const perWeek = weekdayQuiet.length;
      out.push({ kind: 'fill', title: `${perWeek} weekday evening hours a week sit empty`,
        detail: `${DAY[best.dow]} ${hourWord(best.from)} to ${hourWord(best.to)} is the longest gap. These hours already get the automatic 20% off-peak price. Post an open game for them from the Players page so single players fill the court.`,
        estGainRupees: Math.round(perWeek * 0.3 * price * 0.8 * 4) });
    }
    // 2) Peak hours that are nearly always full: a small rise earns more without losing bookings.
    const hot = cells.filter((c) => c.fillPct >= 90);
    if (hot.length >= 2) {
      const rise = Math.round(price * 0.1 / 10) * 10 || 10;
      out.push({ kind: 'price', title: `${hot.length} hours are full almost every week`,
        detail: `${runs(hot).slice(0, 3).map((r) => `${DAY[r.dow].slice(0, 3)} ${hourWord(r.from)}-${hourWord(r.to)}`).join(', ')}. When demand is this steady, raising the hourly rate by about Rs ${rise} (10%) usually keeps the bookings. Test it for 2 weeks and watch the numbers here.`,
        estGainRupees: Math.round(hot.length * rise * 4 * 0.9) });
    }
    // 3) A whole dead day: maintenance or a different offer.
    if (quietestDay !== null && dayAvg[quietestDay] < 12 && bestDay !== quietestDay) {
      out.push({ kind: 'day', title: `${DAY[quietestDay]} is your quietest day`,
        detail: `Average fill is ${Math.round(dayAvg[quietestDay])}% against ${Math.round(dayAvg[bestDay!])}% on ${DAY[bestDay!]}. It is the best day to schedule maintenance or to offer a local club or school a regular slot.` });
    }
    // 4) Direction of travel.
    if (trend.revenueChangePct !== null && trend.revenueChangePct <= -15)
      out.push({ kind: 'trend', title: `Revenue is down ${Math.abs(trend.revenueChangePct)}% in the last 2 weeks`, detail: 'Check for new competition nearby, bad weather weeks, or slots you closed. Fresh photos and an open game post are the quickest recovery.' });
    else if (trend.revenueChangePct !== null && trend.revenueChangePct >= 15)
      out.push({ kind: 'good', title: `Revenue is up ${trend.revenueChangePct}% in the last 2 weeks`, detail: 'Keep your calendar accurate and respond to payments quickly while demand is strong.' });
    if (!out.length) out.push({ kind: 'good', title: 'Your calendar looks balanced', detail: `Average fill is ${occupancyPct}% with no big gaps or overloaded hours. Keep photos and amenities current.` });
  }

  const headline = bookings < 3 ? 'Too early to tell. Insights appear after your first bookings.'
    : `${occupancyPct}% of open hours were booked over the last ${weeks} weeks${bestDay !== null ? `, strongest on ${DAY[bestDay]}` : ''}${trend.revenueChangePct !== null ? `; revenue ${trend.revenueChangePct >= 0 ? 'up' : 'down'} ${Math.abs(trend.revenueChangePct)}% vs the 2 weeks before` : ''}.`;
  return { hours, heat, occupancyPct, revenueRupees: Math.round(revenue / 100), bookings, peak, quiet, bestDay, quietestDay, trend, suggestions: out, headline };
}
