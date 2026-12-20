import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const VID = '11111111-2222-3333-4444-555555555555';
vi.mock('../src/services/venueService.js', () => ({
  listVenues: vi.fn(async () => [{ id: VID, name: 'Turf One', area: 'Vaishali Nagar', sports: ['football'], pricePerHourPaise: 120000, openHour: 6, closeHour: 23, occupancyPct: 40, isOutdoor: true, amenities: ['Parking'] }]),
  getSlots: vi.fn(async () => ({ date: '2026-12-21', venueId: VID, slots: [
    { hour: 18, pricePaise: 120000, offPeak: false, flash: false, womenOnly: false, available: true },
    { hour: 19, pricePaise: 120000, offPeak: false, flash: false, womenOnly: false, available: false }] })),
}));
vi.mock('../src/services/socialService.js', () => ({ listSquads: vi.fn(async () => []) }));
vi.mock('../src/services/weatherService.js', () => ({ weatherFor: vi.fn(async () => ({ available: true, condition: 'Rain', tempC: 22, rainChancePct: 90, playability: 'rain', note: 'Rain likely.' })) }));
vi.mock('../src/services/userService.js', () => ({ getUserById: vi.fn(async () => ({ full_name: 'Vidit Shandilya', sports: ['badminton'], area: 'Mansarovar' })) }));

const { chat, basicChat, planWeek } = await import('../src/services/aiService.js');
const { env } = await import('../src/config/env.js');
const { parseIntent, scoreCandidate, splitPerHead } = await import('../src/domain/aiPlanner.js');

const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
const realFetch = globalThis.fetch;
beforeEach(() => { (env as any).ANTHROPIC_API_KEY = 'test-key'; });
afterEach(() => { globalThis.fetch = realFetch; (env as any).ANTHROPIC_API_KEY = undefined; vi.clearAllMocks(); });

describe('AI assistant', () => {
  it('runs a tool, feeds the result back, and returns text plus venue cards', async () => {
    const calls: any[] = [];
    globalThis.fetch = vi.fn(async (_u: any, init: any) => {
      const body = JSON.parse(init.body); calls.push(body);
      return calls.length === 1
        ? reply({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'search_venues', input: { sport: 'football', place: 'Vaishali Nagar' } }] })
        : reply({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Turf One in Vaishali Nagar is Rs 1200/hour.' }] });
    }) as any;
    const out = await chat([{ role: 'user', content: 'football in vaishali nagar' }]);
    expect(out.mode).toBe('ai');
    expect(out.reply).toContain('Turf One');
    expect(out.cards).toEqual([{ id: VID, name: 'Turf One', area: 'Vaishali Nagar', sports: ['football'], priceRupees: 1200, outdoor: true }]);
    const toolResult = JSON.parse(calls[1].messages.at(-1).content[0].content);
    expect(toolResult.venues[0].price_per_hour_rupees).toBe(1200);
  });

  it('only offers free slots and rejects a made-up venue id', async () => {
    let n = 0;
    globalThis.fetch = vi.fn(async (_u: any, init: any) => {
      n++; const body = JSON.parse(init.body);
      if (n === 1) return reply({ stop_reason: 'tool_use', content: [
        { type: 'tool_use', id: 'a', name: 'get_slots', input: { venue_id: VID, date: '2026-12-21' } },
        { type: 'tool_use', id: 'b', name: 'get_slots', input: { venue_id: 'not-a-uuid', date: '2026-12-21' } }] });
      const res = body.messages.at(-1).content;
      expect(JSON.parse(res[0].content).free_slots).toEqual([{ time: '6 PM', price_rupees: 1200 }]);
      expect(JSON.parse(res[1].content).error).toMatch(/venue_id/);
      return reply({ stop_reason: 'end_turn', content: [{ type: 'text', text: '6 PM is free.' }] });
    }) as any;
    expect((await chat([{ role: 'user', content: 'free hours?' }])).reply).toBe('6 PM is free.');
  });

  it('stops a model that keeps calling tools', async () => {
    globalThis.fetch = vi.fn(async () => reply({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'x', name: 'search_venues', input: {} }] })) as any;
    const out = await chat([{ role: 'user', content: 'loop' }]);
    expect((globalThis.fetch as any).mock.calls.length).toBe(5);
    expect(out.reply).toMatch(/too many steps/);
  });

  it('works without an API key (rule-based search)', async () => {
    (env as any).ANTHROPIC_API_KEY = undefined;
    const out = await chat([{ role: 'user', content: 'Football in Vaishali Nagar tomorrow' }]);
    expect(out.mode).toBe('basic'); expect(out.cards).toHaveLength(1);
    expect((await basicChat('hello')).cards).toHaveLength(0);
  });
});

