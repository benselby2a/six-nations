// supabase/flexible_scoring_migration.sql on a database built the way an older restore was (no new columns or Banker table):
// it adds them, runs twice, and the Banker table has the Joker table's rules (guests read only, competitors write their own rows,
// admins any; deleting a fixture or competitor removes their picks). Also on a fresh restore schema, which already has them.
const { PGlite } = require('@electric-sql/pglite');
const fs = require('fs');
const repo = require('path').resolve(__dirname, '../../..');
const appSrc = fs.readFileSync(repo + '/js/recovery-usage.js', 'utf8');
const gen = new Function(appSrc.slice(appSrc.indexOf('function generateSchemaSQL()'), appSrc.indexOf('function generateDataSQL()')) + '; return generateSchemaSQL;')();
const mig = f => fs.readFileSync(repo + '/supabase/' + f, 'utf8');
const U = n => '00000000-0000-0000-0000-0000000000' + n;
const A = U('a0'), B = U('b0');
let fail = 0; const ok = (n, c, x = '') => { if (!c) fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  -> ' + x)); };
const BEFORE = ['auth_migration', 'years_migration', 'preregistered_emails_migration', 'registered_logins_migration', 'invitations_migration', 'users_email_migration', 'second_email_migration', 'profile_second_email_migration', 'fixture_chat_migration', 'reaction_flags_migration', 'usage_events_trim_migration'];
const boot = async (oldShape) => {
  const db = new PGlite();
  await db.exec(`create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, created_at timestamptz default now(), last_sign_in_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create role anon nologin; create role authenticated nologin; create role supabase_auth_admin nologin;
    grant usage on schema public to anon, authenticated; grant usage on schema auth to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;`);
  await db.exec(gen());
  // the live database predates this change: take the new parts off again
  if (oldShape) await db.exec('drop table user_banker_selections; alter table scoring_rules drop column extra_rules; alter table matches drop column points_multiplier;');
  for (const f of BEFORE) await db.exec(mig(f + '.sql'));
  return db;
};
(async () => {
  for (const oldShape of [true, false]) {
    const tag = oldShape ? '[existing database] ' : '[fresh restore] ';
    const db = await boot(oldShape);
    await db.exec(`insert into seasons (year) values (2026) on conflict do nothing;
      insert into matches (id, year, round, team1, team2) values (1, 2026, 1, 'France', 'Ireland'), (2, 2026, 1, 'Italy', 'Wales');
      insert into scoring_rules (id, year) values (2026, 2026);`);
    await db.exec(mig('flexible_scoring_migration.sql'));
    await db.exec(mig('flexible_scoring_migration.sql'));
    ok(tag + 'the migration runs twice', true);
    const cols = (await db.query(`select (select points_multiplier from matches where id = 1) m, (select extra_rules from scoring_rules where year = 2026) x`)).rows[0];
    ok(tag + 'existing fixtures get multiplier 1 and existing rules no extras (scored as before)', Number(cols.m) === 1 && cols.x === null, JSON.stringify(cols));
    await db.exec(`insert into auth.users (id,email,email_confirmed_at) values ('${A}','ben@x.com',now()),('${B}','sam@x.com',now());
      insert into users (username,nickname,auth_user_id,email) values ('ben','Ben','${A}','ben@x.com'),('sam','Sam','${B}','sam@x.com');
      insert into admin_usernames (username) values ('ben');`);
    const ids = Object.fromEntries((await db.query('select username, id from users')).rows.map(r => [r.username, r.id]));
    const as = async (uid, role = 'authenticated') => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid || '']); await db.exec(`set role ${role}`); };
    const q = async (sql) => { try { return { ok: true, rows: (await db.query(sql)).rows }; } catch (e) { return { ok: false, err: String(e.message) }; } };
    const su = async (sql) => { await db.exec('reset role'); return db.query(sql); };
    let r;
    await as(B);
    r = await q(`insert into user_banker_selections (user_id, match_id) values (${ids.sam}, 1)`); ok(tag + 'a competitor can pick their own Banker', r.ok, r.err);
    r = await q(`insert into user_banker_selections (user_id, match_id) values (${ids.ben}, 1)`); ok(tag + '...but not someone else\'s', !r.ok);
    r = await q(`insert into user_banker_selections (user_id, match_id) values (${ids.sam}, 1)`); ok(tag + 'the same pick twice is refused (unique)', !r.ok);
    r = await q(`update matches set points_multiplier = 3 where id = 1`); const m1 = Number((await su('select points_multiplier from matches where id = 1')).rows[0].points_multiplier);
    ok(tag + 'a competitor cannot change a fixture\'s multiplier', m1 === 1, String(m1));
    await as(null, 'anon');
    r = await q('select count(*) n from user_banker_selections'); ok(tag + 'guests can read Banker picks', r.ok && Number(r.rows[0].n) === 1, r.err);
    r = await q(`delete from user_banker_selections`); const left = Number((await su('select count(*) n from user_banker_selections')).rows[0].n);
    ok(tag + 'guests cannot remove them', left === 1, r.err || String(left));
    await as(A);
    r = await q(`insert into user_banker_selections (user_id, match_id) values (${ids.sam}, 2)`); ok(tag + 'an admin can set another competitor\'s Banker', r.ok, r.err);
    r = await q(`update matches set points_multiplier = 2 where id = 2`); ok(tag + 'an admin can set a super match', r.ok, r.err);
    r = await q(`update matches set points_multiplier = 0 where id = 2`); ok(tag + '...but not a multiplier of 0', !r.ok);
    r = await q(`update scoring_rules set extra_rules = '{"banker":{"enabled":true}}' where year = 2026`); ok(tag + 'an admin can save the season extras', r.ok, r.err);
    await su('delete from matches where id = 2');
    ok(tag + 'deleting a fixture removes its Banker picks', Number((await su('select count(*) n from user_banker_selections')).rows[0].n) === 1);
  }
  console.log(fail ? fail + ' FAILED' : 'ALL PASSED');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
