import { weather } from './weather.js';
import { cities, sourcesFor, simulate, compareWeather, daysPerMonth, standardQuality } from './model.js';
import { designLink, readDesign } from './design.js';
import { loadRecentWeather } from './recent.js';

const classroom = document.documentElement.hasAttribute('data-classroom');
const configuredOrigin = document.documentElement.dataset.leaderboard ?? '';
const workerOrigin = /^https:\/\/gridcraft-leaderboard\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.workers\.dev$/;
const leaderboardOrigin = !classroom && workerOrigin.test(configuredOrigin) ? configuredOrigin : '';
const hasLeaderboard = classroom || Boolean(leaderboardOrigin);
const $ = selector => document.querySelector(selector);
const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const number = n => Math.round(n).toLocaleString('en-US');
const money = amount => `$${amount.toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
const price = cents => cents === null ? '—' : '$' + (cents / 100).toFixed(2);
const time = h => `${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}`;
const mwh = kwh => number(kwh / 1000) + ' MWh';
const exactMWh = kwh => (kwh / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 }) + ' MWh';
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

for (const { id, name } of sourcesFor(city)) {
  const row = document.createElement('div');
  row.className = `source ${id}`;
  row.innerHTML = `
    <svg class="art" aria-hidden="true"><use href="#${id}-art"/></svg>
    <button class="equipment" aria-label="${name} equipment details">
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
    row.querySelector('.equipment small').textContent = `${money(cost)} · ${land} ha`;
    row.querySelector('.equipment span').textContent = id === 'wind' ? `Starts at ${cutIn} m/s`
      : `${capacity} MW ${id === 'solar' ? 'peak' : 'steady'}`;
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
  $('#area-used').textContent = plan.land;
  const overLand = plan.land - city.land;
  $('#area-used').closest('.stat').classList.toggle('over', overLand > 0);
  const issues = [];
  if (excess > 0) issues.push(`${money(excess)} over budget`);
  if (overLand > 0) issues.push(`${overLand} ha over the land limit`);
  $('#warning').hidden = plan.valid;
  $('#warning').textContent = issues.join(' · ');
  $('#run').disabled = !plan.valid;
  $('#coverage').textContent = plan.monthsMet + ' / 12';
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
  probe.onpointermove = event => {
    const offset = event.clientX - plot.getBoundingClientRect().left;
    probe.value = Math.round((offset - left) * 23 / (right - left));
    inspect(true);
  };
  probe.onblur = probe.onpointerleave = () => inspect(false);
  inspect(false);

  function inspect(show) {
    const i = probe.valueAsNumber;
    const hour = dayHours[i];
    const t = dayIndex * 24 + i;
    const local = weather[city.id];
    const readings = [
      ['Generation', +hour.production.toFixed(2) + ' MW'],
      ...(hour.saved === null ? [] : [['Saved', +hour.saved.toFixed(2) + ' MW']]),
      ['Target pace', +hour.pace.toFixed(2) + ' MW'],
      [`Wind · ${local.wind[t].toFixed(1)} m/s`, +(plan.bySource.wind[t] / 1000).toFixed(2) + ' MW'],
      [`Sun · ${local.solar[t]} W/m²`, +(plan.bySource.solar[t] / 1000).toFixed(2) + ' MW'],
    ];
    probe.setAttribute('aria-valuetext', [time(i), ...readings.map(pair => pair.join(' '))].join(', '));
    tooltip.hidden = !show;
    $('#point').setAttribute('visibility', show ? 'visible' : 'hidden');
    if (!show) return;
    $('#point').setAttribute('transform', `translate(${x(i)} 0)`);
    $('#point circle').setAttribute('cy', y(hour.pace));
    $('#point circle:last-child').setAttribute('cy', y(hour.production));
    tooltip.innerHTML = `<strong>${time(i)}</strong>` + readings.map(([label, value]) =>
      `<div class="row">${label} <b>${value}</b></div>`).join('');
    tooltip.style.left = Math.max(0, Math.min(width - tooltip.offsetWidth,
      x(i) + (i < 11 ? 12 : -tooltip.offsetWidth - 12))) + 'px';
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
dialog.addEventListener('close', () => content.replaceChildren());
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

const resources = cities.map(c => {
  const values = weather[c.id];
  const meanWind = values.wind.reduce((sum, speed) => sum + speed, 0) / 8760;
  const sun = values.solar.reduce((sum, value) => sum + value, 0) / 1000;
  return { city: c, meanWind, sun };
});

$('#map-button').onclick = $('#choose').onclick = () => {
  show('Compare cities', `
    <div class="map">
      <img src="./assets/us.svg" alt="Contiguous United States">
      ${cities.map((c, i) => {
        const [x,y] = positions[c.id];
        return `<button class="marker" data-id="${c.id}" title="${c.name}, ${c.state}" aria-label="Select ${c.name}"
          aria-pressed="${city === c}" style="left:${x}%;top:${y}%">${i+1}</button>`;
      }).join('')}
    </div>
    <p>Compare the monthly production goals and budgets. Open City data for local wind and sunlight.</p>
    ${table(['City', 'Budget', 'MWh/month'], cities.map((c, i) => [
      `<button class="location" data-id="${c.id}">${i + 1}. ${c.name}</button>`,
      money(c.budget), number(c.target),
    ]), 'Monthly target and budget')}`);
  for (const button of content.querySelectorAll('[data-id]')) {
    button.onclick = () => {
      selectCity(cities.find(c => c.id === button.dataset.id));
      dialog.close();
    };
  }
};

$('#help').onclick = () => {
  show('How to play', `
    <h3>1. Pick a city</h3>
    <p>Choose a city on the map. Check City data for its budget, monthly production target and weather.</p>
    <h3>2. Build a grid</h3>
    <p>Use Units to choose how many projects to build. Quality changes the equipment in every unit of that source. Level 3 is standard. Higher levels cost more but use the same land. Select a source name to see how each level performs.</p>
    <p>Save a design, then change your mix. Choose Compare designs to see both plans for the same city. Each city holds one saved design until you reload the page.</p>
    <p>Pick a date or use Weather days to find calm, windy or low-sunlight days. Inspect the chart to see hourly wind, sunlight and generation.</p>
    <p>The dashed line shows the average power needed that month. Your output can dip below it if you make up the difference in the same month.</p>
    <h3>3. Test and improve</h3>
    <p>Test all 8,760 hours of 2023. Reach the goal in all 12 months within budget and land limits. Extra energy cannot carry over to another month.</p>
    <h3>Compare results</h3>
    <p>Compare costs per US ton of CO₂ saved using June 15–28, 2023. Lower is better. You can also test the last two weeks of weather for practice.</p>
    ${hasLeaderboard
      ? '<p>You can practice and share designs without a code. To submit a qualifying design, choose Submit score and enter the private code from your teacher. The server checks your design and keeps your best score in each city under your assigned nickname.</p>'
      : '<p>Choose Share to copy a link to your design. Send it to your teacher to have your work checked on the classroom server.</p>'}
    ${classroom ? '<p>To open a shared link, choose Share and paste it into the student design field.</p>' : ''}
    <p class="credit">Weather adapted from <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (ERA5).</p>`);
};

function table(head, rows, label) {
  return `<div class="table-box"><table aria-label="${label}">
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
    <p>Each ${city.name} unit uses ${land} ha at every level. Level 3 is standard.</p>
    ${table(['Quality', 'Per unit', id === 'wind' ? 'Start to full power' : 'Output'],
      levels.map(s => [s.level === quality[id] ? `<b>${s.level} · Current</b>` : s.level,
        money(s.cost), performance(s)]), name + ' performance')}
    <h3>Current contribution</h3>
    <p>${mix[id]} units at level ${quality[id]} cost ${money(mix[id] * levels[quality[id] - 1].cost)}
      and generate ${mwh(daySum(plan.bySource[id]))} on ${date.value}.</p>`);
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
  show('Compare designs', `
    <p>${city.name} · Same 2023 weather and monthly goal of ${number(city.target)} MWh. The dotted line shows the saved design on your hourly chart.</p>
    ${table(['Measure', 'Saved', 'Current'], [
      metric('Eligibility', status),
      metric('Budget used', p => money(p.cost)),
      metric('Land used', p => p.land + ' ha'),
      metric('Months on target', p => p.monthsMet + ' / 12'),
      metric('Lowest month', p => months[p.monthly.indexOf(Math.min(...p.monthly))] + '<small>' + exactMWh(Math.min(...p.monthly)) + '</small>'),
      metric('June CO₂ saved', p => number(p.tons) + ' tons'),
      metric('June cost per ton', p => price(p.centsPerTon)),
    ], 'Design results')}
    <h3>Production on ${date.value}</h3>
    ${table(['Source', 'Saved', 'Current'], [
      ...sources.map(({ id, name }) => [name, ...pair.map(d =>
        `${mwh(daySum(d.plan.bySource[id]))}<small>${d.mix[id]} units · Q${d.quality[id]}</small>`)]),
      metric('Total', p => mwh(daySum(p.hourly))),
    ], 'Production by source')}
    <details><summary>Compare every month</summary>
      ${table(['Month', 'Saved', 'Current'], months.map((name, i) =>
        metric(name, p => `${exactMWh(p.monthly[i])}<small>${p.monthly[i] >= city.target * 1000 ? 'Met' : 'Missed'}</small>`)),
        'Monthly comparison')}
    </details>
    <p class="credit">Q is equipment quality. June results use June 15–28. Saving is temporary for this page and does not submit a score.</p>
    <div class="buttons">
      <button class="secondary" id="replace">Replace saved</button>
      <button class="primary" id="swap">Swap designs</button>
    </div>
    <button id="clear-saved">Clear saved design</button>`);
  $('#swap').onclick = () => {
    saved.set(city.id, current);
    drafts.set(city.id, { mix: previous.mix, quality: previous.quality });
    selectCity(city);
    dialog.close();
  };
  $('#replace').onclick = () => { saveDesign(); dialog.close(); };
  $('#clear-saved').onclick = () => { saved.delete(city.id); update(); dialog.close(); };
};

