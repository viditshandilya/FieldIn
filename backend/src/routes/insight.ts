import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const r = Router();
const KINDS = ['session', 'first_touch', 'view', 'dwell', 'scroll', 'rage', 'cta', 'end'] as const;
const schema = z.object({
  sid: z.string().regex(/^[\w-]{8,40}$/),
  events: z.array(z.object({ k: z.enum(KINDS), p: z.string().max(120), d: z.record(z.string(), z.any()).default({}) })).min(1).max(60),
});

// Anonymous, write-only. 204 always so it can never slow or break the page. Rate-limited by the global per-IP limiter.
r.post('/insight', validateBody(schema), asyncHandler(async (req, res) => {
  const { sid, events } = req.body as z.infer<typeof schema>;
  const ok = events.filter((e) => JSON.stringify(e.d).length <= 1500);
  if (ok.length) {
    await pool.query(
      `INSERT INTO insight_events (sid, kind, path, data) SELECT $1, k, p, d::jsonb FROM unnest($2::text[], $3::text[], $4::text[]) AS t(k, p, d)`,
      [sid, ok.map((e) => e.k), ok.map((e) => e.p), ok.map((e) => JSON.stringify(e.d))],
    );
    if (Math.random() < 0.002) await pool.query(`DELETE FROM insight_events WHERE created_at < now() - interval '90 days'`); // keep 90 days only
  }
  res.status(204).end();
}));

// Admin report: GET /api/admin/insight/summary?days=7
r.get('/admin/insight/summary', requireAuth, requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 7));
  const since = `now() - ($1::int * interval '1 day')`;
  const q = async (sql: string) => (await pool.query(sql, [days])).rows;
  const [devices, referrers, networks, tiers, firstTouch, dwell, scroll, cta, rage, stay] = await Promise.all([
    q(`SELECT data->>'dev' AS device, count(*)::int AS sessions FROM insight_events WHERE kind='session' AND created_at > ${since} GROUP BY 1 ORDER BY 2 DESC`),
    q(`SELECT data->>'ref' AS source, count(*)::int AS sessions FROM insight_events WHERE kind='session' AND created_at > ${since} GROUP BY 1 ORDER BY 2 DESC`),
    q(`SELECT COALESCE(NULLIF(data->>'net',''),'unknown') AS network, count(*)::int AS sessions FROM insight_events WHERE kind='session' AND created_at > ${since} GROUP BY 1 ORDER BY 2 DESC`),
    q(`SELECT data->>'fx' AS effects_tier, count(*)::int AS sessions FROM insight_events WHERE kind='session' AND created_at > ${since} GROUP BY 1 ORDER BY 2 DESC`),
    q(`SELECT path, data->>'target' AS first_tap, count(*)::int AS people, round(avg((data->>'t')::numeric)/1000,1) AS avg_seconds_to_first_tap FROM insight_events WHERE kind='first_touch' AND created_at > ${since} GROUP BY 1,2 ORDER BY 3 DESC LIMIT 20`),
    q(`SELECT e.key AS section, round(sum(e.value::numeric))::int AS total_seconds, count(DISTINCT i.sid)::int AS sessions, round(avg(e.value::numeric),1) AS avg_seconds FROM insight_events i, jsonb_each_text(i.data->'s') e WHERE i.kind='dwell' AND i.created_at > ${since} GROUP BY 1 ORDER BY 2 DESC LIMIT 20`),
    q(`SELECT path, round(avg((data->>'depth')::numeric))::int AS avg_scroll_percent, count(*)::int AS views FROM insight_events WHERE kind='scroll' AND created_at > ${since} GROUP BY 1 ORDER BY 3 DESC LIMIT 15`),
    q(`SELECT data->>'target' AS tapped, count(*)::int AS taps FROM insight_events WHERE kind='cta' AND created_at > ${since} GROUP BY 1 ORDER BY 2 DESC LIMIT 20`),
    q(`SELECT path, data->>'target' AS where_stuck, count(*)::int AS times FROM insight_events WHERE kind='rage' AND created_at > ${since} GROUP BY 1,2 ORDER BY 3 DESC LIMIT 10`),
    q(`SELECT count(*)::int AS sessions, round(avg((data->>'active')::numeric))::int AS avg_active_seconds,
         round((percentile_cont(0.5) WITHIN GROUP (ORDER BY (data->>'active')::numeric))::numeric)::int AS median_active_seconds,
         round(avg((data->>'pages')::numeric),1) AS avg_pages,
         round(100.0*count(*) FILTER (WHERE (data->>'pages')::int<=1 AND (data->>'active')::int<10)/NULLIF(count(*),0),1) AS bounce_percent
       FROM (SELECT DISTINCT ON (sid) data FROM insight_events WHERE kind='end' AND created_at > ${since} ORDER BY sid, id DESC) x`),
  ]);
  res.json({ days, devices, referrers, networks, effects_tier: tiers, first_tap: firstTouch, section_attention: dwell, scroll_depth: scroll, most_tapped: cta, stuck_taps: rage, stay: stay[0] ?? null });
}));

export default r;
