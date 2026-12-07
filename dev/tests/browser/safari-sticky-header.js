// Desktop Safari: the pinned header is the REAL header row, sticky inside the table's own scroller (so header and rows move together, with no copy to lag).
// Real Safari is not available here, so Chromium is told it is desktop Safari (window.__forceSafariDesktop) and the layout rules are checked:
//   - the copy of the header (.summary-sticky-zone) is hidden and the real header cells are position: sticky at the top of the box
//   - the box scrolls both ways and ends inside the window
//   - scrolling down: the header stays at the top of the box; scrolling sideways: the header x equals the column x below it, the pinned columns hold
//   - without the flag (Chrome, Firefox, phones) nothing changes: copy visible, header not sticky
// If Playwright's WebKit is installed it is run too (set WEBKIT=1).
const { chromium, webkit } = require('playwright');
const fs = require('fs');
const path = require('path').resolve(__dirname, '../../../index.html');

const src = fs.readFileSync(require('path').join(__dirname, 'pinned-divider.js'), 'utf8');
let mock = src.slice(src.indexOf('const mock = `') + 'const mock = `'.length, src.indexOf('})();`;') + 5);
const teams = [['France', 'Ireland'], ['Italy', 'Scotland'], ['England', 'Wales'], ['Ireland', 'Italy'], ['Scotland', 'England'], ['Wales', 'France'], ['France', 'Italy'], ['Wales', 'Ireland'], ['Scotland', 'Italy']];
mock = mock.replace('{id:3,year:2027', teams.map((t, i) => `{id:${10 + i},year:2026,round:${2 + Math.floor(i / 3)},date:'Sat, Feb ${14 + i}',time:'14:10',team1:'${t[0]}',team2:'${t[1]}',actual_score1:${i < 2 ? 20 + i : null},actual_score2:${i < 2 ? 15 : null},actual_tries1:null,actual_tries2:null,joker_eligible:false}`).join(',\n      ') + ',\n      {id:3,year:2027');

