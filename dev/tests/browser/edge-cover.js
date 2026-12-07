// iPhone (forced via CSS.supports): a page-coloured cover sits exactly over the table box's left border, outside the scroller, ending where the pinned Rank cell starts
const { chromium } = require('playwright'); const fs = require('fs');
const path = require('path').resolve(__dirname, '../../../index.html');
const src = fs.readFileSync(require('path').join(__dirname, 'pinned-divider.js'), 'utf8');
let mock = src.slice(src.indexOf('const mock = `') + 'const mock = `'.length, src.indexOf('})();`;') + 5);
const teams = [['France','Ireland'],['Italy','Scotland'],['England','Wales'],['Ireland','Italy'],['Scotland','England'],['Wales','France']];
mock = mock.replace('{id:3,year:2027', teams.map((t, i) => `{id:${10 + i},year:2026,round:${2 + Math.floor(i / 3)},date:'Sat, Feb ${14 + i}',time:'14:10',team1:'${t[0]}',team2:'${t[1]}',actual_score1:${i < 2 ? 20 + i : null},actual_score2:${i < 2 ? 15 : null},actual_tries1:null,actual_tries2:null,joker_eligible:false}`).join(',\n      ') + ',\n      {id:3,year:2027');
(async () => {
  const b = await chromium.launch();
  for (const scheme of ['light','dark']) for (const view of ['compact','simple']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, colorScheme: scheme });
    const page = await ctx.newPage();
    await page.addInitScript(() => { window.__noTourPrompts = true; window.__noWhatsNew = true; const o = CSS.supports.bind(CSS); CSS.supports = (a, b) => (typeof a === 'string' && /touch-callout/.test(a)) ? true : o(a, b); });
    await page.route('**/@supabase/supabase-js**', r => r.fulfill({ contentType: 'application/javascript', body: mock }));
    await page.route('**/cdn.jsdelivr.net/**', r => r.request().url().includes('supabase') ? r.fallback() : r.fulfill({ contentType: 'application/javascript', body: '' }));
    await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '' }));
    await page.goto('file://' + path); await page.waitForTimeout(300);
    await page.fill('#loginEmail', 'ben@example.com'); await page.click('#sendLoginCodeBtn'); await page.waitForTimeout(100);
    await page.fill('#loginCode', '123456'); await page.click('#verifyCodeBtn'); await page.waitForTimeout(800);
    await page.evaluate(() => switchYear(2026)); await page.waitForTimeout(500);
    await page.dispatchEvent('#appView .app-bar > .tabs .tab:has-text("Match Summary")', 'click'); await page.waitForTimeout(500);
    await page.evaluate((m) => setSummaryView(m), view); await page.waitForTimeout(700);
    await page.evaluate(() => { document.querySelector('.summary-container').scrollLeft = 130; }); await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const c = document.querySelector('.summary-edge-cover'), bx = document.querySelector('.summary-container');
      const rk = document.querySelector('.summary-table:not(.summary-table-clone) tbody td.rank-col');
      const q = (e) => { const k = e.getBoundingClientRect(); return [+k.left.toFixed(2), +k.right.toFixed(2), +k.top.toFixed(1), +k.bottom.toFixed(1)]; };
      return c ? { cover: q(c), box: q(bx), rank: q(rk), bg: getComputedStyle(c).backgroundColor, page: getComputedStyle(document.body).backgroundColor } : null;
    });
    const ok = !!r && Math.abs(r.cover[0] - r.box[0]) < 0.02 && Math.abs(r.cover[1] - r.rank[0]) < 0.02 && Math.abs(r.cover[3] - r.box[3]) < 0.05 && r.bg === r.page;
    console.log(scheme + ' ' + view + ': the left border of the table box is covered in the page colour, up to the Rank cell:', JSON.stringify(r), ok);
    await ctx.close();
  }
  await b.close();
})();
