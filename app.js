import { weather } from './weather.js?v=545f6910647f';
import { cities, sourcesFor, simulate, compareWeather, daysPerMonth, standardQuality } from './model.js?v=545f6910647f';
import { designLink, readDesign } from './design.js?v=545f6910647f';
import { loadRecentWeather } from './recent.js?v=545f6910647f';

const classroom = document.documentElement.hasAttribute('data-classroom');
const worker = 'https://gridcraft-leaderboard.skalthoff.workers.dev';
const leaderboardOrigin = !classroom && document.documentElement.dataset.leaderboard === worker ? worker : '';
const hasLeaderboard = classroom || Boolean(leaderboardOrigin);
const $ = selector => document.querySelector(selector);
const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const number = n => Math.round(n).toLocaleString('en-US');
const money = amount => `$${amount.toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const price = cents => cents === null ? '—' : dollars.format(cents / 100);
const time = h => `${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}`;
const mwh = kwh => number(kwh / 1000) + ' MWh';
const exactMWh = kwh => (kwh / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 });
const units = n => `${n} ${n === 1 ? 'unit' : 'units'}`;
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const shortMonth = i => months[i].slice(0, 3);
const dayLabel = day => new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
}).format(new Date(day));
const drafts = new Map(cities.map(city => [city.id, {
  mix: { ...city.initial }, quality: { ...standardQuality },
}]));
const saved = new Map();
const daySum = (values, day = dayIndex) => values.slice(day * 24, (day + 1) * 24).reduce((a, b) => a + b, 0);
const clues = {
  tucson: 'How does the output of a solar unit change between June and December? Plan for the weaker month.',
  boulder: 'Compare winter sunlight and wind. How much steady power do you need during a cloudy week?',
  vegas: 'Long sunny days boost summer output. Will the same mix still meet the winter target?',
  oakridge: 'The budget is tight. Compare a steady biomass plant with the emissions savings from wind and solar.',
  la: 'This city needs the most energy. Which mix will fit on the available land?',
};
const positions = {
  tucson: [21.221,70.89], boulder: [34.352,43.541], vegas: [14.893,53.733],
  oakridge: [73.376,57.988], la: [7.96,59.576],
};
const photos = {
  tucson: {
    title: 'View of Tucson from Sentinel Peak Wide', author: 'John Diebolt',
    source: 'https://commons.wikimedia.org/wiki/File:View_of_Tucson_from_Sentinel_Peak_Wide.jpg',
    license: 'CC0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
  boulder: {
    title: 'Boulder from Red Rocks Park', author: 'Wendell Smith',
    source: 'https://commons.wikimedia.org/wiki/File:Boulder_from_Red_Rocks_Park_-_panoramio.jpg',
    license: 'CC BY 3.0', terms: 'https://creativecommons.org/licenses/by/3.0/',
  },
  vegas: {
    title: 'Vegas Skyline, Day', author: 'Steven Waggener',
    source: 'https://commons.wikimedia.org/wiki/File:Vegas_Skyline,_Day.jpg',
    license: 'CC BY-SA 4.0', terms: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
  oakridge: {
    title: 'Aerial view of ORNL main campus', author: 'Oak Ridge National Laboratory',
    source: 'https://commons.wikimedia.org/wiki/File:Aerial_view_of_ORNL_main_campus_(9720496898).jpg',
    license: 'CC BY 2.0', terms: 'https://creativecommons.org/licenses/by/2.0/',
  },
  la: {
    title: 'Downtown Los Angeles', author: 'Linda Pomerantz Zhang',
    source: 'https://unsplash.com/photos/city-skyline-under-blue-sky-during-daytime-u5ul0b-59-k',
    license: 'Unsplash License', terms: 'https://unsplash.com/license',
  },
};
const yearStart = Date.UTC(2023, 0, 1);
const dayMs = 86400000;
const date = $('#date');
let dayIndex = (date.valueAsNumber - yearStart) / dayMs;
let dayHours;
let city = cities[0];
let { mix, quality } = drafts.get(city.id);
let plan;

const monthStrip = $('#month-strip');
const segments = months.map(() => monthStrip.appendChild(document.createElement('span')));

for (const { id, name } of sourcesFor(city)) {
  const row = document.createElement('div');
  row.className = `source ${id}`;
  row.innerHTML = `
    <svg class="art" aria-hidden="true"><use href="#${id}-art"/></svg>
    <button class="equipment" aria-haspopup="dialog">
      <strong>${name}</strong><small></small><span></span>
    </button>
    <label for="${id}">Units</label>
    <input id="${id}" aria-label="${name} units" class="slider" type="range" min="0" step="1">
    <div class="stepper">
      <button aria-label="Remove one ${id} unit">${icon('minus')}</button>
      <output for="${id}"></output>
      <button aria-label="Add one ${id} unit">${icon('plus')}</button>
    </div>
    <label for="${id}-quality">Quality</label>
    <input id="${id}-quality" aria-label="${name} quality" class="slider quality" type="range" min="1" max="5" step="1">
    <output class="level" for="${id}-quality"></output>`;
  $('#controls').append(row);
  const input = row.querySelector('input');
  const level = row.querySelector('.quality');
  const [minus, plus] = row.querySelectorAll('.stepper button');
  minus.onclick = () => setQuantity(mix[id] - 1);
  plus.onclick = () => setQuantity(mix[id] + 1);
  input.oninput = () => setQuantity(input.valueAsNumber);
  level.oninput = () => {
    quality[id] = level.valueAsNumber;
    update();
  };
  row.querySelector('.equipment').onclick = () => equipmentGuide(id);

  function setQuantity(count) {
    mix[id] = count;
    update();
  }
}

function selectCity(next) {
  city = next;
  $('#weather-day').value = '';
  ({ mix, quality } = drafts.get(city.id));
  $('#city-name').textContent = city.name;
  $('#challenge').textContent = city.state;
  $('#target').textContent = number(city.target) + ' MWh';
  $('#area-limit').textContent = city.land;
  $('#choose').setAttribute('aria-label', `Change city, currently ${city.name}`);
  $('#landscape').src = `./assets/${city.id}.jpg`;
  $('#photo-credit').textContent = photos[city.id].author;
  $('#photo-credit').href = photos[city.id].source;
  $('#limit').textContent = money(city.budget);
  update();
}

function update() {
  for (const { id, cost, land, capacity, cutIn } of sourcesFor(city, quality)) {
    const slider = $('#' + id);
    const row = slider.parentElement;
    const equipment = row.querySelector('.equipment');
    equipment.querySelector('small').textContent = `${money(cost)} · ${land} ha`;
    equipment.querySelector('span').textContent = id === 'wind' ? `Starts at ${cutIn} m/s`
      : `${capacity} MW ${id === 'solar' ? 'peak' : 'steady'}`;
    equipment.title = `One unit costs ${money(cost)} and uses ${land} ha. See all five quality levels.`;
    slider.max = city.max[id];
    slider.value = mix[id];
    slider.style.setProperty('--value', 100 * mix[id] / city.max[id] + '%');
    slider.setAttribute('aria-valuetext', `${mix[id]} of ${city.max[id]} units`);
    row.querySelector('output').value = mix[id];
    const level = row.querySelector('.quality');
    level.value = quality[id];
    level.setAttribute('aria-valuetext', `Level ${quality[id]} of 5`);
    level.style.setProperty('--value', (quality[id] - 1) * 25 + '%');
    row.querySelector('.level').value = quality[id] + ' / 5';
    const [minus, plus] = row.querySelectorAll('.stepper button');
    minus.disabled = mix[id] === 0;
    plus.disabled = mix[id] === city.max[id];
  }
  plan = simulate(city.id, mix, quality);
  $('#compare').textContent = saved.has(city.id) ? 'Compare designs' : 'Save design';
  $('#saved-key').hidden = !saved.has(city.id);
  const excess = plan.cost - city.budget;
  $('#cost').textContent = money(plan.cost);
  $('#spending').style.width = Math.min(100, 100 * plan.cost / city.budget) + '%';
  $('.budget').classList.toggle('over', excess > 0);
  $('#area-used').textContent = number(plan.land);
  $('#footprint').style.width = Math.min(100, 100 * plan.land / city.land) + '%';
  const overLand = plan.land - city.land;
  $('.land').classList.toggle('over', overLand > 0);
  const issues = [];
  if (excess > 0) issues.push(`${money(excess)} over budget`);
  if (overLand > 0) issues.push(`${number(overLand)} ha over the land limit`);
  $('#warning').hidden = plan.valid;
  $('#warning').textContent = issues.join(' · ');
  $('#run').disabled = !plan.valid;
  $('#coverage').textContent = plan.monthsMet + ' / 12';
  const missed = [];
  plan.monthly.forEach((kwh, i) => {
    const met = kwh >= city.target * 1000;
    segments[i].classList.toggle('met', met);
    if (!met) missed.push(shortMonth(i));
  });
  monthStrip.title = missed.length ? 'Below target in ' + missed.join(', ') : 'Every month meets the target';
  monthStrip.setAttribute('aria-label', monthStrip.title);
  selectDay(dayIndex);
}

function selectDay(index) {
  if (index !== dayIndex) $('#weather-day').value = '';
  if (Number.isInteger(index) && index >= 0 && index < 365) dayIndex = index;
  date.valueAsNumber = yearStart + dayIndex * dayMs;
  $('#prev').disabled = dayIndex === 0;
  $('#next').disabled = dayIndex === 364;
  const local = weather[city.id];
  $('#wind-day').textContent = (daySum(local.wind) / 24).toFixed(1);
  $('#solar-day').textContent = (daySum(local.solar) / 1000).toFixed(2);
  $('#energy-day').textContent = number(daySum(plan.hourly) / 1000);
  const previous = saved.get(city.id)?.plan;
  const pace = city.target / (24 * daysPerMonth[date.valueAsDate.getUTCMonth()]);
  dayHours = plan.hourly.slice(dayIndex * 24, (dayIndex + 1) * 24)
    .map((kW, i) => ({ production: kW / 1000, pace,
      saved: previous ? previous.hourly[dayIndex * 24 + i] / 1000 : null }));
  drawChart();
}
date.onchange = () => selectDay((date.valueAsNumber - yearStart) / dayMs);
$('#prev').onclick = () => selectDay(dayIndex - 1);
$('#next').onclick = () => selectDay(dayIndex + 1);
$('#weather-day').onchange = event => {
  if (!event.target.value) return;
  const selected = event.target.value;
  const [kind, extreme] = selected.split('-');
  const days = Array.from({ length: 365 }, (_, i) => daySum(weather[city.id][kind], i));
  selectDay(days.indexOf(extreme === 'max' ? Math.max(...days) : Math.min(...days)));
  event.target.value = selected;
};

$('#restore').onclick = () => {
  Object.assign(mix, city.initial);
  Object.assign(quality, standardQuality);
  update();
};

// Smooth between the hourly samples without overshooting a local high or low.
function line(points) {
  const slope = i => points[i + 1][1] - points[i][1];
  const tangent = i => {
    if (i === 0) return slope(0);
    if (i === points.length - 1) return slope(i - 1);
    const a = slope(i - 1), b = slope(i);
    return a * b > 0 ? (2 * a * b) / (a + b) : 0;
  };
  let path = 'M' + points[0];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1], [x1, y1] = points[i];
    const dx = (x1 - x0) / 3;
    path += ` C${x0 + dx} ${y0 + tangent(i - 1) / 3},${x1 - dx} ${y1 - tangent(i) / 3},${x1} ${y1}`;
  }
  return path;
}

const plot = $('.plot');
const probe = $('#probe');
const tooltip = $('#tooltip');

function hideReading() {
  tooltip.hidden = true;
  $('#point')?.setAttribute('visibility', 'hidden');
}
document.addEventListener('pointerdown', event => {
  if (event.target !== probe && !tooltip.hidden) hideReading();
});
probe.onblur = probe.onpointercancel = hideReading;
probe.onpointerleave = event => {
  // Touch screens dispatch pointerleave immediately after lifting a finger.
  if (event.pointerType === 'mouse') hideReading();
};
probe.onkeydown = event => {
  if (event.key === 'Escape') hideReading();
};

function drawChart() {
  const width = plot.clientWidth, height = plot.clientHeight;
  const top = 16, bottom = height - 30, left = 39, right = width - 11;
  const peak = Math.max(...dayHours.flatMap(h => [h.pace, h.production, h.saved ?? 0]));
  const step = [2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 125, 150, 200, 250].find(n => n * 4 >= peak);
  const x = hour => left + (right - left) * hour / 23;
  const y = mw => bottom - (bottom - top) * mw / (4 * step);
  const series = key => line(dayHours.map((h, i) => [x(i), y(h[key])]));
  const gen = series('production');
  let html = '';
  for (let i = 0; i <= 4; i++) {
    const cy = y(step * i);
    html += `<path d="M${left} ${cy}H${right}" stroke="#dfe7ec" stroke-width="1" ${i ? 'stroke-dasharray="4 4"' : ''}/>
      <text x="${left - 12}" y="${cy + 4}" text-anchor="end">${i * step}</text>`;
  }
  html += `<text x="${left - 12}" y="${top - 14}" text-anchor="end">MW</text>`;
  for (const hour of (width < 395 ? [0, 6, 12, 18, 23] : [0, 4, 8, 12, 16, 20, 23])) {
    const end = hour === 23;
    html += `<text x="${end ? width - 1 : x(hour)}" y="${height - 2}" text-anchor="${end ? 'end' : 'middle'}">${time(hour)}</text>`;
  }
  $('#chart-area').innerHTML = html + `
    <path d="${gen} V${bottom} H${left}Z" fill="var(--green)" fill-opacity=".09"/>
    <path d="${gen}" stroke="var(--green)" stroke-width="3.2"/>
    <path d="${series('pace')}" stroke="#50657e" stroke-width="2.5" stroke-dasharray="6 6"/>
    ${saved.has(city.id) ? `<path d="${series('saved')}" stroke="#805ac0" stroke-width="2.5" stroke-dasharray="3 5"/>` : ''}
    <g id="point" visibility="hidden">
      <path d="M0 ${top}V${bottom}" stroke="#678693" stroke-width="1"/>
      <circle r="5" stroke="white" fill="#50657e"/>
      <circle r="5" stroke="white" fill="var(--green)"/>
    </g>`;
  probe.oninput = () => inspect(true);
  probe.onfocus = () => inspect(true);
  probe.onpointermove = probe.onpointerup = event => {
    const offset = event.clientX - plot.getBoundingClientRect().left;
    probe.value = Math.round((offset - left) * 23 / (right - left));
    inspect(true);
  };
  inspect(false);

  function inspect(show) {
    const i = probe.valueAsNumber;
    const hour = dayHours[i];
    const t = dayIndex * 24 + i;
    const local = weather[city.id];
    const mw = value => +value.toFixed(2) + ' MW';
    const totals = [
      [time(i), mw(hour.production)],
      ...(hour.saved === null ? [] : [['Saved', mw(hour.saved)]]),
      ['Target pace', mw(hour.pace)],
    ];
    const sources = [
      ['Wind', mw(plan.bySource.wind[t] / 1000), local.wind[t].toFixed(1) + ' m/s'],
      ['Solar', mw(plan.bySource.solar[t] / 1000), local.solar[t] + ' W/m²'],
      ['Geothermal', mw(plan.bySource.geothermal[t] / 1000)],
      ['Biomass', mw(plan.bySource.biomass[t] / 1000)],
    ];
    probe.setAttribute('aria-valuetext', [...totals, ...sources].map(row => row.join(' ')).join(', '));
    tooltip.hidden = !show;
    $('#point').setAttribute('visibility', show ? 'visible' : 'hidden');
    if (!show) return;
    $('#point').setAttribute('transform', `translate(${x(i)} 0)`);
    $('#point circle').setAttribute('cy', y(hour.pace));
    $('#point circle:last-child').setAttribute('cy', y(hour.production));
    const group = items => '<div>' + items.map(([label, value, detail]) =>
      `<div class="row"><span>${label}${detail ? `<small>${detail}</small>` : ''}</span><b>${value}</b></div>`).join('') + '</div>';
    tooltip.innerHTML = group(totals) + group(sources);
    const side = i < 11 ? 12 : -tooltip.offsetWidth - 12;
    tooltip.style.setProperty('--tip-x', Math.max(0, Math.min(width - tooltip.offsetWidth, x(i) + side)) + 'px');
  }
}
new ResizeObserver(drawChart).observe(plot);

const dialog = $('dialog');
const content = $('#content');
function show(title, html) {
  $('#dialog-title').textContent = title;
  content.innerHTML = html;
  if (!dialog.open) dialog.showModal();
  $('#dismiss').focus({ preventScroll: true });
  dialog.scrollTop = 0;
}

$('#dismiss').onclick = () => dialog.close();
dialog.addEventListener('close', () => {
  if (!dialog.open) content.replaceChildren();
});
dialog.onclick = event => {
  if (event.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) {
    dialog.close();
  }
};

function openDesign(design) {
  drafts.set(design.city.id, { mix: design.mix, quality: design.quality });
  dayIndex = design.day;
  selectCity(design.city);
  dialog.close();
}

function openHash() {
  if (!location.hash.startsWith('#design=')) return;
  const design = readDesign(location.hash);
  if (design) openDesign(design);
  else show('Invalid design link', '<p>Check that you copied the whole link. Your current design is unchanged.</p>');
}

selectCity(city);
openHash();
window.addEventListener('hashchange', openHash);

function shareDesign() {
  show('Share design', `
    <p>Anyone with this link can open your ${city.name} design and run the simulation. It includes the date and equipment settings. Scores are recalculated when the design opens.</p>
    <label class="link-label" for="design-url">Design link</label>
    <input class="link-field" id="design-url" readonly>
    <div class="buttons"><button class="primary" id="copy-link">Copy link</button></div>
    <p class="credit" id="copy-status" role="status"></p>
    ${classroom ? `<form id="import">
      <label for="shared">Open a student’s design</label>
      <input class="link-field" id="shared" type="text" placeholder="Paste a Gridcraft link" required autocomplete="off">
      <p class="error" role="alert"></p>
      <button type="submit" class="secondary">Open design</button>
    </form>` : leaderboardOrigin
      ? '<p class="credit">Sharing a link leaves out your student code. To post a score, run the simulation and choose Submit score.</p>'
      : '<p class="credit">For class credit, send the link to your teacher. This site does not collect student codes or post scores.</p>'}`);
  const link = $('#design-url');
  link.value = designLink(city.id, mix, quality, dayIndex);
  link.onclick = () => link.select();
  $('#copy-link').onclick = async () => {
    const status = $('#copy-status');
    try {
      await navigator.clipboard.writeText(link.value);
      status.textContent = 'Link copied.';
    } catch {
      link.select();
      status.textContent = 'Copy the selected link using your browser’s Copy command.';
    }
  };
  if (classroom) $('#import').onsubmit = event => {
    event.preventDefault();
    const design = readDesign($('#shared').value.trim());
    if (design) openDesign(design);
    else $('#import .error').textContent = 'Paste a complete Gridcraft design link.';
  };
}
$('#share').onclick = shareDesign;

$('#map-button').onclick = $('#choose').onclick = () => {
  show('Choose a city', `
    <div class="city-picker">
      <div class="map">
        <img src="./assets/us.svg" width="800" height="500" alt="Contiguous United States">
        ${cities.map((c, i) => {
          const [x, y] = positions[c.id];
          return `<button class="marker" data-id="${c.id}" title="${c.name}, ${c.state}" aria-label="${i + 1}. ${c.name}, ${c.state}"
            aria-pressed="${city === c}" style="left:${x}%;top:${y}%">${i + 1}</button>`;
        }).join('')}
      </div>
      ${table(['City', 'Budget', 'Land', 'MWh/<wbr>month'], cities.map((c, i) => [
        `<button class="location" data-id="${c.id}" aria-pressed="${city === c}">
          <span>${i + 1}</span>${c.name}
        </button>`,
        money(c.budget), c.land + ' ha', number(c.target),
      ]), 'Available budget, land and monthly target')}
    </div>
    <p class="credit">Your designs stay here until you reload.</p>`);
  for (const button of content.querySelectorAll('[data-id]')) {
    button.onclick = () => {
      selectCity(cities.find(c => c.id === button.dataset.id));
      dialog.close();
    };
  }
};

$('#help').onclick = () => {
  show('How to play', `
    <h3>1. Choose your city</h3>
    <p>Select the city name to open the map. Check your monthly energy goal, budget in millions of dollars ($M) and land in hectares (ha).</p>
    <h3>2. Build your energy mix</h3>
    <p><b>Units</b> sets the number of projects. <b>Quality</b> sets the equipment level for every unit of that source. Level 3 is standard. Upgrades cost more and use the same land. Select a source name to compare levels.</p>
    <h3>3. Run the year</h3>
    <p>Choose <b>Run simulation</b> to test all 12 months of 2023. One month’s surplus cannot cover another month’s shortfall. Stay within both limits and aim for the lowest cost per ton of CO₂ saved.</p>
    <details><summary>Read the weather chart</summary>
      <p>Use <b>Weather days</b> to find a calm or sunny day. Inspect an hour for wind, sunlight and power from each source. One megawatt (MW) sustained for one hour generates one megawatt-hour (MWh).</p>
      <p>The dashed line is the average power needed that month. You can dip below it if you make up the difference in the same month.</p>
    </details>
    <details><summary>Compare and share designs</summary>
      <p>Choose <b>Save design</b>, change your mix, then select <b>Compare designs</b>. The dotted line shows your saved plan on the same day. Each city keeps one saved design until you reload.</p>
      <p>Choose <b>Share</b> to keep a link to your current plan. Anyone with the link can try it. The link leaves out your code and score.</p>
      ${classroom ? '<p>To open a shared link here, choose Share and paste it into the student design field.</p>' : ''}
    </details>
    <details><summary>Class scores and rankings</summary>
      <p>Everyone uses June 15–28, 2023 for scoring. Wind, solar and geothermal earn CO₂ savings. Biomass counts toward monthly energy goals only. Recent weather is for practice.</p>
      ${hasLeaderboard
        ? '<p>Practice without a code. To post a qualifying plan, choose <b>Submit score</b> and enter the private code from your teacher. The leaderboard keeps your best score per city under your assigned nickname.</p>'
        : '<p>Choose Share to copy a link to your design and send it to your teacher.</p>'}
    </details>
    <p class="credit">Weather adapted from <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (ERA5).</p>`);
};

function table(head, rows, label, scrollable = false) {
  const region = scrollable ? ` tabindex="0" role="region" aria-label="${label}"` : '';
  return `<div class="table-box"${region}><table aria-label="${label}">
    <thead><tr>${head.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr>${r.map(v => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

function equipmentGuide(id) {
  const levels = [1, 2, 3, 4, 5].map(level =>
    sourcesFor(city, { ...quality, [id]: level }).find(s => s.id === id));
  const { name, land } = levels[0];
  const guidance = {
    wind: 'Better turbines start spinning in lighter wind and reach full output sooner. All stop at 25 m/s.',
    solar: 'Better panels raise peak power and convert more of the sunlight on dim days. At night, every level produces zero.',
    geothermal: 'More efficient plants deliver more power from the same site, day and night. Try replacing one plant with an upgrade to the others.',
    biomass: 'Higher levels get more power from the same fuel supply. Biomass counts toward monthly targets but earns no CO₂ savings.',
  };
  const performance = s => id === 'wind' ? `${s.cutIn}–${s.rated} m/s`
    : id === 'solar' ? `${s.capacity} MW peak` : `${s.capacity} MW`;
  show(`${name} equipment`, `
    <p>${guidance[id]}</p>
    <p>One unit uses ${land} ha in ${city.name}. Level 3 is standard.</p>
    ${table(['Quality', 'Per unit', id === 'wind' ? 'Start to full power' : 'Output'],
      levels.map(s => [s.level === quality[id] ? `<b>${s.level} · Current</b>` : s.level,
        money(s.cost), performance(s)]), name + ' performance')}
    <h3>Current contribution</h3>
    <p>${units(mix[id])} at level ${quality[id]} · ${money(mix[id] * levels[quality[id] - 1].cost)}
      · ${mwh(daySum(plan.bySource[id]))} on ${dayLabel(date.value)}.</p>`);
}

function saveDesign() {
  saved.set(city.id, { mix: { ...mix }, quality: { ...quality }, plan });
  update();
}

$('#compare').onclick = () => {
  const previous = saved.get(city.id);
  if (!previous) return saveDesign();
  const current = { mix, quality, plan };
  const pair = [previous, current];
  const metric = (name, format) => [name, ...pair.map(design => format(design.plan))];
  const sources = sourcesFor(city);
  const status = p => !p.valid ? 'Over limits' : !p.met ? 'Shortfall' : p.centsPerTon === null ? 'No savings' : 'Qualifies';
  const same = sources.every(({ id }) => previous.mix[id] === mix[id] && previous.quality[id] === quality[id]);
  show('Compare designs', `
    <p>${same ? 'Both designs are identical. Change a unit count or quality level to see the difference.'
      : `${city.name} · Both designs use 2023 weather and the same ${number(city.target)} MWh monthly goal.`}</p>
    ${table(['Measure', 'Saved', 'Current'], [
      metric('Eligibility', status),
      metric('Budget', p => money(p.cost)),
      metric('Land', p => p.land + ' ha'),
      metric('Months met', p => p.monthsMet + ' / 12'),
      metric('Lowest month <small>MWh</small>', p => {
        const low = Math.min(...p.monthly);
        return shortMonth(p.monthly.indexOf(low)) + '<small>' + exactMWh(low) + '</small>';
      }),
      metric('CO₂ saved <small>US tons</small>', p => number(p.tons)),
      metric('Cost per ton', p => price(p.centsPerTon)),
    ], 'Design results')}
    <p class="credit">CO₂ savings and cost per ton use June 15–28, 2023.</p>
    <h3>Production on ${dayLabel(date.value)}</h3>
    ${table(['Source', 'Saved', 'Current'], [
      ...sources.map(({ id, name }) => [name, ...pair.map(d =>
        `${mwh(daySum(d.plan.bySource[id]))}<small>${units(d.mix[id])} · Q${d.quality[id]}</small>`)]),
      metric('Total', p => mwh(daySum(p.hourly))),
    ], 'Production by source')}
    <details><summary>Compare every month</summary>
      ${table(['Month', 'Saved (MWh)', 'Current (MWh)'], months.map((name, i) =>
        metric(shortMonth(i), p => `${exactMWh(p.monthly[i])}<small>${p.monthly[i] >= city.target * 1000 ? 'Met' : 'Missed'}</small>`)),
        'Monthly comparison', true)}
    </details>
    <p class="credit">Q is equipment quality. Reloading clears your saved design. Use Share to keep a link.</p>
    <button id="clear-saved">Clear saved design</button>
    <div class="buttons report-actions">
      <button class="secondary" id="replace">Replace saved</button>
      <button class="primary" id="swap">Swap designs</button>
    </div>`);
  $('#swap').onclick = () => {
    saved.set(city.id, current);
    drafts.set(city.id, { mix: previous.mix, quality: previous.quality });
    selectCity(city);
    dialog.close();
  };
  $('#replace').onclick = () => { saveDesign(); dialog.close(); };
  $('#clear-saved').onclick = () => { saved.delete(city.id); update(); dialog.close(); };
};

function classRequest(path, options) {
  return fetch(leaderboardOrigin + '/api/' + path, {
    credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(12_000), ...options,
  });
}

function enterScore() {
  show('Submit score', `
    <p>Your ${city.name} design costs <b>${price(plan.centsPerTon)} per ton of CO₂ saved</b>. Only your best qualifying score for this city counts.</p>
    <form>
      <label for="code">Student code</label>
      <input id="code" type="password" autocomplete="off" required placeholder="XXXX-XXXX-XXXX" maxlength="24" aria-describedby="code-help code-error">
      <p id="code-help">Use the private code from your teacher. Your assigned nickname and score will be public.</p>
      <p id="code-error" class="error" role="alert"></p>
      <div class="buttons">
        <button class="secondary" type="button" id="back">Back</button>
        <button class="primary" type="submit">Submit score</button>
      </div>
    </form>`);
  $('#back').onclick = () => $('#run').click();
  const form = $('#content form');
  const submit = form.querySelector('[type="submit"]');
  const code = $('#code');
  const error = $('#code-error');
  code.focus();
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    if (!code.value.trim()) {
      error.textContent = 'Enter the code your teacher gave you.';
      code.focus();
      return;
    }
    submit.disabled = true;
    submit.textContent = 'Checking…';
    error.textContent = '';
    try {
      const response = await classRequest('submit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city: city.id, mix, quality, code: code.value.trim() }),
      });
      const result = await response.json();
      if (!form.isConnected || !dialog.open) return;
      if (response.ok) {
        code.value = '';
        leaderboard(city, result);
      } else {
        error.textContent = result.error || 'Could not confirm your score. Please try again.';
        if (response.status === 403) {
          code.focus();
          code.select();
        }
      }
    } catch {
      error.textContent = 'Could not confirm your score. Check your connection and try again. Resubmitting keeps your best score.';
    } finally {
      submit.disabled = false;
      submit.textContent = 'Submit score';
    }
  };
}

if (hasLeaderboard) {
  $('#board').hidden = false;
  $('#board').onclick = () => leaderboard(city);
}

function leaderboard(selected, submission) {
  show('Leaderboard', `
    <div class="board-controls">
      <select aria-label="City standings">${cities.map(c =>
        `<option value="${c.id}" ${selected === c ? 'selected' : ''}>${c.name}, ${c.state}</option>`).join('')}</select>
      <button id="refresh" class="secondary" aria-label="Refresh scores">${icon('reset')}<span>Refresh</span></button>
    </div>
    ${submission ? '<p class="notice" role="status"></p>' : ''}
    <div id="standings" aria-live="polite"></div>
    <p>Lowest cost per US ton of CO₂ saved wins. Ties share a rank. Every design must meet all 12 monthly goals. Scores use June 15–28, 2023.</p>`);
  const picker = $('.board-controls select');
  const refresh = $('#refresh');
  const notice = $('.notice');
  const box = $('#standings');
  let latest = 0;
  if (submission) {
    notice.textContent = `${submission.improved ? 'Score saved' : 'Previous best kept'} for ${submission.name}. Your best is ${price(submission.centsPerTon)} per ton.`;
  }
  picker.onchange = load;
  refresh.onclick = () => {
    if (!refresh.hasAttribute('aria-disabled')) load();
  };
  load();

  async function load() {
    const chosen = cities.find(c => c.id === picker.value);
    if (notice) notice.hidden = chosen !== selected;
    refresh.setAttribute('aria-disabled', 'true');
    box.innerHTML = '<p>Loading scores…</p>';
    // A slower response for an earlier selection must not replace this city.
    const request = ++latest;
    try {
      const response = await classRequest('leaderboard?city=' + chosen.id);
      if (!response.ok) throw new Error();
      const { entries } = await response.json();
      if (request !== latest || !box.isConnected) return;
      if (!entries.length) {
        box.innerHTML = `<div class="empty">${icon('trophy')}<h3>No scores yet</h3>
          <p>Run a qualifying ${chosen.name} design and choose <b>Submit score</b>. A private code from your teacher lets you post. You can practice without one.</p></div>`;
        return;
      }
      box.innerHTML = table(['Rank', 'Nickname', 'CO₂ tons', 'Cost/ton'],
        entries.map(() => ['', '', '', '']), 'Class standings', true);
      box.querySelectorAll('tbody tr').forEach((row, i) => {
        const entry = entries[i];
        const values = [entry.rank, entry.name, number(entry.tons), price(entry.centsPerTon)];
        values.forEach((v, j) => row.cells[j].textContent = v);
        if (submission?.name === entry.name) row.classList.add('mine');
      });
    } catch {
      if (request === latest) box.innerHTML = '<p class="error">Could not load scores. Check your connection and select Refresh.</p>';
    } finally {
      if (request === latest) refresh.removeAttribute('aria-disabled');
    }
  }
}

$('#data').onclick = () => {
  const descriptions = {
    wind: 'Varies with wind speed',
    solar: 'Generates in daylight',
    geothermal: 'Runs at a steady output',
    biomass: 'Burns fuel continuously',
  };
  const local = weather[city.id];
  const meanWind = local.wind.reduce((sum, speed) => sum + speed, 0) / local.wind.length;
  const sun = local.solar.reduce((sum, value) => sum + value, 0) / 1000;
  const photo = photos[city.id];
  show(`${city.name} data`, `
    <p>${clues[city.id]}</p>
    <dl class="worksheet">
      <div><dt>Monthly goal</dt><dd>${number(city.target)} <small>MWh</small></dd></div>
      <div><dt>Budget</dt><dd>${money(city.budget)}</dd></div>
      <div><dt>Land</dt><dd>${city.land} <small>ha</small></dd></div>
    </dl>
    <h3>Equipment at your selected quality</h3>
    ${table(['Source', 'Max units', 'Per unit'], sourcesFor(city, quality).map(s => [
      `<strong>${s.name} · Q${s.level}</strong><small>${descriptions[s.id]}</small>`,
      city.max[s.id], `${s.capacity} MW<small>${money(s.cost)} · ${s.land} ha</small>`
    ]), 'Available resources')}
    <h3>Weather in 2023</h3>
    <p>Wind at 100 meters averaged ${meanWind.toFixed(1)} m/s. Sunlight totaled ${number(sun)} kWh/m².</p>
    <details><summary>Hourly data · ${dayLabel(date.value)}</summary>
      <p>All hours use local standard time.</p>
      ${table(['Hour', 'Wind', 'Sunlight', 'Output'], dayHours.map((h, i) => {
        const t = dayIndex * 24 + i;
        return [time(i), local.wind[t].toFixed(1) + ' m/s', local.solar[t] + ' W/m²', +h.production.toFixed(2) + ' MW'];
      }), 'Hourly weather and generation', true)}
    </details>
    <p class="credit">Project sizes, prices, land and scoring are Gridcraft assumptions.</p>
    <p class="credit">Weather adapted from <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (ERA5) ·
      <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></p>
    <p class="credit">Photo · <a href="${photo.source}" target="_blank" rel="noreferrer">${photo.title}</a>
      by ${photo.author} · <a href="${photo.terms}" target="_blank" rel="noreferrer">${photo.license}</a>
      · Resized and cropped to fit</p>`);
};

function worksheet(period) {
  return `<dl class="worksheet">
    <div><dt>Energy</dt><dd>${number(period.production / 1000)} <small>MWh</small></dd></div>
    <div><dt>CO₂ saved</dt><dd>${number(period.tons)} <small>US tons</small></dd></div>
    <div><dt>Cost per ton</dt><dd>${price(period.centsPerTon)}</dd></div>
  </dl>`;
}

$('#run').onclick = () => {
  const goal = city.target * 1000;
  const rates = plan.monthly.map(kwh => 100 * kwh / goal);
  const scale = 100 / Math.max(105, ...rates);
  const worst = rates.indexOf(Math.min(...rates));
  const eligible = plan.valid && plan.met && plan.centsPerTon !== null;
  const message = !plan.met
    ? `${months[worst]} had the largest shortfall at ${exactMWh(goal - plan.monthly[worst])} MWh. Meet the goal in every month to qualify.`
    : !eligible ? 'Add wind, solar or geothermal to earn CO₂ savings and qualify.'
    : 'Your design qualifies. A lower cost per ton earns a better rank.';
  show('Annual results', `
    <div class="score-block ${eligible ? 'qualified' : ''}">
      <div class="row"><span>${city.name} · 2023</span><span>${money(plan.cost)} of ${money(city.budget)} · ${plan.land} of ${city.land} ha</span></div>
      <div class="points">${plan.monthsMet}/12 <span>months on target</span></div>
      <p>${message}</p>
    </div>
    <h3 class="month-title">Monthly output <span>Percent of ${number(city.target)} MWh</span></h3>
    <div class="months" style="--goal:${100 * scale}%" role="group" aria-label="Monthly production as a percentage of the goal">
      ${rates.map((rate, i) => `<div class="month" style="--index:${i}">
        <span class="bar ${rate < 100 ? 'short' : ''}" style="height:${rate * scale}%"></span>
        <span class="month-name">${shortMonth(i)}</span>
        <span class="month-rate" style="bottom:${rate * scale}%">${Math.floor(rate)}<span>%</span></span>
      </div>`).join('')}
    </div>
    <details><summary>Monthly energy breakdown</summary>
      ${table(['Month', 'Output (MWh)', 'vs. goal (MWh)'], plan.monthly.map((n, i) =>
        [shortMonth(i), exactMWh(n), n === goal ? '0' : n > goal
          ? `<b>+${exactMWh(n - goal)}</b>`
          : `<b class="error">−${exactMWh(goal - n)}</b>`]
      ), 'Monthly production', true)}
    </details>
    <h3 class="month-title">Class comparison <span>June 15–28, 2023</span></h3>
    ${worksheet(plan)}
    <details><summary>How Gridcraft calculates cost per ton</summary>
      <p>We spread construction cost over 25 years and divide 14 days of that cost by the estimated US tons of CO₂ saved over those days. The calculation uses unrounded energy and emissions.</p>
      <p>Wind, solar and geothermal replace electricity at <a href="https://www.eia.gov/tools/faqs/faq.php?id=74&amp;t=11" target="_blank" rel="noreferrer">0.81 lb of CO₂ per kWh</a>. Biomass receives no savings credit. One US ton is 2,000 lb.</p>
    </details>
    <button id="recent">${icon('chart')} Test the last 14 days</button>
    <div id="comparison" aria-live="polite"></div>
    ${hasLeaderboard && eligible ? '<p class="credit">Use your teacher’s private code to post a score or <button id="share-result">share this design</button> without a code.</p>' : ''}
    <div class="buttons report-actions">
      <button class="${hasLeaderboard && !eligible ? 'primary' : 'secondary'}" id="adjust">Adjust mix</button>
      ${hasLeaderboard ? `<button class="${eligible ? 'primary' : 'secondary'}" id="enter" ${eligible ? '' : 'disabled'}>${icon('trophy')} Submit score</button>`
        : `<button class="primary" id="enter">${icon('link')} Share design</button>`}
    </div>`);
  $('#adjust').onclick = () => dialog.close();
  $('#enter').onclick = hasLeaderboard ? enterScore : shareDesign;
  if ($('#share-result')) $('#share-result').onclick = shareDesign;
  $('#recent').onclick = compare;
};

async function compare() {
  const box = $('#comparison');
  const button = $('#recent');
  button.disabled = true;
  box.textContent = 'Loading recent weather…';
  try {
    let data;
    if (classroom) {
      const response = await fetch('/api/recent?city=' + city.id);
      if (!response.ok) throw new Error();
      data = await response.json();
    } else {
      data = await loadRecentWeather(city);
    }
    if (!box.isConnected) return;
    const recent = compareWeather(city, mix, data, quality);
    button.hidden = true;
    box.innerHTML = `
      <h3>Last 14 days · Unranked</h3>
      <p>${dayLabel(data.start)} to ${dayLabel(data.end)}</p>
      ${worksheet(recent)}
      ${saved.has(city.id) ? `<h3>Saved design · Same dates</h3>${worksheet(compareWeather(city,
        saved.get(city.id).mix, data, saved.get(city.id).quality))}` : ''}
      <p class="credit">Uses adapted <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> forecasts and the same Gridcraft cost and CO₂ assumptions.</p>`;
    box.scrollIntoView({ block: 'nearest' });
  } catch {
    box.textContent = 'Could not get recent weather. Your annual result is still available.';
    button.disabled = false;
  }
}
