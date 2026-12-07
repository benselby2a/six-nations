const { chromium } = require('playwright');
const { baseDb, openApp } = require('../flex-mock');

// Flexible scoring, the screens: picking a Banker (self and admin, one per round, never on the Joker match), the Banker mark in
// every table view, the x N super-match badge, the rules editor's new sections saving to extra_rules, the prize % validation,
// and the app working before supabase/flexible_scoring_migration.sql has been run.
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ok = (label, detail, pass) => console.log(label + ':', JSON.stringify(detail), pass);
  const bankerDb = (locked) => {
    const db = baseDb();
    db.scoring_rules[0].extra_rules = { banker: { enabled: true, multiplier: 2, penalty: 3 } };
    if (!locked) { db.settings = []; db.user_joker_selections = db.user_joker_selections.filter(r => r.user_id !== 1); }   // Ben's Joker is free to play
    return db;
  };

  // ---- 1. Before the migration: no errors, rules and fixtures still save (without the new fields) ----
  { const errs = [];
    const { ctx, page } = await openApp(browser, { errors: errs, missing: ['user_banker_selections', 'extra_rules', 'points_multiplier'] });
    await page.dispatchEvent('#appView .app-bar > .tabs .tab:has-text("Match Summary")', 'click'); await page.waitForTimeout(600);
    const s = await page.evaluate(() => ({ rows: document.querySelectorAll('.summary-table tbody tr').length, bankers: JSON.stringify(userBankerSelections), extras: getEffectiveScoringRules().extras.banker.enabled }));
    ok('before the migration the summary draws, there are no Bankers and the extras are off', s, s.rows === 4 && s.bankers === '{}' && s.extras === false);
    const saved = await page.evaluate(async () => {
      const id = await Storage.saveScoringRulesDraft({ ...activeScoringRules, correctResultPoints: 4, extras: { banker: { enabled: true } } });
      await Storage.saveMatches(matches, { skipUsageLog: true });
      const banker = await Storage.saveUserBankerSelections('ben', []);
      return { id, row: window.__db.scoring_rules[0], m: window.__db.matches[0], banker, retried: window.__log.filter(l => l.error).map(l => l.table + ':' + l.error) };
    });
    ok('saving rules and fixtures retries without the missing columns, so the rest still saves', { id: saved.id, pts: saved.row.correct_result_points, hasExtras: 'extra_rules' in saved.row, hasMult: 'points_multiplier' in saved.m, retried: saved.retried },
      saved.id === 1 && saved.row.correct_result_points === 4 && !('extra_rules' in saved.row) && !('points_multiplier' in saved.m) && saved.retried.includes('scoring_rules:PGRST204') && saved.retried.includes('matches:PGRST204'));
    ok('no page errors before the migration', errs, errs.length === 0);
    await ctx.close(); }

  // ---- 2. Picking a Banker on My Predictions (unlocked): one per round, moved by ticking another, never on the Joker match ----
  { const { ctx, page } = await openApp(browser, { db: bankerDb(false), errors });
    await page.dispatchEvent('#appView .app-bar > .tabs .tab:has-text("My Predictions")', 'click'); await page.waitForTimeout(500);
    await page.evaluate(() => openEditPredictionModal('self', 4)); await page.waitForTimeout(200);
    const m = await page.evaluate(() => ({ shown: getComputedStyle(document.getElementById('edit-prediction-banker-group')).display, label: document.getElementById('edit-prediction-banker-label').textContent, disabled: document.getElementById('edit-prediction-banker').disabled, joker: document.getElementById('edit-prediction-joker-label').textContent }));
    ok('the edit-prediction modal has a Banker tick box with the season\'s numbers, and the Joker label uses the season multiplier', m, m.shown === 'flex' && /x2 points if the result is right, -3 if wrong/.test(m.label) && !m.disabled && /Use Joker \(x2 points\)/.test(m.joker));
    await page.fill('#edit-prediction-score1', '20'); await page.fill('#edit-prediction-score2', '17');
    await page.check('#edit-prediction-banker'); await page.click('#edit-prediction-save-btn'); await page.waitForTimeout(500);
    const db1 = await page.evaluate(() => window.__db.user_banker_selections.map(r => [r.user_id, r.match_id]));
    ok('ticking Banker and saving stores the pick', db1, JSON.stringify(db1) === '[[1,4]]');
    // match 3 is in the same round (2) and Joker eligible
    await page.evaluate(() => openEditPredictionModal('self', 3)); await page.waitForTimeout(200);
    const hint = await page.evaluate(() => document.getElementById('edit-prediction-banker-hint').textContent);
    ok('the hint says the round\'s Banker is elsewhere and ticking moves it', hint, /One Banker per round: yours for Round 2 is on Ireland vs Italy\. Ticking this moves it here\./.test(hint));
    await page.check('#edit-prediction-joker'); await page.waitForTimeout(100);
    const withJoker = await page.evaluate(() => ({ disabled: document.getElementById('edit-prediction-banker').disabled, hint: document.getElementById('edit-prediction-banker-hint').textContent }));
    ok('ticking the Joker on this match turns the Banker off for it', withJoker, withJoker.disabled && /cannot go on your Joker match/.test(withJoker.hint));
    await page.uncheck('#edit-prediction-joker'); await page.check('#edit-prediction-banker'); await page.click('#edit-prediction-save-btn'); await page.waitForTimeout(500);
    const db2 = await page.evaluate(() => window.__db.user_banker_selections.map(r => [r.user_id, r.match_id]));
    ok('ticking Banker on another match in the same round moves it there', db2, JSON.stringify(db2) === '[[1,3]]');
    const ind = await page.evaluate(() => [...document.querySelectorAll('.banker-indicator')].map(e => e.closest('tr').id));
    ok('My Predictions marks the Banker match', ind, JSON.stringify(ind) === '["match-card-3"]');
    await ctx.close(); }

  // ---- 3. Locked, with Sam's Banker on the x2 super match: icons, badge, Classic mark and pop-up, admin editing ----
  { const db = bankerDb(true);
    db.user_banker_selections = [{ id: 1, user_id: 2, match_id: 3 }];
    db.matches[2].points_multiplier = 2;
    const { ctx, page } = await openApp(browser, { db, errors });
    await page.dispatchEvent('#appView .app-bar > .tabs .tab:has-text("Match Summary")', 'click'); await page.waitForTimeout(600);
    await page.evaluate(() => setSummaryView('compact')); await page.waitForTimeout(500);
    const d = await page.evaluate(() => {
      const cell = document.querySelector('td[data-chat-user="sam"][data-chat-match="3"], td[data-pred-user="sam"][data-pred-match="3"]') || [...document.querySelectorAll('.summary-table tbody tr')].find(tr => /Sam/.test(tr.textContent));
      const samRow = [...document.querySelectorAll('.summary-table tbody tr')].find(tr => /Sam/.test(tr.querySelector('.competitor-col, td:nth-child(2)').textContent));
      const header = document.querySelector('.summary-table th[data-chat-match="3"]');
      return { bankers: document.querySelectorAll('.summary-table .banker-inline').length, inSam: !!(samRow && samRow.querySelector('.banker-inline')), label: (samRow && samRow.querySelector('.banker-inline') || {}).getAttribute ? samRow.querySelector('.banker-inline').getAttribute('aria-label') : null,
        badge: header && header.querySelector('.match-mult-badge') ? header.querySelector('.match-mult-badge').textContent : null, otherBadges: [...document.querySelectorAll('.summary-table .match-mult-badge')].filter(b => !b.closest('th[data-chat-match="3"]')).length };
    });
    ok('Compact: Sam\'s Banker shows as a 🏦 icon (labelled Banker) in the cell, no extra column', d, d.bankers === 1 && d.inSam && d.label === 'Banker');
    ok('the x2 super match has a x2 badge in its header (and only that match)', [d.badge, d.otherBadges], d.badge === '×2' && d.otherBadges === 0);
    const adminList = await page.evaluate(() => { renderAdminMatches(); return [...document.querySelectorAll('#adminMatchesContainer tr')].map(tr => (tr.querySelector('.match-mult-badge') || {}).textContent || ''); });
    ok('the admin fixtures list shows the x2 badge on that fixture only', adminList, adminList.filter(Boolean).length === 1 && adminList.includes('×2'));
    await page.evaluate(() => openFixtureChat(3, 'sam')); await page.waitForTimeout(300);
    const chat = await page.evaluate(() => document.getElementById('fixtureChatBody').textContent.replace(/\s+/g, ' '));
    ok('the cell pop-up shows the Banker and Super match parts of the score and the Banker line with the season\'s numbers', chat.slice(0, 300),
      /Banker x2 \(5 to 10\)/.test(chat) && /Super match x2 \(10 to 20\)/.test(chat) && /20 pts/.test(chat) && /Points x2 if the result is right, -3 if wrong/.test(chat));
    await page.evaluate(() => closeFixtureChat()); await page.waitForTimeout(200);
    await page.evaluate(() => openFixtureChat(3)); await page.waitForTimeout(300);
    const head = await page.evaluate(() => document.getElementById('fixtureChatBody').textContent.replace(/\s+/g, ' '));
    ok('the match pop-up says the match is multiplied and uses the season\'s Joker multiplier', head.slice(0, 300), /Everyone's points for this match x2 \(super match\)/.test(head) && /points x2 for anyone who plays their Joker here/.test(head));
    await page.evaluate(() => closeFixtureChat()); await page.waitForTimeout(200);
    await page.evaluate(() => setSummaryView('simple')); await page.waitForTimeout(500);
    const j = await page.evaluate(() => { const m = document.querySelector('.summary-table .banker-mark'); return { mark: m && m.textContent, sr: m && m.nextElementSibling && m.nextElementSibling.textContent, icons: document.querySelectorAll('.summary-table .banker-inline').length }; });
    ok('Jumbo: a plain "B" mark with screen-reader text "Banker", no emoji', j, j.mark === 'B' && j.sr === 'Banker' && j.icons === 0);
    await page.evaluate(() => setSummaryView('classic')); await page.waitForTimeout(800);
    const c = await page.evaluate(() => {
      const cells = [...document.querySelectorAll('.pdfv-sheet td[data-pred-user="sam"][data-pred-match="3"]')].map(t => t.textContent.trim());
      const heads = [...document.querySelectorAll('.pdfv-sheet td, .pdfv-sheet th')].map(t => t.textContent.trim()).filter(t => t === 'Bkr').length;
      return { cells, heads };
    });
    ok('Classic: the Banker shows as "B" in the mark column (x is the Joker), with a Bkr column on non-Joker matches', c, c.cells[c.cells.length - 1] === 'B' && c.heads === 2);
    await page.click('.pdfv-sheet td[data-pred-user="sam"][data-pred-match="3"]'); await page.waitForTimeout(250);
    const w = await page.evaluate(() => [...document.querySelectorAll('#pdfvCellWindow .xl-grid tbody tr')].map(tr => [...tr.children].map(td => td.textContent.trim())));
    const total = Number((w.find(r => r[0] === 'Total points') || [])[2]);
    const sum = w.filter(r => !['Match', 'Player', 'Prediction', 'Result', 'Total points'].includes(r[0])).reduce((a, r) => a + Number(r[2] || 0), 0);
    ok('Classic pop-up lists the breakdown plus Banker and Super match rows, adding up to the total', { rows: w.map(r => r[0]), total, sum }, w.some(r => r[0] === 'Banker' && r[1] === 'x2') && w.some(r => r[0] === 'Super match') && Math.abs(sum - total) < 0.01 && total === 20);
    await page.keyboard.press('Escape');
    // admin edits Sam's Banker off
    await page.evaluate(() => { adminPredictionUsername = 'sam'; openEditPredictionModal('admin', 3); }); await page.waitForTimeout(200);
    const a = await page.evaluate(() => ({ checked: document.getElementById('edit-prediction-banker').checked, disabled: document.getElementById('edit-prediction-banker').disabled }));
    ok('admin prediction editing shows Sam\'s Banker ticked and editable while locked', a, a.checked && !a.disabled);
    await page.uncheck('#edit-prediction-banker'); await page.evaluate(() => savePredictionEdits()); await page.waitForTimeout(500);
    const after = await page.evaluate(() => ({ db: window.__db.user_banker_selections.length, local: JSON.stringify(userBankerSelections.sam || []) }));
    ok('the admin can remove it', after, after.db === 0 && after.local === '[]');
    await ctx.close(); }

  // ---- 4. Rules editor: new sections save to extra_rules; prize percentages still have to total 100 ----
  { const { ctx, page } = await openApp(browser, { errors });
    await page.dispatchEvent('.admin-top-tab', 'click'); await page.waitForTimeout(300);
    await page.click('#adminPanel .admin-tabs button:has-text("Guesser Rules")'); await page.waitForTimeout(500);
    const secs = await page.evaluate(() => ({ title: document.querySelector('#rulesExtrasContainer h3').textContent, heads: [...document.querySelectorAll('#rulesExtrasContainer .extras-heading')].map(h => h.textContent.trim()), joker: !!document.querySelector('#rxJokerSlot #rxJokerMultiplier') && !!document.querySelector('#rxJokerSlot #rxBankerOn'), close: !!document.querySelector('#rxCloseSlot #rxCloseApplyTo'), boxes: document.querySelectorAll('.extras-section').length, year: /20\d\d/.test(document.getElementById('rulesExtrasContainer').textContent) }));
    ok('Advanced Scoring Options sit in the page: Joker & Banker in Base Scoring, the team choice in Close Score, the rest under plain subheadings, no year in the text', secs,
      secs.title === 'Advanced Scoring Options' && JSON.stringify(secs.heads) === '["Bonus points","Multipliers","Tie-breakers"]' && secs.joker && secs.close && secs.boxes === 0 && !secs.year);
    const offs = await page.evaluate(() => [...document.querySelectorAll('#rulesExtrasContainer input[type=checkbox][id$="On"], #rxJokerSlot input[type=checkbox][id$="On"]')].map(c => [c.id, c.checked]));
    ok('every option starts switched off on a season without extras', offs, offs.length >= 9 && offs.every(o => !o[1]));
    await page.check('#rxBankerOn'); await page.fill('#rxBankerMultiplier', '3'); await page.fill('#rxBankerPenalty', '1');
    await page.selectOption('#rxJokerMultiplier', '3');
    await page.check('#rxTieOn'); await page.check('[data-tie-check="correct"]');
    await page.click('#rxTieList li[data-tie-key="correct"] [data-tie-move="up"]'); await page.click('#rxTieList li[data-tie-key="correct"] [data-tie-move="up"]');
    await page.check('#rxMarginOn'); await page.fill('#rxMarginWithin1', '0'); await page.fill('#rxMarginBonus1', '2');
    await page.check('#rxRoundMultOn'); await page.fill('#rxRoundMult2', '1.5');
    const prev = await page.evaluate(() => ({ label: document.getElementById('rulesPreviewJokerLabel').textContent, bankerShown: document.getElementById('rulesPreviewBankerGroup').style.display !== 'none' }));
    ok('the preview calculator follows the form (Joker x3 label, Banker option)', prev, prev.label === 'Apply Joker (x3)' && prev.bankerShown);
    await page.click('#rulesSaveUpdatedBtn'); await page.waitForTimeout(700);
    const saved = await page.evaluate(() => ({ x: window.__db.scoring_rules[0].extra_rules, savedAt: !!appSettings.rulesSavedAt, active: getEffectiveScoringRules().extras.banker }));
    ok('saving stores the extras on the season\'s rules row and marks the rules saved', saved,
      saved.x && saved.x.banker.enabled === true && saved.x.banker.multiplier === 3 && saved.x.banker.penalty === 1 && saved.x.jokerMultiplier === 3 && JSON.stringify(saved.x.tieBreakers) === '["correct"]'
      && JSON.stringify(saved.x.marginTiers) === '[{"within":0,"bonus":2}]' && saved.x.roundMultipliers.enabled && saved.x.roundMultipliers.byRound['2'] === 1.5 && saved.savedAt && saved.active.enabled);
    await page.click('#adminPanel .admin-tabs button:has-text("Prize Fund")'); await page.waitForTimeout(500);
    const psecs = await page.evaluate(() => [document.querySelector('#prizeExtrasContainer h3').textContent]);
    await page.check('#rxSpoonOn'); await page.selectOption('#rxSpoonMode', 'pct'); await page.fill('#rxSpoonValue', '10'); await page.waitForTimeout(100);
    const blocked = await page.evaluate(() => ({ disabled: document.getElementById('prizeSaveUpdatedBtn').disabled, err: getRulesPayloadFromForm().errors[0] }));
    ok('Prizes section: a 10% Wooden Spoon on top of 1st place 100% blocks saving (must total 100)', { psecs, blocked }, JSON.stringify(psecs) === '["Advanced Prize Options"]' && blocked.disabled && /total exactly 100/.test(blocked.err));
    await page.fill('#rulesPayoutFirstPct', '80'); await page.check('#rxRoundPrizeOn'); await page.fill('#rxRoundPrizePct', '10'); await page.waitForTimeout(100);
    await page.click('#prizeSaveUpdatedBtn'); await page.waitForTimeout(700);
    const p = await page.evaluate(() => ({ x: window.__db.scoring_rules[0].extra_rules, first: window.__db.scoring_rules[0].payout_first_pct, prizeSaved: !!appSettings.prizeSavedAt }));
    ok('80% + 10% round winners + 10% Wooden Spoon saves; the rules saved earlier are kept', p, p.first === 80 && p.x.roundPrizePct === 10 && p.x.spoon.mode === 'pct' && p.x.spoon.value === 10 && p.x.banker.multiplier === 3 && p.prizeSaved);
    // Load Default Prize Fund: prize values back to the defaults in the form (not saved), scoring settings untouched
    await page.click('#prizeDefaultBtn'); await page.waitForTimeout(200);
    const dp = await page.evaluate(() => { const f = getRulesPayloadFromForm().payload; return { first: f.payoutFirstPct, round: f.extras.roundPrizePct, spoon: f.extras.spoon.value, banker: f.extras.banker.multiplier, joker: f.extras.jokerMultiplier, savedFirst: window.__db.scoring_rules[0].payout_first_pct }; });
    ok('Load Default Prize Fund puts the prize values back to the defaults in the form, keeps the scoring settings, saves nothing', dp,
      dp.first === 0 && dp.round === 0 && dp.spoon === 0 && dp.banker === 3 && dp.joker === 3 && dp.savedFirst === 80);
    await page.click('#prizeRevertBtn'); await page.waitForTimeout(500);
    // Load Default Rules: scoring back to today's defaults (extras off, Joker x2), prize values kept
    await page.click('#adminPanel .admin-tabs button:has-text("Guesser Rules")'); await page.waitForTimeout(500);
    await page.click('#rulesDefaultBtn'); await page.waitForTimeout(200);
    const dr = await page.evaluate(() => { const f = getRulesPayloadFromForm().payload; return { banker: f.extras.banker.enabled, joker: f.extras.jokerMultiplier, margin: f.extras.marginTiers.length, crp: f.correctResultPoints, first: f.payoutFirstPct, round: f.extras.roundPrizePct, savedBanker: window.__db.scoring_rules[0].extra_rules.banker.enabled }; });
    ok('Load Default Rules sets the scoring back to the defaults (extras off, Joker x2), keeps the prize values, saves nothing', dr,
      dr.banker === false && dr.joker === 2 && dr.margin === 0 && dr.crp === 3 && dr.first === 80 && dr.round === 10 && dr.savedBanker === true);
    await ctx.close(); }

  console.log('pageerrors', errors.length, errors.slice(0, 3));
  await browser.close();
})();
