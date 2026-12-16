import { weather } from './weather.js?v=545f6910647f';

// Classroom project sizes. Budget and cost are $M, site area is hectares,
// capacity is MW. Each city's scale changes all three unit properties together.
const projects = [
  { id: 'wind', name: 'Wind', cost: 48, land: 32, capacity: 12 },
  { id: 'solar', name: 'Solar', cost: 40, land: 16, capacity: 10 },
  { id: 'geothermal', name: 'Geothermal', cost: 80, land: 4, capacity: 6 },
  { id: 'biomass', name: 'Biomass', cost: 32, land: 8, capacity: 4 },
];

// Budget and additional MWh/month are the printed assignment inputs. Do not
// derive targets from rounded percentages, particularly in Oak Ridge.
export const cities = [
  {
    id: 'tucson', name: 'Tucson', state: 'Arizona', lat: 32.22, lon: -110.97, offset: -7,
    budget: 1800, target: 27000, land: 400, scale: 1,
    initial: { wind: 3, solar: 6, geothermal: 2, biomass: 2 },
    max: { wind: 12, solar: 20, geothermal: 6, biomass: 5 },
  },
  {
    id: 'boulder', name: 'Boulder', state: 'Colorado', lat: 40.02, lon: -105.27, offset: -7,
    budget: 300, target: 5250, land: 80, scale: 0.25,
    initial: { wind: 3, solar: 6, geothermal: 1, biomass: 2 },
    max: { wind: 9, solar: 14, geothermal: 3, biomass: 3 },
  },
  {
    id: 'vegas', name: 'Las Vegas', state: 'Nevada', lat: 36.17, lon: -115.14, offset: -8,
    budget: 2000, target: 51500, land: 640, scale: 2,
    initial: { wind: 2, solar: 9, geothermal: 2, biomass: 1 },
    max: { wind: 9, solar: 16, geothermal: 6, biomass: 4 },
  },
  {
    id: 'oakridge', name: 'Oak Ridge', state: 'Tennessee', lat: 36.01, lon: -84.27, offset: -5,
    budget: 150, target: 8525, land: 47, scale: 0.25,
    initial: { wind: 1, solar: 3, geothermal: 1, biomass: 6 },
    max: { wind: 5, solar: 8, geothermal: 2, biomass: 10 },
  },
  {
    id: 'la', name: 'Los Angeles', state: 'California', lat: 34.05, lon: -118.24, offset: -8,
    budget: 2500, target: 84000, land: 750, scale: 3,
    initial: { wind: 2, solar: 7, geothermal: 2, biomass: 2 },
    max: { wind: 9, solar: 14, geothermal: 4, biomass: 4 },
  },
];

// Classroom assumptions. All four technologies can be upgraded independently.
// The third tier preserves the original equipment, prices and scores.
export const standardQuality = Object.freeze({ wind: 3, solar: 3, geothermal: 3, biomass: 3 });
const tiers = [
  // Cost and capacity as percentages, wind speeds in m/s.
  { price: 70,  cutIn: 4,    rated: 14,   solar: 70,  lowLight: -18, geothermal: 65,  biomass: 72 },
  { price: 85,  cutIn: 3.5,  rated: 13,   solar: 86,  lowLight: -8,  geothermal: 84,  biomass: 87 },
  { price: 100, cutIn: 3,    rated: 12,   solar: 100, lowLight: 0,   geothermal: 100, biomass: 100 },
  { price: 120, cutIn: 2.75, rated: 11.5, solar: 114, lowLight: 5,   geothermal: 114, biomass: 111 },
  { price: 150, cutIn: 2.5,  rated: 11,   solar: 124, lowLight: 8,   geothermal: 126, biomass: 120 },
];

export function sourcesFor(city, quality = standardQuality) {
  if (!validateQuality(quality)) throw new RangeError('Invalid equipment quality');
  return projects.map(({ id, name, cost, land, capacity }) => {
    const level = quality[id];
    const tier = tiers[level - 1];
    return {
      id, name, level, cost: cost * city.scale * tier.price / 100, land: land * city.scale,
      capacity: capacity * city.scale * (tier[id] ?? 100) / 100,
      ...(id === 'wind' && { cutIn: tier.cutIn, rated: tier.rated }),
      ...(id === 'solar' && { lowLight: tier.lowLight }),
    };
  });
}

function choices(values, min, max) {
  return Boolean(values && typeof values === 'object' && !Array.isArray(values)
    && Object.keys(values).length === projects.length
    && projects.every(({ id }) => Object.hasOwn(values, id) && Number.isInteger(values[id])
      && values[id] >= min && values[id] <= max(id)));
}

