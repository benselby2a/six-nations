// The round picker (Current round): on its own full-width row below the buttons on phones, on its own row (only as wide as its longest round name) from 900 to 1299px,
// and beside the Current round toggle from 1300px up. It must never share the row with the toggle on a phone or a narrow desktop (the toggle labels got cut off).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path').resolve(__dirname, '../../../index.html');
const src = fs.readFileSync(require('path').join(__dirname, 'pinned-divider.js'), 'utf8');
let mock = src.slice(src.indexOf('const mock = `') + 'const mock = `'.length, src.indexOf('})();`;') + 5);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  for (const w of [320, 390, 480, 562, 760, 899, 900, 1000, 1299, 1300, 1440]) {
    const context = await browser.newContext({ viewport: { width: w, height: 800 }, hasTouch: w < 900 });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => { window.__noTourPrompts = true; window.__noWhatsNew = true; });
    await page.route('**/@supabase/supabase-js**', r => r.fulfill({ contentType: 'application/javascript', body: mock }));
    await page.route('**/cdn.jsdelivr.net/**', r => r.request().url().includes('supabase') ? r.fallback() : r.fulfill({ contentType: 'application/javascript', body: '' }));
    await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '' }));
    await page.goto('file://' + path); await page.waitForTimeout(300);
    await page.fill('#loginEmail', 'ben@example.com'); await page.click('#sendLoginCodeBtn'); await page.waitForTimeout(100);
    await page.fill('#loginCode', '123456'); await page.click('#verifyCodeBtn'); await page.waitForTimeout(800);
    await page.evaluate(() => switchYear(2026)); await page.waitForTimeout(500);
    await page.dispatchEvent('#appView .app-bar > .tabs .tab:has-text("Match Summary")', 'click'); await page.waitForTimeout(500);
    await page.click('.filter-toggle-btn:has-text("Current round")'); await page.waitForTimeout(500);
    const m = await page.evaluate(() => { const r = (id) => { const b = document.querySelector(id).getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; }; return { toggle: r('#summaryFilterToggle'), select: r('#roundSelect'), over: document.documentElement.scrollWidth > innerWidth + 1, toggleClipped: [...document.querySelectorAll('#summaryFilterToggle .filter-toggle-btn')].some(b => b.scrollWidth > b.clientWidth + 1) }; });
    const below = m.select.t >= m.toggle.t + m.toggle.h;
    const want = w >= 1300 ? 'inline' : 'below';
    const ok = (want === 'below' ? below : !below && Math.abs(m.select.t - m.toggle.t) < 6) && !m.over && (w < 340 || !m.toggleClipped) && (w >= 900 && w < 1300 ? m.select.w < 300 : true) && (w < 900 ? m.select.w >= w - 70 : true);
    console.log(`${w}px: the round picker is ${want} (${below ? 'below' : 'inline'}), the toggle labels are not cut off, nothing overflows:`, ok, JSON.stringify({ over: m.over, clipped: m.toggleClipped, toggle: [m.toggle.l, m.toggle.t, m.toggle.w], select: [m.select.l, m.select.t, m.select.w] }));
    await context.close();
  }
  console.log('pageerrors', errors.length);
  await browser.close();
})();
