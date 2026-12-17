// Weather through Open-Meteo (free, no key): only the city name is sent.

/** WMO weather codes, as spoken descriptions. */
const WMO = {
  fr: {
    0: "ciel dégagé",
    1: "plutôt dégagé",
    2: "partiellement nuageux",
    3: "couvert",
    45: "brouillard",
    48: "brouillard givrant",
    51: "bruine légère",
    53: "bruine",
    55: "forte bruine",
    61: "pluie faible",
    63: "pluie",
    65: "forte pluie",
    66: "pluie verglaçante",
    67: "pluie verglaçante",
    71: "neige faible",
    73: "neige",
    75: "forte neige",
    77: "grains de neige",
    80: "averses",
    81: "averses",
    82: "fortes averses",
    85: "averses de neige",
    86: "averses de neige",
    95: "orage",
    96: "orage avec grêle",
    99: "orage avec grêle",
  },
  en: {
    0: "clear sky",
    1: "mostly clear",
    2: "partly cloudy",
    3: "overcast",
    45: "fog",
    48: "freezing fog",
    51: "light drizzle",
    53: "drizzle",
    55: "heavy drizzle",
    61: "light rain",
    63: "rain",
    65: "heavy rain",
    66: "freezing rain",
    67: "freezing rain",
    71: "light snow",
    73: "snow",
    75: "heavy snow",
    77: "snow grains",
    80: "showers",
    81: "showers",
    82: "heavy showers",
    85: "snow showers",
    86: "snow showers",
    95: "thunderstorm",
    96: "thunderstorm with hail",
    99: "thunderstorm with hail",
  },
};

/** Description of a WMO weather code, in French or in English; undefined for an unknown code. */
export const weatherLabel = (code, en) => WMO[en ? "en" : "fr"][code];

/** The spoken forecast, from a place name and an Open-Meteo forecast (current conditions, today, tomorrow). */
export function weatherSentence(place, w, en) {
  const c = w.current,
    d = w.daily,
    r = (x) => Math.round(x);
  return en
    ? `In ${place} it is ${r(c.temperature_2m)} degrees, ${weatherLabel(c.weather_code, en) ?? "variable"}, feels like ${r(c.apparent_temperature)}, wind ${r(c.wind_speed_10m)} km/h. Today ${r(d.temperature_2m_min[0])} to ${r(d.temperature_2m_max[0])}, ${d.precipitation_probability_max[0]}% chance of rain. Tomorrow: ${weatherLabel(d.weather_code[1], en) ?? "variable"}, ${r(d.temperature_2m_min[1])} to ${r(d.temperature_2m_max[1])}.`
    : `À ${place}, il fait ${r(c.temperature_2m)} degrés, ${weatherLabel(c.weather_code, en) ?? "temps variable"}, ressenti ${r(c.apparent_temperature)}, vent ${r(c.wind_speed_10m)} km/h. Aujourd'hui de ${r(d.temperature_2m_min[0])} à ${r(d.temperature_2m_max[0])}, ${d.precipitation_probability_max[0]} % de risque de pluie. Demain : ${weatherLabel(d.weather_code[1], en) ?? "temps variable"}, de ${r(d.temperature_2m_min[1])} à ${r(d.temperature_2m_max[1])}.`;
}

/** A city's position and time zone (Open-Meteo geocoding), or null when it is unknown. */
async function placeOf(city, en) {
  const g = await (
    await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=${en ? "en" : "fr"}`,
      { signal: AbortSignal.timeout(8000) },
    )
  ).json();
  return g.results?.[0] ?? null;
}

/** The time in a time zone, as Aris says it. */
export function timeSentence(place, timeZone, en, now = new Date()) {
  const hm = now.toLocaleTimeString(en ? "en-GB" : "fr-FR", { hour: "numeric", minute: "2-digit", timeZone });
  return en ? `In ${place} it is ${hm}.` : `À ${place}, il est ${hm.replace(":", " heures ").replace(/ 00$/, "")}.`;
}

/** The time in a city: { place, text }, or null when the city is unknown. */
export async function timeIn(city, en) {
  const loc = await placeOf(city, en);
  if (!loc?.timezone) return null;
  return { place: loc.name, text: timeSentence(loc.name, loc.timezone, en) };
}

/** Forecast for a city: { place, text }, or null when the city is unknown. */
export async function weatherFor(city, en) {
  const loc = await placeOf(city, en);
  if (!loc) return null;
  const w = await (
    await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&forecast_days=2&timezone=auto`,
      { signal: AbortSignal.timeout(8000) },
    )
  ).json();
  return { place: loc.name, text: weatherSentence(loc.name, w, en) };
}