describe('intent parser (English, Hindi, Hinglish)', () => {
  const today = '2026-12-20'; // a Sunday
  it('reads sport, place, day, exact hour and budget', () => {
    const i = parseIntent('Badminton in Mansarovar tomorrow 7pm under 800 for 10 players', today, 10);
    expect(i).toMatchObject({ sport: 'badminton', place: 'mansarovar', date: '2026-12-21', exactHour: 19, budget: 800, players: 10 });
  });
  it('reads Hinglish and Hindi', () => {
    expect(parseIntent('kal shaam football khelna hai', today, 10)).toMatchObject({ sport: 'football', date: '2026-12-21', from: 17, to: 21, hindi: true });
    expect(parseIntent('कल रात क्रिकेट', today, 10)).toMatchObject({ sport: 'cricket', date: '2026-12-21', from: 20 });
  });
  it('finds weekdays, weekend and today windows', () => {
    expect(parseIntent('cricket on friday', today, 10).date).toBe('2026-12-25');
    expect(parseIntent('tennis this weekend', today, 10).date).toBe('2026-12-20');
    expect(parseIntent('football tonight', today, 15)).toMatchObject({ date: today, from: 20 });
  });
  it('spots cheap and player-wanted requests', () => {
    expect(parseIntent('cheapest turf', today, 10).cheap).toBe(true);
    expect(parseIntent('i need 2 more players', today, 10).wantsPlayers).toBe(true);
  });
});

describe('ranking', () => {
  const base = { venueId: 'v', hour: 19, listPaise: 120000, offPeak: false, flash: false, turfQuality: null, occupancyPct: 10 };
  it('prefers cheaper, discounted and indoor slots when it will rain', () => {
    const ctx = { cheap: false, rain: 'rain' as const };
    const outdoor = scoreCandidate({ ...base, pricePaise: 120000, outdoor: true }, 120000, ctx);
    const indoor = scoreCandidate({ ...base, pricePaise: 120000, outdoor: false }, 120000, ctx);
    expect(indoor.score).toBeGreaterThan(outdoor.score + 40);
    expect(scoreCandidate({ ...base, pricePaise: 90000, flash: true, outdoor: false }, 120000, { cheap: false, rain: null }).reasons).toContain('Flash slot: 25% off');
  });
  it('splits to the rupee, rounding up', () => { expect(splitPerHead(120000, 7)).toBe(172); });
});

describe('planner in basic mode', () => {
  it('gives a best pick, weather aware, with a cost per person', async () => {
    (env as any).ANTHROPIC_API_KEY = undefined;
    const out = await basicChat('football in vaishali nagar today 6pm for 10 players');
    expect(out.cards[0]).toMatchObject({ id: VID, hour: 18, perPersonRupees: 120 });
    expect(out.reply).toMatch(/Best pick: Turf One/);
  });
  it('answers FAQs and greets without searching', async () => {
    expect((await basicChat('how do refunds work?')).reply).toMatch(/6 or more hours/);
    expect((await basicChat('कैंसिल कैसे करें')).reply).toMatch(/6 घंटे/);
    expect((await basicChat('hello')).cards).toHaveLength(0);
  });
});

describe('plan my week', () => {
  it('returns seven days, picks the cheapest days to play and splits the cost', async () => {
    const w = await planWeek({ sport: 'football', players: 10, sessions: 2 });
    expect(w.days).toHaveLength(7);
    expect(w.days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date))).toBe(true);
    expect(w.suggested.length).toBeLessThanOrEqual(2);
    expect(w.estimatedTotalRupees).toBeGreaterThan(0);
    expect(w.summary).toMatch(/each for 10 players/);
  });

  it('says so plainly when nothing is free', async () => {
    const V: any = await import('../src/services/venueService.js');
    V.getSlots.mockResolvedValue({ date: 'x', venueId: VID, slots: [{ hour: 18, pricePaise: 120000, offPeak: false, flash: false, womenOnly: false, available: false }] });
    const w = await planWeek({ sport: 'football' });
    expect(w.suggested).toEqual([]);
    expect(w.estimatedTotalRupees).toBeNull();
    expect(w.summary).toMatch(/Nothing is free/);
  });

  it('understands plain text such as "badminton Mansarovar under 800"', async () => {
    const w = await planWeek({ text: 'badminton Mansarovar under 800' });
    expect(w.sport).toBe('badminton');
    expect(w.place).toBe('mansarovar');
  });
});

describe('Groq provider', () => {
  it('translates tool calls both ways and returns venue cards', async () => {
    (env as any).ANTHROPIC_API_KEY = undefined; (env as any).GROQ_API_KEY = 'g-test';
    const calls: any[] = [];
    globalThis.fetch = vi.fn(async (u: any, init: any) => {
      calls.push({ url: String(u), body: JSON.parse(init.body), auth: init.headers.authorization });
      return calls.length === 1
        ? reply({ choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'search_venues', arguments: '{"sport":"football"}' } }] } }] })
        : reply({ choices: [{ message: { content: 'Turf One is Rs 1200/hour.' } }] });
    }) as any;
    const out = await chat([{ role: 'user', content: 'football' }]);
    expect(out.reply).toMatch(/Turf One/);
    expect(out.cards).toHaveLength(1);
    expect(calls[0].url).toContain('api.groq.com');
    expect(calls[0].auth).toBe('Bearer g-test');
    expect(calls[0].body.tools[0].type).toBe('function');
    const second = calls[1].body.messages;
    expect(second.some((m: any) => m.role === 'tool' && m.tool_call_id === 'c1')).toBe(true);
    expect(second.some((m: any) => m.role === 'assistant' && m.tool_calls?.[0]?.id === 'c1')).toBe(true);
    (env as any).GROQ_API_KEY = undefined;
  });
});
