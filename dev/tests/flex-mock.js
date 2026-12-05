// Shared mocked Supabase and page opener for the flexible scoring tests (dev/tests/browser/flexible-scoring*.js).
// Not a test itself (it lives outside browser/). The database is a plain object; window.__missing can list a table
// or column names to behave as if supabase/flexible_scoring_migration.sql has not been run yet.
const path = require('path').resolve(__dirname, '../../index.html');

const baseDb = () => ({
  seasons: [{ year: 2026 }],
  matches: [
    { id: 1, year: 2026, round: 1, date: 'Thu, Feb 5', time: '20:10', team1: 'France', team2: 'Ireland', actual_score1: 30, actual_score2: 20, actual_tries1: 4, actual_tries2: 2, joker_eligible: true },
    { id: 2, year: 2026, round: 1, date: 'Sat, Feb 7', time: '14:10', team1: 'Italy', team2: 'Scotland', actual_score1: 18, actual_score2: 20, actual_tries1: 2, actual_tries2: 2, joker_eligible: false },
    { id: 3, year: 2026, round: 2, date: 'Sat, Feb 14', time: '14:10', team1: 'England', team2: 'Wales', actual_score1: 25, actual_score2: 10, actual_tries1: 3, actual_tries2: 1, joker_eligible: true },
    { id: 4, year: 2026, round: 2, date: 'Sun, Feb 15', time: '15:00', team1: 'Ireland', team2: 'Italy', actual_score1: null, actual_score2: null, actual_tries1: null, actual_tries2: null, joker_eligible: false }
  ],
  users: [
    { id: 1, username: 'ben', nickname: 'Ben', supported_teams: null, auth_user_id: 'u-ben@example.com' },
    { id: 2, username: 'sam', nickname: 'Sam', supported_teams: null },
    { id: 3, username: 'ali', nickname: 'Ali', supported_teams: null },
    { id: 4, username: 'kim', nickname: 'Kim', supported_teams: null }
  ],
  predictions: [
    { id: 1, user_id: 1, match_id: 1, team1_score: 25, team2_score: 20 },
    { id: 2, user_id: 1, match_id: 2, team1_score: 20, team2_score: 18 },
    { id: 3, user_id: 1, match_id: 3, team1_score: 25, team2_score: 10 },
    { id: 4, user_id: 2, match_id: 1, team1_score: 20, team2_score: 25 },
    { id: 5, user_id: 2, match_id: 2, team1_score: 15, team2_score: 22 },
    { id: 6, user_id: 2, match_id: 3, team1_score: 30, team2_score: 12 },
    { id: 7, user_id: 3, match_id: 1, team1_score: 30, team2_score: 20 },
    { id: 8, user_id: 3, match_id: 2, team1_score: 20, team2_score: 15 },
    { id: 9, user_id: 3, match_id: 3, team1_score: 10, team2_score: 20 },
    { id: 10, user_id: 4, match_id: 1, team1_score: 22, team2_score: 21 },
    { id: 11, user_id: 4, match_id: 2, team1_score: 10, team2_score: 30 },
    { id: 12, user_id: 4, match_id: 3, team1_score: 20, team2_score: 21 }
  ],
  user_tries: [{ user_id: 1, year: 2026, total_tries: 20 }, { user_id: 2, year: 2026, total_tries: 25 }, { user_id: 3, year: 2026, total_tries: 30 }],
  user_joker_selections: [{ id: 1, user_id: 1, match_id: 1 }, { id: 2, user_id: 3, match_id: 3 }],
  user_banker_selections: [],
  admin_usernames: [{ username: 'ben' }],
  settings: [{ key: 'predictions_locked:2026', value: 'true' }],
  scoring_rules: [{ id: 1, year: 2026, correct_result_points: 3, perfect_score_bonus: 3, draw_bonus: 2, max_jokers_per_user: 1, entry_fee_amount: 10, payout_first_pct: 100, payout_second_pct: 0, payout_third_pct: 0, payout_closest_tries_pct: 0 }],
  scoring_close_tiers: [{ id: 1, year: 2026, tier_order: 1, within_points: 5, bonus_points: 1 }],
  usage_events: [], competitor_emails: []
});

