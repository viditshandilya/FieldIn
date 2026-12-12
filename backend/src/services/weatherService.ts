import { isTest } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ttlCache } from '../utils/cache.js';
import { CITY_COORDS, describeWeather, type WeatherView } from '../domain/weather.js';
import { badRequest } from '../utils/errors.js';

export interface RawWeather { code: number; tempC: number; rainChancePct: number; precipMm: number }
type Fetcher = (lat: number, lng: number) => Promise<RawWeather>;

/** Real fetch: Open-Meteo (free, no key). Times out fast so a slow weather service never slows the venue list. */
const openMeteo: Fetcher = async (lat, lng) => {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation,weather_code&hourly=precipitation_probability&forecast_hours=3&timezone=Asia%2FKolkata`;
  const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error('weather http ' + res.status);
  const j: any = await res.json();
  const probs: number[] = (j.hourly?.precipitation_probability ?? []).filter((n: unknown) => typeof n === 'number');
  return { code: Number(j.current?.weather_code ?? 0), tempC: Number(j.current?.temperature_2m ?? 0), precipMm: Number(j.current?.precipitation ?? 0), rainChancePct: probs.length ? Math.max(...probs) : 0 };
};

let fetcher: Fetcher = openMeteo;
/** Tests plug in a fake so they never touch the internet. */
export const setWeatherFetcher = (f: Fetcher | null) => { fetcher = f ?? openMeteo; };

// 10 minutes per ~1 km square: thousands of visitors cause only a handful of weather calls.
const cache = ttlCache<WeatherView>(10 * 60_000, 200);

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function weatherAt(lat: number, lng: number): Promise<WeatherView> {
  if (isTest && fetcher === openMeteo) return { available: false };
  const key = `${round2(lat)},${round2(lng)}`;
  try {
    return await cache(key, async () => describeWeather({ ...(await fetcher(lat, lng)), asOf: new Date().toISOString() }));
  } catch (e) {
    logger.warn({ err: (e as Error).message }, 'weather unavailable');
    return { available: false }; // never an error: the venue page simply shows no weather
  }
}

export async function weatherFor(opts: { lat?: number; lng?: number; city?: string }): Promise<WeatherView> {
  if (opts.lat !== undefined && opts.lng !== undefined) {
    if (!Number.isFinite(opts.lat) || !Number.isFinite(opts.lng) || Math.abs(opts.lat) > 90 || Math.abs(opts.lng) > 180) throw badRequest('Invalid location');
    return weatherAt(opts.lat, opts.lng);
  }
  const c = opts.city ? CITY_COORDS[opts.city.trim().toLowerCase()] : undefined;
  if (!c) return { available: false };
  return weatherAt(c[0], c[1]);
}
