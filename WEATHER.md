# Weather inputs for 2023

`weather.js` contains hourly wind and sunlight for five locations. The data come from [ECMWF ERA5 reanalysis](https://doi.org/10.24381/cds.adbb2d47) through the [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api). ERA5 combines observations with weather models. Each city uses estimates for a nearby grid cell, so individual project sites can differ. One historical year illustrates seasonal variation and cannot predict future output.

Weather data adapted from [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Contains modified Copernicus Climate Change Service information for 2023.

## Reproducing the inputs

Use this URL for each city, replacing `LAT` and `LON` with its requested coordinates.

```text
https://archive-api.open-meteo.com/v1/archive?latitude=LAT&longitude=LON&start_date=2023-01-01&end_date=2024-01-01&hourly=wind_speed_100m,shortwave_radiation&models=era5&wind_speed_unit=ms
```

| City | Key | LAT | LON | Returned grid point | Standard time |
|---|---|---:|---:|---|---|
| Tucson, AZ | tucson | 32.22 | -110.97 | 32.25, -111.00 | UTC−7 |
| Boulder, CO | boulder | 40.02 | -105.27 | 40.00, -105.25 | UTC−7 |
| Las Vegas, NV | vegas | 36.17 | -115.14 | 36.25, -115.25 | UTC−8 |
| Los Angeles, CA | la | 34.05 | -118.24 | 34.00, -118.25 | UTC−8 |
| Oak Ridge, TN | oakridge | 36.01 | -84.27 | 36.00, -84.25 | UTC−5 |

The archive returns UTC timestamps. Each array starts at midnight on January 1 in fixed local standard time, with 24 entries per day and no daylight saving shifts. The extra UTC day supplies the last local hours of December 31.

For a local hour starting at UTC time `t`, use `wind_speed_100m` at `t` for wind speed 100 m above ground (m/s). Use `shortwave_radiation` at `t + 1 hour` for average sunlight on a horizontal surface (W/m²) because the API labels it at the end of the interval.

Each city's 8,760 pairs are packed into Base64 offline. Each three-byte record stores wind in hundredths of a meter per second in the upper 12 bits and sunlight in whole W/m² in the lower 12 bits. Decoding restores the API values directly. The annual simulation uses the bundled data.

## Optional recent comparison

Only the optional recent comparison contacts the [Open-Meteo Forecast API](https://open-meteo.com/en/docs). On the public site the browser makes this request directly. The classroom server caches each city's result for an hour. Neither sends a student code or design to the weather service.

The comparison uses the last 14 completed days in local standard time. It estimates 100 m wind by averaging the 80 m and 120 m forecasts. It uses today's midnight radiation value for the final hour of yesterday, following the same hour-ending convention as the archive. These recent model estimates do not affect rankings.
