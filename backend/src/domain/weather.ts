// Turn raw weather numbers into the few words a player needs: "can we play outside?"

export type Playability = 'good' | 'wet' | 'rain';
export interface WeatherView {
  available: boolean; tempC?: number; rainChancePct?: number; condition?: string; playability?: Playability; note?: string; asOf?: string;
}

/** WMO weather codes from Open-Meteo. */
export function conditionFor(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code <= 2) return 'Partly cloudy';
  if (code === 3) return 'Cloudy';
  if (code === 45 || code === 48) return 'Foggy';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Cloudy';
}

export function playabilityFor(code: number, rainChancePct: number, precipMm: number): Playability {
  const stormy = code >= 95 || (code >= 61 && code <= 67) || (code >= 80 && code <= 82);
  if (stormy || precipMm >= 1 || rainChancePct >= 70) return 'rain';
  if ((code >= 51 && code <= 57) || precipMm > 0 || rainChancePct >= 40) return 'wet';
  return 'good';
}

export function describeWeather(o: { code: number; tempC: number; rainChancePct: number; precipMm: number; asOf?: string }): WeatherView {
  const playability = playabilityFor(o.code, o.rainChancePct, o.precipMm);
  const note = playability === 'rain' ? 'Rain likely. Outdoor turf may be unplayable.'
    : playability === 'wet' ? 'Light rain possible. The surface may be damp.' : 'Good conditions to play.';
  return {
    available: true, tempC: Math.round(o.tempC), rainChancePct: Math.round(o.rainChancePct), condition: conditionFor(o.code),
    playability, note, asOf: o.asOf,
  };
}

/** Centres of the cities FieldIn is asked about. A venue with its own lat/lng uses that instead. */
export const CITY_COORDS: Record<string, [number, number]> = {
  jaipur: [26.9124, 75.7873], delhi: [28.6139, 77.209], mumbai: [19.076, 72.8777], bengaluru: [12.9716, 77.5946],
  bangalore: [12.9716, 77.5946], chennai: [13.0827, 80.2707], hyderabad: [17.385, 78.4867], pune: [18.5204, 73.8567],
  kolkata: [22.5726, 88.3639], ahmedabad: [23.0225, 72.5714], lucknow: [26.8467, 80.9462], jodhpur: [26.2389, 73.0243], udaipur: [24.5854, 73.7125],
};
