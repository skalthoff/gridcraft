const hour = 3_600_000;

export async function loadRecentWeather(city, fetchWeather = fetch) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: city.lat, longitude: city.lon, timezone: 'Etc/GMT+' + -city.offset,
    past_days: 14, forecast_days: 1, wind_speed_unit: 'ms',
    hourly: 'wind_speed_80m,wind_speed_120m,shortwave_radiation',
  });
  const response = await fetchWeather(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error('Weather service unavailable');
  const { hourly, utc_offset_seconds } = await response.json();
  const { time, wind_speed_80m: low, wind_speed_120m: high, shortwave_radiation: radiation } = hourly;
  const hours = 14 * 24;
  const first = Date.parse(time[0] + 'Z');
  if (utc_offset_seconds !== city.offset * 3600 || !time[0].endsWith('T00:00')) {
    throw new Error('Incorrect weather time zone');
  }
  const wind = [], solar = [];
  for (let i = 0; i < hours; i++) {
    // Radiation at 01:00 averages 00:00–01:00. Wind is instantaneous.
    if (Date.parse(time[i + 1] + 'Z') !== first + (i + 1) * hour ||
        ![low[i], high[i], radiation[i + 1]].every(n => Number.isFinite(n) && n >= 0)) {
      throw new Error('Incomplete weather data');
    }
    wind.push((low[i] + high[i]) / 2);
    solar.push(radiation[i + 1]);
  }
  return { wind, solar, start: time[0].slice(0, 10), end: time[hours - 1].slice(0, 10) };
}
