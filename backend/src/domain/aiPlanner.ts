// Pure, testable "understanding" code for the assistant: no database, no network.
// It reads English, Hindi (Devanagari) and Hinglish, so the assistant is useful even with no AI key.

export interface Intent {
  sport?: string; place?: string; date: string; from: number; to: number; exactHour?: number;
  budget?: number; players?: number; cheap: boolean; wantsPlayers: boolean; hindi: boolean; explicitDate: boolean; explicitTime: boolean;
}

export const SPORT_WORDS: Record<string, string> = {
  cricket: 'cricket', 'क्रिकेट': 'cricket', football: 'football', futsal: 'football', soccer: 'football', 'फुटबॉल': 'football', badminton: 'badminton', 'बैडमिंटन': 'badminton',
  basketball: 'basketball', 'बास्केटबॉल': 'basketball', tennis: 'tennis', 'टेनिस': 'tennis', volleyball: 'volleyball', 'वॉलीबॉल': 'volleyball',
  'table tennis': 'table-tennis', 'table-tennis': 'table-tennis', 'टेबल टेनिस': 'table-tennis', pickleball: 'pickleball', padel: 'padel',
};
export const AREAS = ['malviya nagar', 'mansarovar', 'vaishali nagar', 'c scheme', 'jagatpura', 'tonk road', 'sodala', 'bani park', 'raja park', 'ajmer road', 'sitapura', 'vidhyadhar nagar', 'vidyadhar nagar',
  'civil lines', 'gopalpura', 'jhotwara', 'sanganer', 'murlipura', 'pratap nagar', 'sirsi road', 'nirman nagar', 'shyam nagar', 'lal kothi', 'adarsh nagar', 'durgapura', 'bapu nagar', 'delhi road', 'amer'];
const HI_AREAS: Record<string, string> = { 'मालवीय नगर': 'malviya nagar', 'मानसरोवर': 'mansarovar', 'वैशाली नगर': 'vaishali nagar', 'जगतपुरा': 'jagatpura', 'सी स्कीम': 'c scheme', 'टोंक रोड': 'tonk road' };

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, ravivar: 0, 'रविवार': 0, monday: 1, mon: 1, somvar: 1, 'सोमवार': 1, tuesday: 2, tue: 2, tues: 2, mangalvar: 2, 'मंगलवार': 2,
  wednesday: 3, wed: 3, budhvar: 3, 'बुधवार': 3, thursday: 4, thu: 4, thurs: 4, guruvar: 4, 'गुरुवार': 4, friday: 5, fri: 5, shukravar: 5, 'शुक्रवार': 5, saturday: 6, sat: 6, shanivar: 6, 'शनिवार': 6,
};

const addDays = (date: string, n: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + n * 86400_000).toISOString().slice(0, 10);
const dow = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const has = (t: string, words: string[]) => words.some((w) => new RegExp(`(^|[^a-z\\u0900-\\u097f])${w}($|[^a-z\\u0900-\\u097f])`, 'i').test(t));

