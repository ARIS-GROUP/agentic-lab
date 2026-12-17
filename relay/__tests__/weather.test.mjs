import { describe, expect, it } from "vitest";
import { timeSentence, weatherLabel, weatherSentence } from "../weather.mjs";

describe("weatherLabel", () => {
  it("describes a WMO code in French or in English", () => {
    expect(weatherLabel(0, false)).toBe("ciel dégagé");
    expect(weatherLabel(0, true)).toBe("clear sky");
    expect(weatherLabel(61, false)).toBe("pluie faible");
    expect(weatherLabel(95, true)).toBe("thunderstorm");
  });

  it("returns undefined for an unknown code", () => {
    expect(weatherLabel(1234, false)).toBeUndefined();
    expect(weatherLabel(4, true)).toBeUndefined();
  });
});

describe("weatherSentence", () => {
  const forecast = {
    current: { temperature_2m: 11.6, apparent_temperature: 9.2, weather_code: 61, wind_speed_10m: 14.4 },
    daily: {
      temperature_2m_min: [5.1, 3.9],
      temperature_2m_max: [12.2, 9.7],
      precipitation_probability_max: [70, 20],
      weather_code: [61, 1234],
    },
  };

  it("rounds the figures and falls back on 'variable' for an unknown code", () => {
    expect(weatherSentence("Lyon", forecast, false)).toBe(
      "À Lyon, il fait 12 degrés, pluie faible, ressenti 9, vent 14 km/h. Aujourd'hui de 5 à 12, 70 % de risque de pluie. Demain : temps variable, de 4 à 10.",
    );
    expect(weatherSentence("Lyon", forecast, true)).toBe(
      "In Lyon it is 12 degrees, light rain, feels like 9, wind 14 km/h. Today 5 to 12, 70% chance of rain. Tomorrow: variable, 4 to 10.",
    );
  });
});

describe("timeSentence", () => {
  const at = new Date("2026-12-17T21:58:00Z");
  it("gives the time of the city's time zone, not the PC's", () => {
    expect(timeSentence("Toronto", "America/Toronto", true, at)).toBe("In Toronto it is 16:58.");
    expect(timeSentence("Toronto", "America/Toronto", false, at)).toBe("À Toronto, il est 16 heures 58.");
    expect(timeSentence("Tokyo", "Asia/Tokyo", false, new Date("2026-12-17T21:00:00Z"))).toBe(
      "À Tokyo, il est 6 heures.",
    );
  });
});
