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
      {id:1,username:'ben',nickname:'Ben',supported_teams:null,auth_user_id:'u-ben@example.com'},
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
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => { window.__noTourPrompts = true; });
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  await page.route('**/@supabase/supabase-js**', r => r.fulfill({contentType:'application/javascript', body: mock}));
  await page.route('**/cdn.jsdelivr.net/**', r => r.request().url().includes('supabase') ? r.fallback() : r.fulfill({contentType:'application/javascript', body:''}));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({body:''}));
  await page.goto('file://' + path); await page.waitForTimeout(Math.min(800, 40));
  await page.fill('#loginEmail', 'ben@example.com'); await page.click('#sendLoginCodeBtn'); await page.waitForTimeout(Math.min(150, 40));
  await page.fill('#loginCode', '123456'); await page.click('#verifyCodeBtn'); await page.waitForTimeout(Math.min(1000, 40));
  await page.dispatchEvent('.admin-top-tab', 'click'); await page.waitForTimeout(300);
  const sections = [['Setup Checklist', 'checklistTab'], ['Fixtures and Scores', 'resultsTab'], ['Predictions', 'scoreCorrectionsTab'], ['Competitors', 'competitorsTab'], ['Guesser Rules', 'rulesTab'], ['Prize Fund', 'prizeFundTab'], ['Years', 'yearsTab'], ['Database Recovery', 'recoveryTab'], ['Usage Report', 'usageReportTab'], ['Help', 'adminHelpTab']];
  const info = (id) => page.evaluate((id) => ({ y: Math.round(window.scrollY), top: Math.round(document.getElementById(id).getBoundingClientRect().top), visible: !document.getElementById(id).classList.contains('hidden') }), id);
  for (const [label, id] of sections) {
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150);
    const before = await info('adminHomeTab');
    await page.click('#adminPanel .admin-tabs button:has-text("' + label + '")');
    await page.waitForTimeout(900);
    // under load (the whole suite in parallel) the first section can take longer to draw and start scrolling: wait until it has moved and settled
    for (let i = 0; i < 20; i++) { const a = await info(id); await page.waitForTimeout(250); const b = await info(id); if (b.y > 0 && a.y === b.y) break; }
    const after = await info(id);
    console.log(label + ':', JSON.stringify({ before: before.y, after }), 'scrolled down and content under the top edge:', after.visible && after.y > before.y && after.top >= 18 && after.top <= 40);
  }
  // Regression: the page-load "open at the very top" timers (300/900/2000ms after load) used to jump back to the top and undo the scroll when the
  // first admin button was tapped soon after loading (intermittent). Tapping now counts as the person having acted. Repeat the first-click case on
  // freshly loaded pages, normally and with a slowed-down CPU, and every time the section must have been scrolled into view and stay there.
  const fresh = async (throttle) => {
    const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const p2 = await c2.newPage();
    await p2.addInitScript(() => { window.__noTourPrompts = true; });
    await p2.route('**/@supabase/supabase-js**', r => r.fulfill({contentType:'application/javascript', body: mock}));
    await p2.route('**/cdn.jsdelivr.net/**', r => r.request().url().includes('supabase') ? r.fallback() : r.fulfill({contentType:'application/javascript', body:''}));
    await p2.route('**/fonts.googleapis.com/**', r => r.fulfill({body:''}));
    if (throttle) { const cdp = await c2.newCDPSession(p2); await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle }); }
    await p2.goto('file://' + path); await p2.waitForTimeout(40);
    await p2.fill('#loginEmail', 'ben@example.com'); await p2.click('#sendLoginCodeBtn'); await p2.waitForTimeout(40);
    await p2.fill('#loginCode', '123456'); await p2.click('#verifyCodeBtn'); await p2.waitForTimeout(40);
    await p2.dispatchEvent('.admin-top-tab', 'click'); await p2.waitForTimeout(100);
    await p2.click('#adminPanel .admin-tabs button:has-text("Setup Checklist")');
    await p2.waitForTimeout(2600);   // past the last (2000ms) load-time jump to the top
    const r = await p2.evaluate(() => ({ y: Math.round(window.scrollY), top: Math.round(document.getElementById('checklistTab').getBoundingClientRect().top) }));
    await c2.close();
    return r;
  };
  let freshOk = true; const freshResults = [];
  for (let i = 0; i < 10; i++) { const r = await fresh(i === 9 ? 4 : 0); freshResults.push(r); if (!(r.y > 0 && r.top >= 18 && r.top <= 40)) freshOk = false; }
  console.log('first click soon after load scrolls and stays (10 fresh pages, the last with a 4x slower CPU):', freshOk, JSON.stringify(freshResults.slice(0, 3)) + '...');

  // Re-clicking the same button scrolls again
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150);
  await page.click('#adminPanel .admin-tabs button:has-text("Years")'); await page.waitForTimeout(900);
  const again = await info('yearsTab'); console.log('re-click scrolls again:', again.y > 0 && again.top <= 40, JSON.stringify(again));
  // A script-made click (not a real tap) does not scroll
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150);
  await page.evaluate(() => { const b = [...document.querySelectorAll('#adminPanel .admin-tabs button')].find(x => /Competitors/.test(x.textContent)); b.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await page.waitForTimeout(900);
  const synth = await info('competitorsTab'); console.log('a script-made click does not scroll:', synth.y === 0, JSON.stringify(synth));
  // Reduced motion: instant
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(100);
  await page.click('#adminPanel .admin-tabs button:has-text("Prize Fund")'); await page.waitForTimeout(120);
  const rm = await info('prizeFundTab'); console.log('reduced motion jumps straight there:', rm.y > 0 && rm.top <= 40, JSON.stringify(rm));
  console.log('no ? help control or pop-up any more:', await page.evaluate(() => !document.querySelector('.admin-panel-help-btn') && !document.getElementById('adminHelpModal')));
  await page.click('#adminPanel .admin-tabs button:has-text("Help")'); await page.waitForTimeout(300);
  console.log('Help is a normal function button, selected, with its content below:', await page.evaluate(() => { const b = [...document.querySelectorAll('#adminPanel .admin-tabs button')].find(x => x.textContent.trim() === 'Help'); const c = document.getElementById('adminHelpTab'); return b.classList.contains('active') && !c.classList.contains('hidden') && /Setup Checklist/.test(c.textContent) && /Take the admin tour/.test(c.textContent); }));
  console.log('errors', JSON.stringify(errors));
  await browser.close();
})();