export function parseIntent(text: string, today: string, nowHour: number): Intent {
  const t = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `;
  const hindi = /[\u0900-\u097f]/.test(t) || has(t, ['aaj', 'kal', 'shaam', 'subah', 'raat', 'dopahar', 'chahiye', 'khelna', 'khilari', 'hai', 'mujhe', 'sasta', 'batao', 'dikhao']);

  const sport = Object.entries(SPORT_WORDS).sort((a, b) => b[0].length - a[0].length).find(([w]) => t.includes(w))?.[1];
  const place = AREAS.find((a) => t.includes(a) || t.includes(a.replace(' ', '-')))?.replace('vidyadhar', 'vidhyadhar')
    ?? Object.entries(HI_AREAS).find(([w]) => t.includes(w))?.[1];

  // ---- date ----
  let date = today, explicitDate = false;
  if (has(t, ['day after tomorrow', 'parso']) || t.includes('परसों')) { date = addDays(today, 2); explicitDate = true; }
  else if (has(t, ['tomorrow', 'tmrw', 'tomorow', 'kal']) || t.includes('कल')) { date = addDays(today, 1); explicitDate = true; }
  else if (has(t, ['today', 'tonight', 'aaj']) || t.includes('आज')) { explicitDate = true; }
  else {
    const wk = Object.entries(WEEKDAYS).find(([w]) => has(t, [w]) || t.includes(w) && /[\u0900-\u097f]/.test(w));
    if (wk) { let d = (wk[1] - dow(today) + 7) % 7; if (d === 0 && has(t, ['next'])) d = 7; date = addDays(today, d); explicitDate = true; }
    else if (has(t, ['weekend'])) { const d = dow(today) === 0 ? 0 : (6 - dow(today) + 7) % 7; date = addDays(today, d); explicitDate = true; }
    else { const m = t.match(/\b(\d{4}-\d{2}-\d{2})\b/); if (m && m[1] >= today) { date = m[1]; explicitDate = true; } }
  }

  // ---- time ----
  let from = date === today ? Math.min(23, nowHour + 1) : 6, to = 24, exactHour: number | undefined, explicitTime = false;
  const clock = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje)\b/) ?? t.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\b/) ?? t.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (clock) {
    let hr = Number(clock[1]); const ap = clock[3];
    if (ap === 'pm' && hr < 12) hr += 12; if (ap === 'am' && hr === 12) hr = 0;
    if (!ap && hr >= 1 && hr <= 6 && has(t, ['evening', 'shaam', 'night', 'raat', 'baje']) ) hr += 12; // "7 baje shaam"
    if (hr >= 0 && hr <= 23) { exactHour = hr; from = hr; to = hr + 1; explicitTime = true; }
  }
  if (!explicitTime) {
    const win = has(t, ['morning', 'subah']) || t.includes('सुबह') ? [6, 12]
      : has(t, ['afternoon', 'dopahar']) || t.includes('दोपहर') ? [12, 17]
      : has(t, ['evening', 'shaam']) || t.includes('शाम') ? [17, 21]
      : has(t, ['night', 'tonight', 'raat']) || t.includes('रात') ? [20, 24] : null;
    if (win) { from = Math.max(win[0], date === today ? Math.min(23, nowHour + 1) : 0); to = win[1]; explicitTime = true; }
  }

  // ---- money and people ----
  const bm = t.match(/(?:under|below|within|budget(?: of)?|upto|up to|max(?:imum)?|less than|se kam)\s*(?:rs\.?|₹|inr)?\s*(\d{3,5})/) ?? t.match(/(?:₹|rs\.?|inr)\s*(\d{3,5})/) ?? t.match(/(\d{3,5})\s*(?:tak|se kam|rupees|rs\b)/);
  const budget = bm ? Number(bm[1]) : undefined;
  const pm = t.match(/(\d{1,2})\s*(?:players?|people|persons?|log|friends?|members?|guys|khilari|लोग|दोस्त)/);
  const players = pm ? Math.min(30, Number(pm[1]) + (/friends?|दोस्त/.test(pm[0]) ? 1 : 0)) : undefined;

  return {
    sport, place, date, from, to, exactHour, budget, players, hindi, explicitDate, explicitTime,
    cheap: has(t, ['cheap', 'cheapest', 'sasta', 'affordable', 'lowest', 'economical']) || t.includes('सस्ता'),
    wantsPlayers: /(need|find|looking for|short of|want).{0,20}(players?|team|squad|partner)|players needed|join (a )?(game|team|squad)|open games?|khilari chahiye|खिलाड़ी/.test(t),
  };
}

// ---------- ranking ----------
export interface Cand { venueId: string; hour: number; pricePaise: number; listPaise: number; offPeak: boolean; flash: boolean; outdoor: boolean; turfQuality: number | null; occupancyPct: number | null }
export interface Ctx { exactHour?: number; cheap: boolean; rain: 'good' | 'wet' | 'rain' | null }

/** Higher is better. Every point comes from a reason a player can understand, and the reasons are returned with the score. */
export function scoreCandidate(c: Cand, maxPrice: number, ctx: Ctx): { score: number; reasons: string[] } {
  const reasons: string[] = []; let score = 50;
  score += (1 - c.pricePaise / Math.max(1, maxPrice)) * (ctx.cheap ? 45 : 25);
  if (c.flash) { score += 14; reasons.push('Flash slot: 25% off'); }
  else if (c.offPeak) { score += 9; reasons.push('Off-peak: 20% off'); }
  if (c.pricePaise < c.listPaise && !c.flash && !c.offPeak) reasons.push('Cheaper than the usual rate');
  if (ctx.exactHour !== undefined) score -= Math.abs(c.hour - ctx.exactHour) * 6;
  if (c.turfQuality && c.turfQuality >= 4) { score += c.turfQuality * 1.5; reasons.push(`Turf quality ${c.turfQuality}/5`); }
  if (c.occupancyPct !== null && c.occupancyPct >= 60) { score += 3; reasons.push('Popular today'); }
  if (c.outdoor && ctx.rain === 'rain') { score -= 35; reasons.push('Outdoor and rain is likely'); }
  else if (c.outdoor && ctx.rain === 'wet') { score -= 12; reasons.push('Outdoor, light rain possible'); }
  if (!c.outdoor && (ctx.rain === 'rain' || ctx.rain === 'wet')) { score += 12; reasons.push('Indoor, so rain does not matter'); }
  return { score, reasons };
}

export const splitPerHead = (pricePaise: number, people: number) => Math.ceil(pricePaise / 100 / Math.max(1, people));
export const hourText = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 || h === 24 ? 'AM' : 'PM'}`;
