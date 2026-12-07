const { chromium } = require('playwright');
const path = require('path').resolve(__dirname, '../../../index.html');

const mock = `
(() => {
  const db = {
    seasons: [{year:2026},{year:2027}],
    matches: [
      {id:1,year:2026,round:1,date:'Thu, Feb 5',time:'20:10',team1:'France',team2:'Ireland',actual_score1:30,actual_score2:20,actual_tries1:4,actual_tries2:2,joker_eligible:true},
      {id:2,year:2026,round:1,date:'Sat, Feb 7',time:'14:10',team1:'Italy',team2:'Scotland',actual_score1:null,actual_score2:null,actual_tries1:null,actual_tries2:null,joker_eligible:false},
      {id:3,year:2027,round:1,date:'Fri, Feb 5',time:'20:10',team1:'England',team2:'Wales',actual_score1:null,actual_score2:null,actual_tries1:null,actual_tries2:null,joker_eligible:true}
    ],
    users: [
      {id:1,username:'ben',nickname:'Ben',supported_teams:'France,Ireland',auth_user_id:'u-ben@example.com'},
      {id:2,username:'sam',nickname:'Sam',supported_teams:null},
      {id:3,username:'newbie',nickname:'Newbie',supported_teams:null},
      {id:4,username:'only27',nickname:'Only27',supported_teams:null},
      {id:6,username:'evil',nickname:'<img src=x onerror="window.__xss=(window.__xss||0)+1">Eve<b id=injected>',supported_teams:null}
    ],
    predictions: [
      {id:1,user_id:1,match_id:1,team1_score:25,team2_score:20},
      {id:2,user_id:1,match_id:2,team1_score:10,team2_score:30},
      {id:3,user_id:2,match_id:1,team1_score:20,team2_score:25},
      {id:4,user_id:4,match_id:3,team1_score:22,team2_score:18}
    ],
    user_tries: [{user_id:1,year:2026,total_tries:10},{user_id:4,year:2027,total_tries:7}],
    user_joker_selections: [{id:1,user_id:1,match_id:1},{id:2,user_id:4,match_id:3}],
    admin_usernames: [{username:'ben'}],
    settings: [{key:'predictions_locked:2026',value:'true'}],
    scoring_rules: [{id:1,year:2026,correct_result_points:3,perfect_score_bonus:3,draw_bonus:2,max_jokers_per_user:1,entry_fee_amount:10,payout_first_pct:100,payout_second_pct:0,payout_third_pct:0,payout_closest_tries_pct:0}],
    scoring_close_tiers: [{id:1,year:2026,tier_order:1,within_points:5,bonus_points:1}],
    usage_events: [], competitor_emails: []
  };
  window.__db = db; window.__log = [];
  const match = (row, f) => f.type==='eq' ? row[f.col]===f.val : f.type==='in' ? f.vals.includes(row[f.col]) : f.type==='neq' ? row[f.col]!==f.val : f.type==='gte' ? row[f.col]>=f.val : true;
  const builder = (table) => {
    const st = { op:'select', filters:[], payload:null, single:false, opts:null };
    const run = () => {
      let rows = db[table] || (db[table]=[]);
      const sel = rows.filter(r => st.filters.every(f => match(r,f)));
      window.__log.push({table, op:st.op, filters:st.filters.map(f=>f.type+':'+f.col+'='+JSON.stringify(f.val??f.vals)), payload: st.payload});
      if (st.op==='select') { const out = sel.map(r=>({...r})); return st.single===1 ? {data: out[0]||null, error:null} : st.single===2 ? {data: out[0]||null, error:null} : {data: out, error:null}; }
      if (st.op==='insert') { const arr = [].concat(st.payload); arr.forEach(p=>{ db[table].push({id: db[table].length+100, ...p}); }); return {data:null,error:null}; }
      if (st.op==='upsert') { const arr=[].concat(st.payload); const keys=(st.opts&&st.opts.onConflict||'id').split(','); arr.forEach(p=>{ const ex=db[table].find(r=>keys.every(k=>r[k]===p[k])); if(ex) Object.assign(ex,p); else db[table].push({...p}); }); return {data:null,error:null}; }
      if (st.op==='update') { sel.forEach(r=>Object.assign(r,st.payload)); return {data:null,error:null}; }
      if (st.op==='delete') { db[table] = rows.filter(r => !sel.includes(r)); return {data:null,error:null}; }
    };
    const o = {
      select(){ return o; }, order(){ return o; }, limit(){ return o; },
      eq(col,val){ st.filters.push({type:'eq',col,val}); return o; },
      neq(col,val){ st.filters.push({type:'neq',col,val}); return o; },
      gte(col,val){ st.filters.push({type:'gte',col,val}); return o; },
      in(col,vals){ st.filters.push({type:'in',col,vals}); return o; },
      single(){ st.single=1; return o; }, maybeSingle(){ st.single=2; return o; },
      insert(p){ st.op='insert'; st.payload=p; return o; }, update(p){ st.op='update'; st.payload=p; return o; },
      upsert(p,opts){ st.op='upsert'; st.payload=p; st.opts=opts; return o; }, delete(){ st.op='delete'; return o; },
      then(res, rej){ return Promise.resolve(run()).then(res, rej); }
    };
    return o;
  };
  let session = null;
  window.supabase = { createClient: () => ({
    from: builder,
    rpc: async (name, args = {}) => {
      if (name === 'check_login_email') return {data: !window.__emailFree, error: null};
      if (name === 'login_admin_names') return {data: [], error: null};
      const u = (n) => db.users.find(x => x.username === n);
      const meEmail = session && session.user.email;
      const isAdmin = () => !!session && db.admin_usernames.some(a => (db.users.find(x => x.auth_user_id === session.user.id) || {}).username === a.username);
      if (name === 'my_competitor') {
        if (!session) return {data: [], error: null};
        let row = db.users.find(x => x.auth_user_id === session.user.id);
        if (!row) { const reg = db.competitor_emails.find(e => e.email === meEmail.toLowerCase()); const cand = reg && db.users.find(x => x.id === reg.user_id && !x.auth_user_id); if (cand) { cand.auth_user_id = session.user.id; row = cand; } }
        return {data: row ? [{username: row.username, nickname: row.nickname}] : [], error: null};
      }
      if (name === 'admin_list_accounts') return isAdmin() ? {data: [], error: null} : {data: null, error: {message: 'Admins only.'}};
      if (name === 'admin_list_competitor_emails') return isAdmin() ? {data: db.competitor_emails.map(e => ({username: db.users.find(x => x.id === e.user_id).username, email: e.email, linked: !!db.users.find(x => x.id === e.user_id).auth_user_id})), error: null} : {data: null, error: {message: 'Admins only.'}};
      const setEmail = (username, email) => {
        const user = u(String(username || '').toLowerCase().trim()); const e = String(email || '').toLowerCase().trim();
        if (!user) throw new Error('Competitor "' + username + '" not found.');
        if (!e) { db.competitor_emails = db.competitor_emails.filter(x => x.user_id !== user.id); return; }
        if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(e)) throw new Error('"' + email + '" does not look like an email address.');
        if (db.competitor_emails.some(x => x.email === e && x.user_id !== user.id)) throw new Error(e + ' is already registered to another competitor.');
        const ex = db.competitor_emails.find(x => x.user_id === user.id); if (ex) ex.email = e; else db.competitor_emails.push({user_id: user.id, email: e});
      };
      if (name === 'admin_set_competitor_email') { if (!isAdmin()) return {data: null, error: {message: 'Admins only.'}}; try { setEmail(args.p_username, args.p_email); return {data: null, error: null}; } catch (e) { return {data: null, error: {message: e.message}}; } }
      if (name === 'admin_import_competitor_emails') { if (!isAdmin()) return {data: null, error: {message: 'Admins only.'}}; let applied = 0; const skipped = []; args.p_rows.forEach((r, i) => { try { setEmail(r.username, r.email); applied++; } catch (e) { skipped.push({row: i + 1, username: r.username, reason: e.message}); } }); return {data: {applied, skipped}, error: null}; }
      return {data: null, error: null};
    },
    auth: {
      onAuthStateChange(cb){ window.__authCb = cb; setTimeout(()=>cb('INITIAL_SESSION', session),0); return {data:{subscription:{}}}; },
      getSession: async()=>({data:{session}}),
      signInWithOtp: async(a)=>{ window.__otp = a; return {error:null}; },
      verifyOtp: async(a)=>{ (window.__verifyCalls = window.__verifyCalls || []).push(a); if (a.token === '123456' && a.type === 'email') { session = {user:{id:'u-' + a.email, email:a.email}}; setTimeout(()=>window.__authCb('SIGNED_IN', session),0); return {data:{session}, error:null}; } return {data:null, error:{message:'Token has expired or is invalid'}}; },
      signOut: async()=>{ session = null; setTimeout(()=>window.__authCb('SIGNED_OUT', null),0); return {error:null}; }
    }
  })};
})();`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.addInitScript(() => { window.__noTourPrompts = true; });
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  await page.route('**/@supabase/supabase-js**', r => r.fulfill({contentType:'application/javascript', body: mock}));
  await page.route('**/cdn.jsdelivr.net/**', r => r.request().url().includes('supabase') ? r.fallback() : r.fulfill({contentType:'application/javascript', body:''}));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({body:''}));
  await page.goto('file://' + path); await page.waitForTimeout(800);
  await page.fill('#loginEmail', 'ben@example.com'); await page.click('#sendLoginCodeBtn'); await page.waitForTimeout(150);
  await page.fill('#loginCode', '123456'); await page.click('#verifyCodeBtn'); await page.waitForTimeout(1000);
  await page.evaluate(() => switchYear(2026)); await page.waitForTimeout(500);
  await page.setViewportSize({width:390,height:900});
  await page.dispatchEvent('#appView .app-bar > .tabs .tab:has-text("Match Summary")', 'click'); await page.waitForTimeout(1000);
  // the Compact view still has its flags (so the check below means something)
  await page.evaluate(() => setSummaryView('compact')); await page.waitForTimeout(400);
  console.log('compact still shows flags:', await page.evaluate(() => !!document.querySelector('.summary-table .supported-team-flags')));
  const pickView = async (v) => { await page.click('#avatarBtn'); await page.waitForTimeout(150); await page.click(`#summaryViewSwitch [data-view="${v}"]`); await page.waitForTimeout(150); await page.evaluate(() => closeAccountMenu && closeAccountMenu()); await page.waitForTimeout(300); };
  await pickView('simple'); await page.waitForTimeout(400);
  const order = await page.evaluate(() => [...document.querySelectorAll('#summaryViewSwitch .view-switch-btn')].map(b => b.dataset.view).join(','));
  console.log('menu order compact,classic,simple:', order === 'compact,classic,simple');
  await page.mouse.move(1, 1); await page.waitForTimeout(100);   // park the mouse away from the table so no hover shading is measured
  const r = await page.evaluate(() => {
    const tbl = document.querySelector('.summary-container .summary-table');
    const emoji = /[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}]/u.test(tbl.textContent);
    const heads = [...tbl.querySelectorAll('thead .match-teams')].map(e => e.textContent.replace(/\s+/g, ' ').trim());
    const jokerCells = [...tbl.querySelectorAll('td.joker-cell')];
    const hdr = tbl.querySelector('th.joker-eligible-header');
    return {
      mode: summaryViewMode, simpleClass: document.body.classList.contains('summary-simple'),
      emoji, flagsEl: !!tbl.querySelector('.supported-team-flags'), jokerIcons: tbl.querySelectorAll('.joker-indicator, .joker-inline').length,
      heads, hasAbbr: heads.some(h => /FRA/.test(h) && /IRE/.test(h)),
      jokerCells: jokerCells.length, jokerClass: jokerCells.every(c => c.classList.contains('simple-joker')), jokerBg: jokerCells[0] && getComputedStyle(jokerCells[0]).backgroundColor, jokerShadow: jokerCells[0] && getComputedStyle(jokerCells[0]).boxShadow, jokerBar: jokerCells[0] && (() => { const p = getComputedStyle(jokerCells[0].querySelector('.cell-score'), '::after'); return { h: p.height, bg: p.backgroundColor, pos: p.position }; })(),
      jokerText: jokerCells.every(c => /Joker/.test(c.textContent) && c.querySelector('.sr-only')),
      hdrAccent: !!hdr && /Joker/.test(hdr.textContent) && !/0px -5px 0px 0px/.test(getComputedStyle(hdr).boxShadow) && getComputedStyle(hdr).backgroundImage === 'none' && (() => { const b = hdr.querySelector('.match-header-bottom'); const p = getComputedStyle(b, '::before'); return p.height === '4px' && p.position === 'absolute' && /232, 176, 42|245, 207, 106/.test(p.backgroundColor) && parseFloat(p.top) < 0; })(),
      legend: !!document.querySelector('.simple-legend'),
      angled: [...tbl.querySelectorAll('th.competitor-col .th-angled')].map(e => getComputedStyle(e).transform),
      pinned: !!document.querySelector('.summary-sticky-pinned') };
  });
  console.log(JSON.stringify(r));
  console.log('no emoji / flags / card icons in the table:', !r.emoji && !r.flagsEl && r.jokerIcons === 0);
  console.log('text abbreviations in headers:', r.hasAbbr);
  console.log('joker cell has the colour class, hidden Joker text, a 4px gold bar between the score and the points (like the header) and no background shading:', r.jokerCells >= 1 && r.jokerClass && r.jokerText && r.jokerBar && r.jokerBar.h === '4px' && /232, 176, 42/.test(r.jokerBar.bg) && r.jokerBar.pos === 'absolute' && !/232, 176, 42|245, 207, 106/.test(r.jokerBg));   // the cell may still carry the own-row wash, but not the old gold shading
  console.log('header has a 4px gold bar above the score chip, no bottom bar, no tint, and no legend line:', r.hdrAccent && !r.legend);
  console.log('competitor header horizontal and header pinned:', r.angled.every(t => t === 'none') && r.pinned);
  await page.screenshot({path:'/tmp/claude-0/-home-user-six-nations/55e70b8c-24a4-53e8-973b-d120bef1189e/scratchpad/simple-light.png', clip:{x:0,y:150,width:390,height:520}});
  await page.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark'); }); await page.waitForTimeout(300);
  const d = await page.evaluate(() => { const c = document.querySelector('td.simple-joker'); const s = getComputedStyle(c); return { bg: s.backgroundColor, fg: getComputedStyle(c.querySelector('.pred-score')).color, bar: s.boxShadow, barBg: getComputedStyle(c.querySelector('.cell-score'), '::after').backgroundColor }; });
  console.log('dark joker cell:', JSON.stringify(d));
  const own = await page.evaluate(() => { const c = document.querySelector('tr.current-user-row td.prediction-cell, tr.current-user-row td.rank-col'); const n = document.querySelector('tr.current-user-row td.rank-col'); const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number); return { cell: rgb(getComputedStyle(c).backgroundColor), rank: rgb(getComputedStyle(n).backgroundColor) }; });
  console.log('dark: the signed-in player\'s own row is green (not gold):', JSON.stringify(own), own.cell[1] > own.cell[0] && own.rank[1] > own.rank[0] && own.rank[1] > own.rank[2]);
  console.log('dark works (the Joker bar is the brighter gold, no background shading):', /245, 207, 106/.test(d.barBg) && !/232, 176, 42|245, 207, 106/.test(d.bg));
  await page.screenshot({path:'/tmp/claude-0/-home-user-six-nations/55e70b8c-24a4-53e8-973b-d120bef1189e/scratchpad/simple-dark.png', clip:{x:0,y:150,width:390,height:520}});
  // iPhone/iPad: header cells have a 24px page-coloured spacer on top (border-top); the Joker header's gold bar must show at the top of the green area, below that spacer.
  // Chromium does not match the iOS-only @supports, so the same rules are injected as plain CSS.
  const css = require('fs').readFileSync(path.replace('index.html', 'styles.css'), 'utf8');
  let ios = '';
  for (let at = css.indexOf('@supports (-webkit-touch-callout: none)'); at !== -1; at = css.indexOf('@supports (-webkit-touch-callout: none)', at + 1)) {
    let depth = 0;
    for (let e = css.indexOf('{', at); e < css.length; e++) { if (css[e] === '{') depth++; if (css[e] === '}') { depth--; if (!depth) { ios += '@media all ' + css.slice(css.indexOf('{', at), e + 1) + '\n'; break; } } }
  }
  await page.addStyleTag({ content: ios });
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t); window.scrollTo(0, 0); }, theme); await page.waitForTimeout(400);
    const box = await page.evaluate(() => { const th = document.querySelector('.summary-table:not(.summary-table-clone) th.joker-eligible-header'); const r = th.querySelector('.match-header-bottom').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top, bt: 0 }; });
    const sample = async (dy) => { const buf = await page.screenshot({ clip: { x: Math.floor(box.x), y: Math.floor(box.y + box.bt + dy), width: 1, height: 1 } }); return await page.evaluate(async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); }, buf.toString('base64')); };
    const bar = await sample(-4), head = await sample(-14);
    const goldish = c => c[0] > 180 && c[1] > 140 && c[2] < 140;   // yellow-gold, not green
    console.log(theme + ' iOS: gold bar shows just above the score chip of the Joker header, header colour above the bar:', goldish(bar) && !goldish(head), bar, head);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-ios-' + theme + '.png', clip: { x: 0, y: Math.max(0, box.y - 10), width: 390, height: 150 } });
  }
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
  await page.reload(); await page.waitForTimeout(1500);
  console.log('remembered after reload:', await page.evaluate(() => document.body.classList.contains('summary-simple') && summaryViewMode === 'simple' && localStorage.getItem('summaryViewMode') === 'simple'));
  console.log('errors', errors);
  await browser.close();
})();