export function validateMix(cityId, mix) {
  const city = cities.find(c => c.id === cityId);
  return Boolean(city && choices(mix, 0, id => city.max[id]));
}

export function validateQuality(quality) {
  return choices(quality, 1, () => tiers.length);
}

// Simplified turbine power curve. Round each project's output to integer kW.
function power([wind, solar], { wind: speed, solar: radiation }) {
  const start = (wind.cutIn * 100) ** 3;
  const span = (wind.rated * 100) ** 3 - start;
  const solarKW = Math.round(solar.capacity * 1000);
  return {
    wind: speed.map(v => {
      if (v < wind.cutIn || v >= 25) return 0;
      if (v >= wind.rated) return wind.capacity * 1000;
      const cm = Math.round(v * 100);
      return Math.round(wind.capacity * 1000 * (cm ** 3 - start) / span);
    }),
    solar: radiation.map(value => {
      const w = Math.min(1000, value);
      // Low-light response tapers to zero adjustment at full irradiance.
      return Math.round(solarKW * w * (100000 + solar.lowLight * (1000 - w)) / 100000000);
    }),
  };
}

// Cache five profiles per city. Each design selects the appropriate wind
// and solar curves independently, including when their levels differ.
const profiles = new Map(cities.map(c => [c.id, tiers.map((_, i) =>
  power(sourcesFor(c, { ...standardQuality, wind: i + 1, solar: i + 1 }), weather[c.id]))]));
export const daysPerMonth = [31,28,31,30,31,30,31,31,30,31,30,31];
const firstHour = (31 + 28 + 31 + 30 + 31 + 14) * 24; // June 15, 00:00 local standard time
const periodHours = 14 * 24;

// This is Gridcraft's comparison rubric. Every ranked plan uses the same
// dates. Only wind, solar and geothermal earn avoided CO2 credit.
function fortnight(cost, production, biomass) {
  const tons = (production - biomass) * 0.81 / 2000; // 0.81 lb/kWh, US short tons
  const periodCost = cost * 1e6 * 14 / (25 * 365);
  const centsPerTon = tons > 0 ? Math.round(100 * periodCost / tons) : null;
  return { production, tons, centsPerTon };
}

function output(sources, mix, profile) {
  // Sum integer $100,000 increments before comparing with the city budget.
  const cost = sources.reduce((sum, s) => sum + mix[s.id] * Math.round(s.cost * 10), 0) / 10;
  const land = sources.reduce((sum, s) => sum + mix[s.id] * s.land, 0);
  const bySource = {};
  const hourly = Array(profile.wind.length).fill(0);
  for (const { id, capacity } of sources) {
    const kW = Math.round(capacity * 1000);
    const curve = profile[id];
    bySource[id] = hourly.map((_, i) => mix[id] * (curve ? curve[i] : kW));
    for (let i = 0; i < hourly.length; i++) hourly[i] += bySource[id][i];
  }
  return { cost, land, hourly, bySource };
}

const sum = values => values.reduce((total, n) => total + n, 0);

export function simulate(cityId, mix, quality = standardQuality) {
  if (!validateMix(cityId, mix)) throw new RangeError('Invalid city or energy mix');
  const city = cities.find(c => c.id === cityId);
  const sources = sourcesFor(city, quality);
  const curves = profiles.get(cityId);
  const { cost, land, hourly, bySource } = output(sources, mix, {
    wind: curves[quality.wind - 1].wind, solar: curves[quality.solar - 1].solar,
  });
  const valid = cost <= city.budget && land <= city.land;
  let start = 0;
  const monthly = daysPerMonth.map(days => {
    const end = start + days * 24;
    const kWh = sum(hourly.slice(start, end));
    start = end;
    return kWh;
  });
  const monthsMet = monthly.filter(kWh => kWh >= city.target * 1000).length;
  const period = sum(hourly.slice(firstHour, firstHour + periodHours));
  return {
    cost, land, valid, hourly, bySource, monthly, monthsMet, met: monthsMet === 12,
    ...fortnight(cost, period, bySource.biomass[firstHour] * periodHours),
  };
}

// Recent weather is for comparison only and never used for ranking.
export function compareWeather(city, mix, recent, quality = standardQuality) {
  if (!validateMix(city.id, mix)) throw new RangeError('Invalid city or energy mix');
  if (recent.wind.length !== periodHours || recent.solar.length !== periodHours) {
    throw new RangeError('Expected 14 complete days');
  }
  const sources = sourcesFor(city, quality);
  const { cost, hourly, bySource } = output(sources, mix, power(sources, recent));
  return fortnight(cost, sum(hourly), sum(bySource.biomass));
}
