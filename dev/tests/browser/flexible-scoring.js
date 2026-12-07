const { chromium } = require('playwright');
const { baseDb, openApp } = require('../flex-mock');

// Flexible scoring, the maths: a season with no extras scores exactly as before (checked against the previous engine),
// every option adds what it should in the stated order, matches never go below 0, tie-breakers order the table,
// the round-winner and Wooden Spoon prizes split the fund, and the rules text follows the viewed season's settings.
const OLD_ENGINE = `(function (prediction, match, isJoker, rules) {
    const getResult = (a, b) => a > b ? 'team1' : b > a ? 'team2' : 'draw';
    const tierFor = (diff) => { const el = rules.closeTiers.filter(t => diff <= t.withinPoints); if (!el.length) return null;
        return el.reduce((best, t) => !best || t.bonusPoints > best.bonusPoints || (t.bonusPoints === best.bonusPoints && t.withinPoints < best.withinPoints) ? t : best, null); };
    const ar = getResult(match.actualScore1, match.actualScore2), pr = getResult(prediction.team1, prediction.team2);
    const parts = []; let base = 0;
    if (ar === pr) {
        if (rules.correctResultPoints > 0) { base += rules.correctResultPoints; parts.push('Correct Result (+' + rules.correctResultPoints + ')'); }
        const d1 = Math.abs(prediction.team1 - match.actualScore1), d2 = Math.abs(prediction.team2 - match.actualScore2);
        if (d1 === 0 && d2 === 0) { if (rules.perfectScoreBonus > 0) { base += rules.perfectScoreBonus; parts.push('Perfect Score (+' + rules.perfectScoreBonus + ')'); } }
        else { const t1 = tierFor(d1); if (t1 && t1.bonusPoints > 0) { base += t1.bonusPoints; parts.push(match.team1 + ' Close Score (+' + t1.bonusPoints + ')'); }
               const t2 = tierFor(d2); if (t2 && t2.bonusPoints > 0) { base += t2.bonusPoints; parts.push(match.team2 + ' Close Score (+' + t2.bonusPoints + ')'); } }
        if (ar === 'draw' && rules.drawBonus > 0) { base += rules.drawBonus; parts.push('Draw Bonus (+' + rules.drawBonus + ')'); }
    }
    let points = base;
    if (isJoker && base > 0) { points *= 2; parts.push('Joker Bonus (x2: ' + base + ' to ' + points + ')'); }
    return { points, summary: points === 0 ? '' : parts.join(' + ') };
})`;

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ok = (label, detail, pass) => console.log(label + ':', JSON.stringify(detail), pass);

  // ---- 1. Defaults: identical to the previous engine, for every prediction, with and without a Joker ----
  { const { ctx, page } = await openApp(browser, { errors });
    const r = await page.evaluate((oldSrc) => {
      const old = eval(oldSrc);
      const rulesSets = [normalizeScoringRules(null), normalizeScoringRules({ correctResultPoints: 2, perfectScoreBonus: 5, drawBonus: 0, maxJokersPerUser: 2,
          closeTiers: [{ tierOrder: 1, withinPoints: 3, bonusPoints: 2 }, { tierOrder: 2, withinPoints: 7, bonusPoints: 1 }] })];
      let n = 0, diffs = [];
      let seed = 7; const rnd = (k) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor(seed / 233280 * k); };
      rulesSets.forEach(rules => {
        for (let i = 0; i < 1500; i += 1) {
          const pred = { team1: rnd(45), team2: rnd(45) };
          const m = { id: 99, round: 1 + rnd(5), team1: 'France', team2: 'Wales', actualScore1: rnd(45), actualScore2: rnd(45) };
          if (i % 7 === 0) { m.actualScore2 = m.actualScore1; pred.team2 = pred.team1; }
          [false, true].forEach(j => {
            n += 1;
            const a = calculateMatchPointsBreakdownWithRules(pred, m, j, rules);
            const b = old(pred, m, j, rules);
            if (a.points !== b.points || a.summary !== b.summary) diffs.push([pred, m, j, a.points, b.points, a.summary, b.summary]);
          });
        }
      });
      const totals = getParticipantUsernames().map(u => [u, calculatePoints(u)]);
      const expected = getParticipantUsernames().map(u => [u, matches.reduce((s, m) => {
        const p = users[u].predictions[m.id]; if (!p || m.actualScore1 === null) return s;
        return s + old(p, m, isUserJokerForMatch(u, m.id), getEffectiveScoringRules()).points; }, 0)]);
      return { n, diffs: diffs.slice(0, 3), totals, expected, extras: activeScoringRules.extras };
    }, OLD_ENGINE);
    ok('a season with no saved extras scores every prediction exactly as before (points and breakdown text, 6000 cases)', { n: r.n, diffs: r.diffs }, r.n === 6000 && r.diffs.length === 0);
    ok('season totals in the summary data are unchanged (no extra_rules on the row)', { totals: r.totals, extras: r.extras }, JSON.stringify(r.totals) === JSON.stringify(r.expected) && r.extras === null);
    const def = await page.evaluate(() => ({ rules: tourRulesHtml(), ranks: sortUsersByStanding(getParticipantUsernames().map(u => ({ username: u, totalPoints: calculatePoints(u) }))).map((u, i, a) => [u.username, u.totalPoints, getStandingRank(a, i)]) }));
    const expectedRules = '<ul class="tour-list"><li>Pick the right winner (or a draw): <strong>3 points</strong>.</li><li>Get the exact score: <strong>+3</strong> bonus.</li><li>Call a draw correctly: <strong>+2</strong> bonus.</li><li>Each team\'s score within <strong>5</strong> of the real one: <strong>+1</strong>.</li><li><strong>1 Joker</strong>: choose it on a Joker eligible match and the points for that match are doubled.</li><li>Prizes (entry £10.00): 1st 100%.</li></ul>';
    ok('a default season\'s rules text is today\'s wording, word for word', def.rules, def.rules === expectedRules);
    ok('without tie-breakers, players level on points share a place', def.ranks, def.ranks.filter(r => r[1] === def.ranks[0][1]).every(r => r[2] === 1));
    await ctx.close(); }

  // ---- 2. Each option's maths ----
  { const { ctx, page } = await openApp(browser, { errors });
    const r = await page.evaluate(() => {
      const R = (extras, base = {}) => normalizeScoringRules({ ...base, extras });
      const M = (a1, a2, extra = {}) => ({ id: 500, round: 3, team1: 'France', team2: 'Wales', actualScore1: a1, actualScore2: a2, ...extra });
      const P = (p1, p2) => ({ team1: p1, team2: p2 });
      const b = (p, m, j, rules, ctx) => { const x = calculateMatchPointsBreakdownWithRules(p, m, j, rules, ctx || { runLength: 0, minorityShare: null }); return [x.points, x.summary]; };
      const out = {};
      // margin tiers (exact margin tier, best tier wins), only with the right result
      const margin = R({ marginTiers: [{ within: 0, bonus: 3 }, { within: 3, bonus: 1 }] });
      out.marginExact = b(P(28, 18), M(30, 20), false, margin);          // margin 10 v 10 -> +3, plus close tiers
      out.marginNear = b(P(22, 10), M(30, 20), false, margin);           // margin 12 v 10 -> within 3 -> +1
      out.marginWrong = b(P(10, 20), M(30, 20), false, margin);          // wrong result: nothing
      // total tiers, with and without needing the result
      const totalRes = R({ totalTiers: [{ within: 4, bonus: 2 }] });
      const totalAny = R({ totalTiers: [{ within: 4, bonus: 2 }], totalNeedsResult: false });
      out.totalRight = b(P(31, 21), M(30, 20), false, totalRes);
      out.totalWrongNeeds = b(P(20, 30), M(30, 20), false, totalRes);
      out.totalWrongAny = b(P(20, 30), M(30, 20), false, totalAny);
      // close score applies to winner only / loser only
      out.closeWinner = b(P(28, 18), M(30, 20), false, R({ closeApplyTo: 'winner' }));   // both 2 off: only the winner (France) counts
      out.closeLoser = b(P(28, 18), M(30, 20), false, R({ closeApplyTo: 'loser' }));     // both 2 off: only the loser (Wales) counts
      // narrow miss
      const narrow = R({ narrowMiss: { enabled: true, margin: 3, points: 1 } });
      out.narrowYes = b(P(20, 21), M(22, 20), false, narrow);
      out.narrowNo = b(P(10, 21), M(22, 20), false, narrow);
      // minority (share given), streak (run length given)
      const minority = R({ minority: { enabled: true, pct: 25, points: 2 } });
      out.minorityYes = b(P(30, 20), M(30, 20), false, minority, { minorityShare: 0.25, runLength: 0 });
      out.minorityNo = b(P(30, 20), M(30, 20), false, minority, { minorityShare: 0.5, runLength: 0 });
      const streak = R({ streak: { enabled: true, length: 3, points: 2 } });
      out.streak3 = b(P(25, 20), M(30, 20), false, streak, { runLength: 3 });
      out.streak4 = b(P(25, 20), M(30, 20), false, streak, { runLength: 4 });
      out.streak6 = b(P(25, 20), M(30, 20), false, streak, { runLength: 6 });
      // Joker x3 and Joker penalty (never below 0)
      out.joker3 = b(P(25, 20), M(30, 20), true, R({ jokerMultiplier: 3 }));
      out.jokerPenalty = b(P(10, 20), M(30, 20), true, R({ jokerPenalty: 3 }));
      out.jokerPenaltyNarrow = b(P(20, 21), M(22, 20), true, R({ jokerPenalty: 3, narrowMiss: { enabled: true, margin: 3, points: 5 } }));
      // Banker: x M if right, -P if wrong, ignored on the Joker match and when the season has it off
      const banker = R({ banker: { enabled: true, multiplier: 2, penalty: 3 } });
      out.bankerRight = b(P(25, 20), M(30, 20), false, banker, { isBanker: true, runLength: 0 });
      out.bankerWrong = b(P(10, 20), M(30, 20), false, banker, { isBanker: true, runLength: 0 });
      out.bankerOnJoker = b(P(25, 20), M(30, 20), true, banker, { isBanker: true, runLength: 0 });
      out.bankerOff = b(P(25, 20), M(30, 20), false, R({}), { isBanker: true, runLength: 0 });
      // match and round multipliers, rounding to whole points
      const rounds = R({ roundMultipliers: { enabled: true, byRound: { 3: 1.5 } } });
      out.superMatch = b(P(25, 20), M(30, 20, { pointsMultiplier: 2 }), false, R({}));
      out.round = b(P(25, 20), M(30, 20), false, rounds);                         // 5 x1.5 = 7.5 -> 8
      out.roundRounded = b(P(30, 20), M(30, 20), false, rounds);                  // 6 x1.5 = 9
      out.roundOdd = b(P(28, 12), M(30, 20), false, rounds);                      // 3+1 = 4 x1.5 = 6
      out.order = b(P(25, 20), M(30, 20, { pointsMultiplier: 2 }), true, R({ jokerMultiplier: 3, roundMultipliers: { enabled: true, byRound: { 3: 1.5 } }, marginTiers: [{ within: 5, bonus: 1 }] }));
      out.roundingHalf = b(P(28, 12), M(30, 20, { pointsMultiplier: 1.25 }), false, R({}));   // 4 x1.25 = 5
      out.roundingDown = b(P(23, 12), M(30, 20, { pointsMultiplier: 1.1 }), false, R({}));    // 3 x1.1 = 3.3 -> 3
      // minority and streak from the real data (no context): Italy v Scotland went 18-20: sam and kim of the four got it
      out.share = getCorrectResultShare(matches.find(m => m.id === 2));
      out.run = ['ben', 'sam', 'ali'].map(u => getCorrectResultRunLength(u, matches.find(m => m.id === 3), users[u].predictions[3]));
      return out;
    });
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    ok('margin tiers: exact margin and within-3 tiers, best tier counts, only with the right result', [r.marginExact, r.marginNear, r.marginWrong],
      r.marginExact[0] === 3 + 1 + 1 + 3 && /Exact margin \(\+3\)/.test(r.marginExact[1]) && r.marginNear[0] === 3 + 1 && /Margin within 3 \(\+1\)/.test(r.marginNear[1]) && r.marginWrong[0] === 0);
    ok('total points tiers: with the result needed, and without', [r.totalRight, r.totalWrongNeeds, r.totalWrongAny],
      r.totalRight[0] === 3 + 1 + 1 + 2 && /Total points within 4 \(\+2\)/.test(r.totalRight[1]) && r.totalWrongNeeds[0] === 0 && r.totalWrongAny[0] === 2);
    ok('close-score bonus can apply to the winner only or the loser only', [r.closeWinner, r.closeLoser], r.closeWinner[0] === 4 && /France Close/.test(r.closeWinner[1]) && !/Wales Close/.test(r.closeWinner[1]) && r.closeLoser[0] === 4 && /Wales Close/.test(r.closeLoser[1]) && !/France Close/.test(r.closeLoser[1]));
    ok('narrow miss: wrong winner but both margins 3 or less gives +1; a wide prediction gives nothing', [r.narrowYes, r.narrowNo], eq(r.narrowYes, [1, 'Narrow miss (+1)']) && r.narrowNo[0] === 0);
    ok('minority pick: +2 at 25% of predictors or fewer, nothing at 50%', [r.minorityYes, r.minorityNo], r.minorityYes[0] === 3 + 3 + 2 && /Minority pick \(\+2\)/.test(r.minorityYes[1]) && r.minorityNo[0] === 6);
    ok('streak: +2 on the 3rd and 6th right result in a row, not the 4th', [r.streak3, r.streak4, r.streak6], r.streak3[0] === 3 + 1 + 1 + 2 && /Streak of 3 \(\+2\)/.test(r.streak3[1]) && r.streak4[0] === 5 && r.streak6[0] === 7);
    ok('Joker x3 multiplies by 3', r.joker3, r.joker3[0] === 15 && /Joker Bonus \(x3: 5 to 15\)/.test(r.joker3[1]));
    ok('Joker penalty on a wrong result takes the match to 0, never below, and says so', [r.jokerPenalty, r.jokerPenaltyNarrow], r.jokerPenalty[0] === 0 && /Joker penalty \(-3\)/.test(r.jokerPenalty[1]) && /never below 0/.test(r.jokerPenalty[1]) && r.jokerPenaltyNarrow[0] === 2);
    ok('Banker: x2 if right, -3 if wrong (clamped at 0), ignored on a Joker match and when switched off', [r.bankerRight, r.bankerWrong, r.bankerOnJoker, r.bankerOff],
      r.bankerRight[0] === 10 && /Banker x2 \(5 to 10\)/.test(r.bankerRight[1]) && r.bankerWrong[0] === 0 && /Banker penalty \(-3\)/.test(r.bankerWrong[1]) && r.bankerOnJoker[0] === 10 && !/Banker/.test(r.bankerOnJoker[1]) && r.bankerOff[0] === 5);
    ok('super match x2 and round multipliers, rounded to whole points', [r.superMatch, r.round, r.roundRounded, r.roundOdd, r.roundingHalf, r.roundingDown],
      r.superMatch[0] === 10 && /Super match x2/.test(r.superMatch[1]) && r.round[0] === 8 && /Round 3 x1.5/.test(r.round[1]) && r.roundRounded[0] === 9 && r.roundOdd[0] === 6 && r.roundingHalf[0] === 5 && r.roundingDown[0] === 3 && /rounded to 3/.test(r.roundingDown[1]));
    ok('order: tiers, then Joker, then match multiplier, then round multiplier', r.order, r.order[0] === Math.round((3 + 1 + 1 + 1) * 3 * 2 * 1.5) && r.order[1].indexOf('Joker') < r.order[1].indexOf('Super match') && r.order[1].indexOf('Super match') < r.order[1].indexOf('Round 3'));
    ok('minority share and streak run come from the season\'s own predictions', [r.share, r.run], r.share === 0.5 && eq(r.run, [1, 2, 0]));
    await ctx.close(); }

  // ---- 3. A season with extras switched on: summary data, Banker, tie-breakers, prizes and every rules text ----
  { const db = baseDb();
    db.scoring_rules[0].extra_rules = {
      jokerMultiplier: 3, jokerMaxPerRound: 1, jokerPenalty: 2,
      banker: { enabled: true, multiplier: 2, penalty: 3 },
      marginTiers: [{ within: 3, bonus: 2 }], streak: { enabled: true, length: 2, points: 1 },
      roundMultipliers: { enabled: true, byRound: { 2: 1.5 } },
      tieBreakers: ['perfect', 'fewestJokers'],
      roundPrizePct: 20, spoon: { mode: 'amount', value: 5 }
    };
    db.scoring_rules[0].payout_first_pct = 80;
    db.matches[2].points_multiplier = 2;
    db.user_banker_selections = [{ id: 1, user_id: 2, match_id: 3 }];
    const { ctx, page } = await openApp(browser, { db, errors });
    const r = await page.evaluate(() => {
      const sorted = sortUsersByStanding(getParticipantUsernames().map(u => ({ username: u, totalPoints: calculatePoints(u) })));
      const proj = calculatePrizeProjection(sorted, getEffectiveScoringRules());
      const bd = getMatchPointsBreakdown(users.sam.predictions[3], matches.find(m => m.id === 3), false);
      return {
        totals: Object.fromEntries(getParticipantUsernames().map(u => [u, calculatePoints(u)])),
        ties: (() => { const t = sortUsersByStanding(['sam', 'kim', 'ali', 'ben'].map(u => ({ username: u, totalPoints: 10 }))); return t.map((u, i) => [u.username, getStandingRank(t, i)]); })(),
        samBanker: [bd.points, bd.summary],
        pool: proj.totalPool, pots: proj.pots, rounds: proj.roundPrizes.map(x => [x.round, x.winners, x.share, x.complete]), spoon: proj.spoon,
        tour: tourRulesHtml(),
        steps: tourBuildSteps('').map(s => (s.items || []).join(' ')).join(' ')
      };
    });
    ok('Sam\'s Banker on the x2 super match in a x1.5 round: (3 + 1 + 1 + margin 2 + streak 1) x2 Banker, x2 match, x1.5 round = 48', r.samBanker, r.samBanker[0] === 48 && /Banker x2/.test(r.samBanker[1]) && /Super match x2/.test(r.samBanker[1]) && /Round 2 x1.5/.test(r.samBanker[1]));
    ok('tie-breakers order players level on points (most perfect scores, then fewest Jokers); level on everything shares a place', r.ties, JSON.stringify(r.ties.slice().sort((x, y) => x[1] - y[1] || x[0].localeCompare(y[0]))) === JSON.stringify([['ali', 1], ['ben', 1], ['kim', 3], ['sam', 3]]) && r.ties[2][1] === 3);
    ok('prizes: £5 Wooden Spoon comes off the £40 fund first; 80% / 20% of the remaining £35, round pot split over 2 rounds', { pool: r.pool, pots: r.pots, rounds: r.rounds, spoon: r.spoon },
      r.pool === 40 && r.pots.spoon === 5 && r.pots[1] === 28 && r.pots.rounds === 7 && r.rounds.length === 2 && r.rounds[0][3] === true && r.rounds[1][3] === false && r.spoon.winners.length >= 1);
    const want = ['multiplied by <strong>3</strong>', 'at most 1 a round', 'a wrong result costs <strong>2</strong>', '<strong>Banker</strong>', 'x<strong>2</strong> if the result is right', '<strong>-3</strong> if it is wrong',
      'margin within <strong>3</strong>: <strong>+2</strong>', 'Streak: <strong>+1</strong> for every <strong>2</strong>', 'England v Wales <strong>x2</strong>', 'Round 2 <strong>x1.5</strong>',
      'most perfect scores, then fewest Jokers used', 'round winners 20%', 'Wooden Spoon £5.00', 'never scores below 0'];
    const missingText = want.filter(w => !r.tour.includes(w));
    ok('the rules text (tour rules step and the My Predictions rules expander) lists every switched-on option with its numbers', missingText, missingText.length === 0 && !/doubled/.test(r.tour) && !/Narrow miss|Minority/.test(r.tour));
    ok('the tour\'s predictions step mentions the Banker when the season uses it', r.steps.slice(0, 200), /Use Banker/.test(r.steps));
    // the rules shown on My Predictions are the same text
    await page.dispatchEvent('#appView .app-bar > .tabs .tab:has-text("My Predictions")', 'click'); await page.waitForTimeout(400);
    const expander = await page.evaluate(() => { const e = document.querySelector('.rules-expander'); return e ? e.innerHTML : ''; });
    ok('the My Predictions rules expander shows the same season rules', expander.length, /Banker/.test(expander) && /multiplied by <strong>3<\/strong>/.test(expander));
    await ctx.close(); }

  console.log('pageerrors', errors.length, errors.slice(0, 3));
  await browser.close();
})();