function enterScore() {
  show('Submit score', `
    <p>Submit your ${city.name} design at <b>${price(plan.centsPerTon)} per ton</b>. The server checks your design and keeps your lowest qualifying cost per ton.</p>
    <form>
      <label for="code">Student code</label>
      <input id="code" type="password" autocomplete="off" required placeholder="XXXX-XXXX-XXXX" maxlength="24">
      <p>Enter only the private code from your teacher. The leaderboard shows your assigned nickname and score. You can practice and share designs without a code.</p>
      <p class="error" role="alert"></p>
      <div class="buttons">
        <button class="secondary" type="button" id="back">Back</button>
        <button class="primary" type="submit">Submit score</button>
      </div>
    </form>`);
  $('#back').onclick = () => $('#run').click();
  const form = $('form');
  const submit = form.querySelector('[type="submit"]');
  const code = $('#code');
  code.focus();
  form.onsubmit = async event => {
    event.preventDefault();
    submit.disabled = true;
    form.querySelector('.error').textContent = '';
    try {
      const response = await fetch(leaderboardOrigin + '/api/submit', {
        method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city: city.id, mix, quality, code: code.value.trim() }),
      });
      const result = await response.json();
      if (!form.isConnected || !dialog.open) return;
      if (response.ok) {
        code.value = '';
        leaderboard(city, result);
      } else {
        form.querySelector('.error').textContent = result.error;
        code.select();
      }
    } catch {
      form.querySelector('.error').textContent = 'Could not reach the class server. Check your connection and retry.';
    } finally {
      submit.disabled = false;
    }
  };
}

