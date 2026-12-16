import { cities, validateMix, validateQuality } from './model.js?v=545f6910647f';

const sources = ['wind', 'solar', 'geothermal', 'biomass'];
const site = 'https://skalthoff.github.io/gridcraft/';

// Only the inputs travel with the link. Each recipient recalculates the result.
export function designLink(city, mix, quality, day) {
  const counts = sources.map(id => mix[id]).join('-');
  const levels = sources.map(id => quality[id]).join('');
  return `${site}#design=${city}/${counts}/${levels}/${day}`;
}

export function readDesign(link) {
  const hash = link.startsWith(site) ? link.slice(site.length) : link;
  const match = /^#design=([a-z]+)\/(\d{1,2}-\d{1,2}-\d{1,2}-\d{1,2})\/([1-5]{4})\/(\d{1,3})$/.exec(hash);
  if (!match) return null;
  const [, id, counts, levels, day] = match;
  const unpack = values => Object.fromEntries(sources.map((key, i) => [key, Number(values[i])]));
  const mix = unpack(counts.split('-'));
  const quality = unpack(levels);
  if (!validateMix(id, mix) || !validateQuality(quality) || Number(day) >= 365) return null;
  return { city: cities.find(c => c.id === id), mix, quality, day: Number(day) };
}