const mockFor = (db) => `
(() => {
  const db = ${JSON.stringify(db)};
  window.__db = db; window.__log = [];
  const missing = () => window.__missing || [];
  const schemaError = (table, payload) => {
    if (missing().includes(table)) return { code: '42P01', message: 'relation "public.' + table + '" does not exist' };
    const rows = payload ? [].concat(payload) : [];
    const col = missing().find(c => rows.some(r => r && Object.prototype.hasOwnProperty.call(r, c)));
    return col ? { code: 'PGRST204', message: "Could not find the '" + col + "' column of '" + table + "' in the schema cache" } : null;
  };
  const match = (row, f) => f.type==='eq' ? row[f.col]===f.val : f.type==='in' ? f.vals.includes(row[f.col]) : f.type==='neq' ? row[f.col]!==f.val : f.type==='gte' ? row[f.col]>=f.val : true;
  const builder = (table) => {
    const st = { op:'select', filters:[], payload:null, single:false, opts:null };
    const run = () => {
      const err = schemaError(table, st.payload);
      window.__log.push({table, op:st.op, payload: st.payload, error: err && err.code});
      if (err) return { data: null, error: err };
      let rows = db[table] || (db[table]=[]);
      const sel = rows.filter(r => st.filters.every(f => match(r,f)));
      if (st.op==='select') { const out = sel.map(r=>({...r})); return st.single ? {data: out[0]||null, error:null} : {data: out, error:null}; }
      if (st.op==='insert') { [].concat(st.payload).forEach(p=>{ db[table].push({id: db[table].length+100, ...p}); }); return {data:null,error:null}; }
      if (st.op==='upsert') { const keys=(st.opts&&st.opts.onConflict||'id').split(','); [].concat(st.payload).forEach(p=>{ const ex=db[table].find(r=>keys.every(k=>r[k]===p[k])); if(ex) { if (!(st.opts && st.opts.ignoreDuplicates)) Object.assign(ex,p); } else db[table].push({id: db[table].length+100, ...p}); }); return {data:null,error:null}; }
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
    rpc: async (name) => {
      if (name === 'check_login_email') return {data: true, error: null};
      if (name === 'my_competitor') {
        if (!session) return {data: [], error: null};
        const row = db.users.find(x => x.auth_user_id === session.user.id);
        return {data: row ? [{username: row.username, nickname: row.nickname}] : [], error: null};
      }
      return {data: [], error: null};
    },
    auth: {
      onAuthStateChange(cb){ window.__authCb = cb; setTimeout(()=>cb('INITIAL_SESSION', session),0); return {data:{subscription:{}}}; },
      getSession: async()=>({data:{session}}),
      signInWithOtp: async()=>({error:null}),
      verifyOtp: async(a)=>{ session = {user:{id:'u-' + a.email, email:a.email}}; setTimeout(()=>window.__authCb('SIGNED_IN', session),0); return {data:{session}, error:null}; },
      signOut: async()=>{ session = null; setTimeout(()=>window.__authCb('SIGNED_OUT', null),0); return {error:null}; }
    }
  })};
})();`;

// Open the app signed in as Ben (an admin) on 2026, with the given database and optional "migration not run" list
async function openApp(browser, { db = baseDb(), missing = [], width = 1280, height = 900, errors = [] } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  await page.addInitScript((m) => { window.__noTourPrompts = true; window.__noWhatsNew = true; window.__missing = m; }, missing);
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => { (page.__dialogs = page.__dialogs || []).push(d.message()); d.accept(); });
  await page.route('**/@supabase/supabase-js**', r => r.fulfill({ contentType: 'application/javascript', body: mockFor(db) }));
  await page.route('**/cdn.jsdelivr.net/**', r => r.request().url().includes('supabase') ? r.fallback() : r.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '' }));
  await page.goto('file://' + path); await page.waitForTimeout(300);
  await page.fill('#loginEmail', 'ben@example.com'); await page.click('#sendLoginCodeBtn'); await page.waitForTimeout(100);
  await page.fill('#loginCode', '123456'); await page.click('#verifyCodeBtn'); await page.waitForTimeout(800);
  await page.evaluate(() => switchYear(2026)); await page.waitForTimeout(600);
  return { ctx, page };
}

module.exports = { baseDb, mockFor, openApp };