if (hasLeaderboard) {
  $('#board').hidden = false;
  $('#board').onclick = () => leaderboard(city);
}

async function leaderboard(selected, submission) {
  show('Leaderboard', `
    <select aria-label="City standings">${cities.map(c =>
      `<option value="${c.id}" ${selected === c ? 'selected' : ''}>${c.name}, ${c.state}</option>`).join('')}</select>
    ${submission ? '<p class="notice"></p>' : ''}
    <div id="standings" aria-live="polite"><p>Loading scores…</p></div>
    <p>All 12 monthly targets are required. Lowest cost per US ton of CO₂ saved wins. Equal costs share a rank. All plans use June 15–28, 2023.</p>`);
  if (submission) {
    $('.notice').textContent = `${submission.improved ? 'Score saved' : 'Previous best kept'} for ${submission.name}. Your best is ${price(submission.centsPerTon)} per ton.`;
  }
  $('#content select').onchange = event => leaderboard(cities.find(c => c.id === event.target.value));
  const box = $('#standings');
  try {
    const response = await fetch(leaderboardOrigin + '/api/leaderboard?city=' + selected.id);
    if (!response.ok) throw new Error();
    const { entries } = await response.json();
    if (!entries.length) {
      box.innerHTML = `<div class="empty">${icon('trophy')}<h3>No scores yet</h3>
        <p>To post a qualifying result for ${selected.name}, use the private code from your teacher. You can practice and share designs without a code.</p></div>`;
      return;
    }
    box.innerHTML = table(['Rank', 'Nickname', 'CO₂ tons', 'Cost/ton'],
      entries.map(() => ['', '', '', '']), 'Class standings');
    box.querySelectorAll('tbody tr').forEach((row, i) => {
      const entry = entries[i];
      const values = [entry.rank, entry.name, number(entry.tons), price(entry.centsPerTon)];
      values.forEach((v, j) => row.cells[j].textContent = v);
      if (submission?.name === entry.name) row.classList.add('mine');
    });
  } catch {
    box.innerHTML = '<p class="error">Could not load scores. Select a city to try again.</p>';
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
  const { meanWind, sun } = resources.find(r => r.city === city);
  const photo = photos[city.id];
  show(`${city.name} data`, `
    <p>${clues[city.id]}</p>
    <h3>Monthly target · ${number(city.target)} MWh</h3>
    <p>Generate this much additional energy every month. You have ${money(city.budget)} and ${city.land} hectares.</p>
    <h3>Local resources at your selected quality</h3>
    ${table(['Source', 'Max units', 'Per unit'], sourcesFor(city, quality).map(s => [
      `<strong>${s.name} · Q${s.level}</strong><small>${descriptions[s.id]}</small>`,
      city.max[s.id], `${s.capacity} MW<small>${money(s.cost)} · ${s.land} ha</small>`
    ]), 'Available resources')}
    <h3>Weather · ${date.value}</h3>
    <p>In 2023 wind at 100 meters averaged ${meanWind.toFixed(1)} m/s. Sunlight totaled ${number(sun)} kWh/m².</p>
    ${table(['Hour', 'Wind', 'Sunlight', 'Output'], dayHours.map((h, i) => {
      const t = dayIndex * 24 + i;
      return [time(i), local.wind[t].toFixed(1) + ' m/s', local.solar[t] + ' W/m²', h.production.toFixed(1) + ' MW'];
    }), 'Hourly weather and generation')}
    <p>Times use local standard time. Project sizes, prices, land and scoring are Gridcraft assumptions.</p>
    <p class="credit">Weather adapted from <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (ERA5) ·
      <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></p>
    <p class="credit">Photo · <a href="${photo.source}" target="_blank" rel="noreferrer">${photo.title}</a>
      by ${photo.author} · <a href="${photo.terms}" target="_blank" rel="noreferrer">${photo.license}</a>
      · Resized and cropped to fit</p>`);
};

const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function worksheet(period) {
  return table(['Two-week result', 'Value'], [
    ['Energy generated', mwh(period.production)],
    ['CO₂ saved', number(period.tons) + ' US tons'],
    ['Cost per ton of CO₂', price(period.centsPerTon)],
  ], 'Two-week results');
}

$('#run').onclick = () => {
  const rates = plan.monthly.map(kwh => kwh / (city.target * 10));
  const scale = 100 / Math.max(105, ...rates);
  const worst = rates.indexOf(Math.min(...rates));
  const eligible = plan.valid && plan.met && plan.centsPerTon !== null;
  const message = !plan.met
    ? `${months[worst]} was ${number(Math.ceil(city.target - plan.monthly[worst] / 1000))} MWh short. Adjust your mix to reach the target in every month.`
    : !eligible ? 'Add wind, solar or geothermal to earn CO₂ savings and qualify.'
    : 'Your design qualifies. Can you reduce the cost per ton and still meet every monthly target?';
  show('Annual results', `
    <div class="score-block">
      <div class="row"><span>${city.name} · 2023</span><span>${money(plan.cost)} of ${money(city.budget)}</span></div>
      <div class="points">${plan.monthsMet}/12 <span>months on target</span></div>
      <span>Goal · ${number(city.target)} MWh per month</span>
    </div>
    <h3>Monthly output as a share of the goal</h3>
    <div class="months" style="--goal:${100 * scale}%">
      ${rates.map((rate, i) => `<div class="month" style="--hour:${i}">
        <span class="bar ${rate < 100 ? 'short' : ''}" style="height:${rate * scale}%"></span>
        <span class="month-name">${months[i]}</span>
        <span class="month-rate" style="bottom:${rate * scale}%">${Math.floor(rate)}%</span>
      </div>`).join('')}
    </div>
    <p>${message}</p>
    <details><summary>Monthly energy breakdown</summary>
      ${table(['Month', 'Generated', 'Goal'], plan.monthly.map((n, i) =>
        [months[i], exactMWh(n), rates[i] >= 100 ? 'Met' : 'Missed']
      ), 'Monthly production')}
    </details>
    <h3>Class comparison · June 15–28, 2023</h3>
    ${worksheet(plan)}
    <details><summary>How Gridcraft calculates cost per ton</summary>
      <p>We spread construction cost evenly over 25 years and divide 14 days of that cost by estimated US tons of CO₂ saved over those days.</p>
      <p>Wind, solar and geothermal replace electricity at <a href="https://www.eia.gov/tools/faqs/faq.php?id=74&amp;t=11" target="_blank" rel="noreferrer">0.81 lb of CO₂ per kWh</a>. Biomass receives no savings credit. One US ton is 2,000 lb.</p>
    </details>
    <button id="recent">${icon('chart')} Test the last 14 days</button>
    <div id="comparison" aria-live="polite"></div>
    ${leaderboardOrigin && eligible ? '<p class="credit">Submitting a score requires a private code from your teacher. You can share your design without one.</p>' : ''}
    <div class="buttons">
      <button class="secondary" id="adjust">Adjust mix</button>
      ${hasLeaderboard ? `<button class="primary" id="enter" ${eligible ? '' : 'disabled'}>${icon('trophy')} Submit score</button>`
        : `<button class="primary" id="enter">${icon('link')} Share design</button>`}
    </div>`);
  $('#adjust').onclick = () => dialog.close();
  $('#enter').onclick = hasLeaderboard ? enterScore : shareDesign;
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
      <p>${data.start} to ${data.end}</p>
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
