// Drives the page in headless Chromium against the live data host.
//
// The builder is the part worth driving rather than unit testing: what it
// saves has to reach the worker, come back as numbers, survive a reload and
// be undone again. The cross sections themselves are checked by moving one
// slider of the physics, the Li6 fraction, and asserting the total goes up.
//
// Usage: python3 -m http.server 8000 & node tests/e2e.mjs [--url http://127.0.0.1:8000/]

import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const urlIndex = args.indexOf('--url');
const url = urlIndex >= 0 ? args[urlIndex + 1] : 'http://127.0.0.1:8000/';
const SHOTS = new URL('./screenshots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1300, height: 1100 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
const step = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok' : 'FAIL'} - ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
};
const plotted = (n) => page.waitForFunction((want) => document.getElementById('plot')?.data?.length === want, n, { timeout: 120000 });
const trace0 = () => page.evaluate(() => ({ name: document.getElementById('plot').data[0].name, y0: document.getElementById('plot').data[0].y[0] }));

async function fillComponent(index, name, fraction) {
  const row = page.locator('#component-rows tr').nth(index);
  await row.locator('.component-name').fill(name);
  await row.locator('.component-fraction').fill(String(fraction));
}

await page.goto(`${url}index.html`, { waitUntil: 'load' });
await page.evaluate(() => window.localStorage.clear());
await page.goto(`${url}index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelector('.reaction-select')?.options.length > 2, null, { timeout: 120000 });
step('the page opens on a built-in material', (await page.textContent('.material-select option:checked')) === 'Pure Li-6');

await page.click('#new-material-btn');
step('the builder opens with one component',
  (await page.locator('#component-rows tr').count()) === 1);
await page.fill('#builder-name', 'Enriched lithium');
await fillComponent(0, 'Li6', 0.6);
await page.click('#add-component-btn');
await fillComponent(1, 'Li7', 0.4);
await page.fill('#builder-density', '0.534');
await page.click('#builder-save');
await page.waitForFunction(() => document.querySelectorAll('.custom-chip').length === 1, null, { timeout: 15000 });
step('a saved material joins the list', (await page.textContent('.custom-chip span')) === 'Enriched lithium');

const groups = await page.evaluate(() => [...document.querySelector('.material-select').querySelectorAll('optgroup')].map((g) => g.label));
step('it is offered above the built-in materials', groups.join(',') === 'Your materials,Built in', groups.join(','));

await page.selectOption('.material-select', 'c1');
await page.waitForFunction(() => document.querySelector('.reaction-select')?.options.length > 2, null, { timeout: 120000 });
await page.selectOption('.reaction-select', '1');
await plotted(1);
const first = await trace0();
step('it plots like any other material', first.name.startsWith('Enriched lithium'), JSON.stringify(first));

await page.waitForTimeout(500);
const hash = await page.evaluate(() => location.hash);
step('the link carries the plot and the composition', hash.includes('r=endf-b8.1:c1:294K:1') && hash.includes('&m='), `${hash.slice(0, 60)}...`);

await page.goto(`${url}index.html${hash}`, { waitUntil: 'load' });
await plotted(1);
const restored = await page.evaluate(() => ({ chips: document.querySelectorAll('.custom-chip').length, ...{ name: document.getElementById('plot').data[0].name, y0: document.getElementById('plot').data[0].y[0] } }));
step('opening the link restores it without duplicating it',
  restored.chips === 1 && restored.name === first.name && restored.y0 === first.y0, JSON.stringify(restored));

// The same material at another temperature is another trace.
await page.click('#add-reaction-btn');
const second = page.locator('.reaction-row').nth(1);
await second.locator('.material-select').selectOption('c1');
await second.locator('.temperature-select').selectOption('2500K');
await second.locator('.reaction-select').selectOption('1');
await plotted(2);
const both = await page.evaluate(() => document.getElementById('plot').data.map((d) => ({ name: d.name, y0: d.y[0] })));
step('the same material plots at two temperatures',
  both[1].name.endsWith('2500 K') && both[0].name.endsWith('294 K') && both[1].y0 !== both[0].y0,
  `${both[0].y0.toPrecision(5)} at 294 K, ${both[1].y0.toPrecision(5)} at 2500 K`);
await second.locator('.reaction-delete').click();
await plotted(1);

await page.click('.custom-chip button[data-edit]');
await fillComponent(0, 'Li6', 0.95);
await fillComponent(1, 'Li7', 0.05);
await page.click('#builder-save');
await page.waitForFunction((old) => document.getElementById('plot')?.data?.[0]?.y[0] !== old, first.y0, { timeout: 120000 });
const edited = (await trace0()).y0;
step('editing recomputes the cross section', edited > first.y0,
  `${first.y0.toPrecision(5)} then ${edited.toPrecision(5)} per cm at 1e-5 eV, more Li6 absorbs more`);
await page.screenshot({ path: `${SHOTS}custom-material.png` });

await page.click('#new-material-btn');
await page.fill('#builder-name', '');
await fillComponent(0, 'Zz', 1);
await page.click('#builder-save');
await page.waitForSelector('#builder-errors:not([hidden])', { timeout: 15000 });
const reasons = await page.evaluate(() => [...document.querySelectorAll('#builder-errors li')].map((li) => li.textContent));
step('a bad composition is refused with reasons', reasons.length >= 2 && reasons.some((r) => r.includes('Zz')), reasons.join(' | '));
await page.click('#builder-cancel');

await page.click('.custom-chip button[data-remove]');
await page.waitForFunction(() => document.querySelectorAll('.custom-chip').length === 0, null, { timeout: 15000 });
step('removing it puts the row back on a built-in material',
  (await page.evaluate(() => document.querySelector('.material-select').value)) === 'pure_li6');

// Someone coming back to a list they built long ago clears it in one go.
step('with nothing saved there is nothing to remove',
  await page.evaluate(() => document.getElementById('clear-materials-btn').hidden));
const saved = [['Lead', 'Pb'], ['Beryllium', 'Be'], ['Oxygen', 'O']];
for (const [i, [name, component]] of saved.entries()) {
  await page.click('#new-material-btn');
  await page.fill('#builder-name', name);
  await fillComponent(0, component, 1);
  await page.fill('#builder-density', '1.0');
  await page.click('#builder-save');
  await page.waitForFunction((n) => document.querySelectorAll('.custom-chip').length === n, i + 1, { timeout: 20000 });
}
step('the button counts what it will remove',
  (await page.textContent('#clear-materials-btn')) === 'Remove all 3');
page.once('dialog', (d) => d.accept());
await page.click('#clear-materials-btn');
await page.waitForFunction(() => document.querySelectorAll('.custom-chip').length === 0, null, { timeout: 20000 });
const leftover = await page.evaluate(() => window.localStorage.getItem('materials_for_mc_online.custom'));
step('they are gone from the browser too, not just the page', leftover === '[]', String(leftover));
// The URL is the other place a material persists, and syncUrl debounces by
// 200 ms, so it is still describing the old plot for a moment after the chips
// and localStorage have gone. Reloading inside that window restores the
// material from the hash, which is the page working as intended for a shared
// link and a race in this test. Wait for the URL to stop naming a material
// before asking whether a reload brings one back.
await page.waitForFunction(() => !/[#&]m=/.test(location.hash), null, { timeout: 5000 });
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelector('.reaction-select')?.options.length > 2, null, { timeout: 120000 });
step('and they stay gone after a reload',
  (await page.evaluate(() => document.querySelectorAll('.custom-chip').length)) === 0);

// Heating-local is not in the data: the page builds it from the heating and the
// photon data, which only add to it.
const heating = {};
for (const mt of ['301', '901']) {
  await page.selectOption('.reaction-select', mt);
  await page.waitForFunction((n) => document.getElementById('plot')?.data?.[0]?.name.includes(n), `MT ${mt} `, { timeout: 120000 });
  heating[mt] = await page.evaluate(() => { const d = document.getElementById('plot').data[0]; return { name: d.name, y: [...d.y] }; });
}
step('heating-local is built from the heating and the photon data',
  heating[901].y.length === heating[301].y.length && heating[901].y[0] > heating[301].y[0]
    && heating[901].y.every((v, i) => v >= heating[301].y[i]),
  `${heating[301].name}: ${heating[301].y[0]}, ${heating[901].name}: ${heating[901].y[0]} eV per cm at 1e-5 eV`);

// Citations: the section lists every library, the plotted ones first and
// marked, and follows a row's library when it changes.
const citeState = () => page.evaluate(() => ({
  order: [...document.querySelectorAll('#cite-list .cite-entry')].map((li) => li.dataset.library),
  inPlot: [...document.querySelectorAll('#cite-list .cite-entry.in-plot')].map((li) => li.dataset.library),
  title: document.querySelector('.library-select').title,
  optionTitles: [...document.querySelectorAll('.library-select option')].every((o) => o.title.includes('doi:10.')),
}));
await page.selectOption('.reaction-select', '1');
await plotted(1);
let cite = await citeState();
step('the citation list names every library, the plotted one first',
  cite.order.length === 6 && cite.order[0] === 'endf-b8.1' && cite.inPlot.join() === 'endf-b8.1', JSON.stringify(cite));
step('hovering a library shows what to cite',
  cite.title.startsWith('ENDF/B-VIII.1. Cite:') && cite.optionTitles, cite.title);
await page.selectOption('.library-select', 'jeff-4.0');
await page.waitForFunction(() => document.getElementById('plot')?.data?.[0]?.name.includes('JEFF-4.0'), null, { timeout: 120000 });
cite = await citeState();
step('changing a row\'s library changes what the list marks',
  cite.order[0] === 'jeff-4.0' && cite.inPlot.join() === 'jeff-4.0' && cite.title.startsWith('JEFF-4.0. Cite'), JSON.stringify(cite));
await page.waitForTimeout(500);
const hashBefore = await page.evaluate(() => location.hash);
await page.click('footer [data-scroll-to="cite"]');
await page.waitForTimeout(800);
const afterScroll = await page.evaluate(() => ({ hash: location.hash, top: document.getElementById('cite').getBoundingClientRect().top }));
step('the Cite link scrolls to the section and keeps the plot in the URL',
  afterScroll.hash === hashBefore && hashBefore.includes('jeff-4.0') && afterScroll.top < 200, JSON.stringify(afterScroll));
const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download-data-btn')]);
const exported = JSON.parse(await (await download.createReadStream()).toArray().then((parts) => Buffer.concat(parts).toString('utf8')));
step('the download cites the library of each row and states its terms',
  exported.length === 1 && exported[0].library === 'jeff-4.0' && exported[0].citations[0].doi === '10.82555/e9ajn-a3p20' && /CC BY 4\.0/.test(exported[0].terms),
  JSON.stringify({ library: exported[0]?.library, citations: exported[0]?.citations, terms: exported[0]?.terms }));
await page.locator('#cite').screenshot({ path: `${SHOTS}citations.png` });

step('no console errors', errors.length === 0, errors.join(' | '));
await browser.close();
if (process.exitCode) process.exit(process.exitCode);