async function run(browserType, label, forced) {
  const browser = await browserType.launch();
  const out = [];
  const check = (name, ok, extra) => console.log(`${label}${forced ? '' : ' (no flag)'}: ${name}:`, !!ok, extra === undefined ? '' : JSON.stringify(extra));
  for (const mode of forced ? ['compact', 'simple'] : ['compact']) {
    const context = await browser.newContext({ viewport: { width: 1100, height: 560 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
    await page.addInitScript((f) => { window.__noTourPrompts = true; window.__noWhatsNew = true; if (f) window.__forceSafariDesktop = true; }, forced);
    await page.route('**/@supabase/supabase-js**', r => r.fulfill({ contentType: 'application/javascript', body: mock }));
    await page.route('**/cdn.jsdelivr.net/**', r => r.request().url().includes('supabase') ? r.fallback() : r.fulfill({ contentType: 'application/javascript', body: '' }));
    await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '' }));
    await page.goto('file://' + path); await page.waitForTimeout(300);
    await page.fill('#loginEmail', 'ben@example.com'); await page.click('#sendLoginCodeBtn'); await page.waitForTimeout(100);
    await page.fill('#loginCode', '123456'); await page.click('#verifyCodeBtn'); await page.waitForTimeout(800);
    await page.evaluate(() => switchYear(2026)); await page.waitForTimeout(600);
    await page.dispatchEvent('#appView .app-bar > .tabs .tab:has-text("Match Summary")', 'click'); await page.waitForTimeout(500);
    await page.evaluate((m) => setSummaryView(m), mode); await page.waitForTimeout(900);
    // more players than fit the window, so the rows have to scroll under the header
    await page.evaluate(() => { const tb = document.querySelector('.summary-table:not(.summary-table-clone) tbody'); const first = tb.rows[0]; for (let i = 0; i < 14; i++) tb.appendChild(first.cloneNode(true)); sizeSummaryStickyHead(); });
    await page.waitForTimeout(200);
    const tag = `${mode}, `;
    const s = await page.evaluate(() => {
      const box = document.querySelector('.summary-container');
      const zone = document.querySelector('.summary-sticky-zone');
      const th = document.querySelector('.summary-table:not(.summary-table-clone) thead th.match-header-cell');
      const rank = document.querySelector('.summary-table:not(.summary-table-clone) thead th.rank-col');
      return {
        flag: document.documentElement.classList.contains('safari-desktop'),
        zone: zone ? getComputedStyle(zone).display : 'none',
        pos: getComputedStyle(th).position, rankPos: getComputedStyle(rank).position,
        overflowY: getComputedStyle(box).overflowY, maxH: box.style.maxHeight,
        sh: box.scrollHeight, ch: box.clientHeight, sw: box.scrollWidth, cw: box.clientWidth,
        boxBottom: box.getBoundingClientRect().bottom, vh: innerHeight
      };
    });
    if (!forced) {
      check(tag + 'copy of the header is shown, the real header is not sticky, no height limit', !s.flag && s.zone !== 'none' && s.pos === 'relative' && s.maxH === '', s);
      check(tag + 'no page errors', errors.length === 0, errors);
      await context.close(); continue;
    }
    check(tag + 'class set, copy hidden, real header cells sticky', s.flag && s.zone === 'none' && s.pos === 'sticky' && s.rankPos === 'sticky', s);
    check(tag + 'the box scrolls both ways and ends inside the window', s.overflowY === 'auto' && s.sh > s.ch + 5 && s.sw > s.cw + 5 && s.boxBottom <= s.vh + 1, { sh: s.sh, ch: s.ch, sw: s.sw, cw: s.cw, bottom: s.boxBottom, vh: s.vh });
    // scroll the box down and sideways in steps; every time the header must be at the top of the box, over the right columns, with the pinned columns held
    const worst = await page.evaluate(async () => {
      const box = document.querySelector('.summary-container');
      const head = () => [...document.querySelectorAll('.summary-table:not(.summary-table-clone) thead th')].filter(th => th.offsetParent !== null);   // (the Score column is hidden in Default)
      const rows = () => document.querySelector('.summary-table:not(.summary-table-clone) tbody tr');
      const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      let topDiff = 0, xDiff = 0, rankDiff = 0, steps = 0;
      const maxL = box.scrollWidth - box.clientWidth, maxT = box.scrollHeight - box.clientHeight;
      for (const [l, t] of [[0, 0], [0, maxT], [maxL * 0.5, maxT * 0.5], [maxL, maxT], [maxL * 0.3, 0], [maxL, 0]]) {
        box.scrollTo({ left: l, top: t }); await frame();
        const b = box.getBoundingClientRect();
        const hs = head(), first = rows();
        steps++;
        hs.forEach(th => { topDiff = Math.max(topDiff, Math.abs(th.getBoundingClientRect().top - (b.top + box.clientTop))); });
        // header cell x equals the x of the same column in the first body row
        hs.forEach((th) => { const c = first.cells[th.cellIndex]; if (c) xDiff = Math.max(xDiff, Math.abs(th.getBoundingClientRect().left - c.getBoundingClientRect().left)); });
        rankDiff = Math.max(rankDiff, Math.abs(hs[0].getBoundingClientRect().left - (b.left + box.clientLeft)));
      }
      return { topDiff, xDiff, rankDiff, steps, left: box.scrollLeft, top: box.scrollTop };
    });
    check(tag + 'header stays at the top of the box while the rows scroll under it', worst.topDiff <= 1, worst);
    check(tag + 'header x equals the column x below it at every scroll position', worst.xDiff <= 1, worst);
    check(tag + 'pinned Rank column holds at the left edge', worst.rankDiff <= 1, worst);
    // the header covers the rows: at the bottom-right the element at the header's centre is the header, not a body cell
    const cover = await page.evaluate(() => {
      const box = document.querySelector('.summary-container'); box.scrollTo({ left: 0, top: box.scrollHeight });
      return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => {
        const th = document.querySelector('.summary-table:not(.summary-table-clone) thead th.match-header-cell').getBoundingClientRect();
        const comp = document.querySelector('.summary-table:not(.summary-table-clone) thead th.competitor-col').getBoundingClientRect();
        const a = document.elementFromPoint(th.left + th.width / 2, th.top + th.height / 2), b = document.elementFromPoint(comp.left + comp.width / 2, comp.top + comp.height / 2);
        r({ a: a && a.closest('thead') !== null, b: b && b.closest('thead') !== null });
      })));
    });
    check(tag + 'header (also its pinned corner) is on top of the body rows', cover.a && cover.b, cover);
    // the page still scrolls with the wheel over the table once the box is at its end
    await page.evaluate(() => { const box = document.querySelector('.summary-container'); box.scrollTo({ top: box.scrollHeight }); window.scrollTo(0, 0); });
    await page.waitForTimeout(600);
    const pos = await page.evaluate(() => { const b = document.querySelector('.summary-container').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    await page.mouse.move(pos.x, pos.y); await page.mouse.wheel(0, 400); await page.waitForTimeout(700); await page.mouse.wheel(0, 400); await page.waitForTimeout(500);   // (the first wheel can use up a last sub-pixel of the box's own scroll)
    const sy = await page.evaluate(() => window.scrollY);
    check(tag + 'wheel over the table scrolls the page once the table is at its bottom', sy > 0, { scrollY: sy });
    // narrowing the window below 1100px hands the header back to the copy
    await page.setViewportSize({ width: 900, height: 560 }); await page.waitForTimeout(500);
    const narrow = await page.evaluate(() => { const z = document.querySelector('.summary-sticky-zone'), box = document.querySelector('.summary-container'), th = document.querySelector('.summary-table:not(.summary-table-clone) thead th.match-header-cell'); return { zone: getComputedStyle(z).display, pos: getComputedStyle(th).position, maxH: box.style.maxHeight, copyW: document.querySelector('.summary-sticky-inner').style.width }; });
    check(tag + 'under 1100px wide the copy is back and the height limit is gone', narrow.zone !== 'none' && narrow.pos === 'relative' && narrow.maxH === '' && narrow.copyW !== '', narrow);
    check(tag + 'no page errors', errors.length === 0, errors);
    await context.close();
  }
  await browser.close();
}

(async () => {
  await run(chromium, 'chromium', true);
  await run(chromium, 'chromium', false);
  if (process.env.WEBKIT) { try { await run(webkit, 'webkit', true); } catch (e) { console.log('webkit not available:', e.message.split('\n')[0]); } }
})();
