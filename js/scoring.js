// Scoring rules and points calculation
// Classic script (shared global scope); load order is set in index.html.

        function normalizeScoringRules(sourceRules = null) {
            const fallback = {
                correctResultPoints: 3,
                perfectScoreBonus: 3,
                drawBonus: 2,
                applyClosePerTeam: true,
                maxJokersPerUser: 1,
                entryFeeAmount: 0,
                payoutFirstPct: 0,
                payoutSecondPct: 0,
                payoutThirdPct: 0,
                payoutClosestTriesPct: 0,
                closeTiers: [{ tierOrder: 1, withinPoints: 5, bonusPoints: 1 }]
            };

            const source = sourceRules || fallback;
            const closeTiers = ((source.closeTiers || fallback.closeTiers) || [])
                .map((tier, index) => ({
                    tierOrder: Math.max(1, Number(tier.tierOrder ?? index + 1) || index + 1),
                    withinPoints: Math.max(0, Number(tier.withinPoints ?? 0) || 0),
                    bonusPoints: Math.max(0, Number(tier.bonusPoints ?? 0) || 0)
                }))
                .sort((a, b) => a.withinPoints - b.withinPoints)
                .slice(0, 3);

            return {
                correctResultPoints: Math.max(0, Number(source.correctResultPoints ?? fallback.correctResultPoints) || 0),
                perfectScoreBonus: Math.max(0, Number(source.perfectScoreBonus ?? fallback.perfectScoreBonus) || 0),
                drawBonus: Math.max(0, Number(source.drawBonus ?? fallback.drawBonus) || 0),
                applyClosePerTeam: true,
                maxJokersPerUser: Math.max(0, Number(source.maxJokersPerUser ?? fallback.maxJokersPerUser) || 0),
                entryFeeAmount: Math.max(0, Number(source.entryFeeAmount ?? fallback.entryFeeAmount) || 0),
                payoutFirstPct: Math.max(0, Number(source.payoutFirstPct ?? fallback.payoutFirstPct) || 0),
                payoutSecondPct: Math.max(0, Number(source.payoutSecondPct ?? fallback.payoutSecondPct) || 0),
                payoutThirdPct: Math.max(0, Number(source.payoutThirdPct ?? fallback.payoutThirdPct) || 0),
                payoutClosestTriesPct: Math.max(0, Number(source.payoutClosestTriesPct ?? fallback.payoutClosestTriesPct) || 0),
                closeTiers: closeTiers.length > 0 ? closeTiers : fallback.closeTiers,
                extras: normalizeScoringExtras(source.extras)
            };
        }

        // Optional per-season scoring options (scoring_rules.extra_rules). Every option defaults to off,
        // or to how the game has always worked, so a season with no saved extras scores exactly as before.
        const TIE_BREAKER_KEYS = ['perfect', 'tries', 'correct', 'fewestJokers'];
        const TIE_BREAKER_LABELS = {
            perfect: 'most perfect scores',
            tries: 'closest total tries guess',
            correct: 'most correct results',
            fewestJokers: 'fewest Jokers used'
        };

        function normalizeScoringExtras(src) {
            const e = (src && typeof src === 'object') ? src : {};
            const num = (value, fallback, min = 0, max = Infinity) => {
                const n = Number(value);
                if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return fallback;
                return Math.min(max, Math.max(min, n));
            };
            const bool = (value) => value === true || value === 'true';
            const obj = (value) => (value && typeof value === 'object') ? value : {};
            const tiers = (list) => (Array.isArray(list) ? list : [])
                .map(t => ({ within: Math.round(num(t && t.within, 0, 0, 200)), bonus: num(t && t.bonus, 0, 0, 100) }))
                .filter(t => t.bonus > 0)
                .sort((a, b) => a.within - b.within)
                .slice(0, 3);
            const narrow = obj(e.narrowMiss);
            const minority = obj(e.minority);
            const streak = obj(e.streak);
            const banker = obj(e.banker);
            const spoon = obj(e.spoon);
            const rounds = obj(e.roundMultipliers);
            const byRound = {};
            Object.keys(obj(rounds.byRound)).forEach(round => {
                const r = parseInt(round, 10);
                const m = num(rounds.byRound[round], 1, 0, 10);
                if (r > 0 && m !== 1) byRound[r] = m;
            });
            return {
                closeApplyTo: ['both', 'winner', 'loser'].includes(e.closeApplyTo) ? e.closeApplyTo : 'both',
                marginTiers: tiers(e.marginTiers),
                totalTiers: tiers(e.totalTiers),
                totalNeedsResult: e.totalNeedsResult === undefined || e.totalNeedsResult === null ? true : bool(e.totalNeedsResult),
                narrowMiss: { enabled: bool(narrow.enabled), margin: Math.round(num(narrow.margin, 3, 0, 200)), points: num(narrow.points, 1, 0, 100) },
                minority: { enabled: bool(minority.enabled), pct: num(minority.pct, 25, 0, 100), points: num(minority.points, 2, 0, 100) },
                streak: { enabled: bool(streak.enabled), length: Math.round(num(streak.length, 3, 2, 50)), points: num(streak.points, 2, 0, 100) },
                jokerMultiplier: Number(e.jokerMultiplier) === 3 ? 3 : 2,
                jokerMaxPerRound: Math.round(num(e.jokerMaxPerRound, 0, 0, 20)),
                jokerPenalty: num(e.jokerPenalty, 0, 0, 100),
                banker: {
                    enabled: bool(banker.enabled),
                    multiplier: num(banker.multiplier, 2, 1, 10),
                    penalty: num(banker.penalty, 0, 0, 100)
                },
                roundMultipliers: { enabled: bool(rounds.enabled), byRound },
                tieBreakers: [...new Set((Array.isArray(e.tieBreakers) ? e.tieBreakers : []).filter(k => TIE_BREAKER_KEYS.includes(k)))],
                roundPrizePct: num(e.roundPrizePct, 0, 0, 100),
                spoon: { mode: spoon.mode === 'pct' ? 'pct' : 'amount', value: num(spoon.value, 0, 0, 100000) }
            };
        }

        function getRoundMultiplier(rules, round) {
            const rm = rules && rules.extras && rules.extras.roundMultipliers;
            if (!rm || !rm.enabled) return 1;
            const m = Number(rm.byRound[Number(round)]);
            return Number.isFinite(m) && m >= 0 ? m : 1;
        }

        function getMatchMultiplier(match) {
            const m = Number(match && match.pointsMultiplier);
            return Number.isFinite(m) && m > 0 ? m : 1;
        }

        function formatMultiplier(value) {
            return String(Math.round(Number(value) * 100) / 100);
        }

        function getEffectiveScoringRules() {
            return normalizeScoringRules(activeScoringRules);
        }

        function getUserSelectedJokerMatchIds(username) {
            const fromNewTable = userJokerSelections && Array.isArray(userJokerSelections[username])
                ? userJokerSelections[username]
                : [];
            if (fromNewTable.length > 0) {
                const eligibleIds = new Set(getEligibleJokerMatchIds());
                return [...new Set(fromNewTable.map(id => Number(id)).filter(Number.isInteger))]
                    .filter(id => eligibleIds.has(id))
                    .sort((a, b) => a - b);
            }

            return [];
        }

        function setUserSelectedJokerMatchIds(username, matchIds) {
            const normalizedUsername = (username || '').trim().toLowerCase();
            if (!normalizedUsername) return;
            const eligibleIds = new Set(getEligibleJokerMatchIds());
            const requiredJokers = getRequiredJokerCount();
            const normalized = [...new Set((matchIds || [])
                .map(id => Number(id))
                .filter(Number.isInteger))]
                .filter(id => eligibleIds.has(id))
                .sort((a, b) => a - b)
                .slice(0, requiredJokers === 0 ? 0 : requiredJokers);

            userJokerSelections[normalizedUsername] = normalized;
        }

        function isUserJokerForMatch(username, matchId) {
            const parsedMatchId = Number(matchId);
            if (!Number.isInteger(parsedMatchId)) return false;
            return getUserSelectedJokerMatchIds(username).includes(parsedMatchId);
        }

        // Banker: one match per round per player (any match but their Joker match), when the season turns it on.
        function getUserSelectedBankerMatchIds(username) {
            const list = (typeof userBankerSelections === 'object' && userBankerSelections && Array.isArray(userBankerSelections[username]))
                ? userBankerSelections[username]
                : [];
            const known = new Set((matches || []).map(m => m.id));
            return [...new Set(list.map(id => Number(id)).filter(id => Number.isInteger(id) && known.has(id)))].sort((a, b) => a - b);
        }

        function isBankerEnabled() {
            return !!getEffectiveScoringRules().extras.banker.enabled;
        }

        function isUserBankerForMatch(username, matchId) {
            if (!isBankerEnabled()) return false;
            const parsed = Number(matchId);
            if (!Number.isInteger(parsed)) return false;
            if (isUserJokerForMatch(username, parsed)) return false;
            return getUserSelectedBankerMatchIds(username).includes(parsed);
        }

        function findCloseTierForDiff(diff, rules) {
            if (!Number.isFinite(diff) || diff < 0) return null;
            const eligible = (rules.closeTiers || []).filter(tier => diff <= tier.withinPoints);
            if (eligible.length === 0) return null;

            return eligible.reduce((best, tier) => {
                if (!best) return tier;
                if (tier.bonusPoints > best.bonusPoints) return tier;
                if (tier.bonusPoints === best.bonusPoints && tier.withinPoints < best.withinPoints) return tier;
                return best;
            }, null);
        }

        // Shared scoring logic used across leaderboard, summary, and PDF export.
        // username is optional: without it the owner is found from the prediction object itself.
        function calculateMatchPoints(prediction, match, isJoker = false, username = null) {
            if (!prediction || match.actualScore1 === null || match.actualScore2 === null) {
                return null;
            }
            return getMatchPointsBreakdown(prediction, match, isJoker, username).points;
        }

        function findPredictionOwner(prediction, match) {
            if (!prediction || !match || typeof users !== 'object' || !users) return null;
            for (const username of Object.keys(users)) {
                const preds = users[username] && users[username].predictions;
                if (preds && preds[match.id] === prediction) return username;
            }
            return null;
        }

        function findBestTier(diff, tiers) {
            if (!Number.isFinite(diff) || diff < 0) return null;
            const eligible = (tiers || []).filter(t => diff <= t.within && t.bonus > 0);
            if (eligible.length === 0) return null;
            return eligible.reduce((best, t) => (!best || t.bonus > best.bonus || (t.bonus === best.bonus && t.within < best.within)) ? t : best, null);
        }

        // Share of the players who predicted this match that got the result right (0..1), or null.
        function getCorrectResultShare(match) {
            if (!match || match.actualScore1 === null || match.actualScore2 === null || typeof users !== 'object' || !users) return null;
            const actual = getResult(match.actualScore1, match.actualScore2);
            let predicted = 0;
            let correct = 0;
            Object.keys(users).forEach(username => {
                const p = users[username] && users[username].predictions && users[username].predictions[match.id];
                if (!p || p.team1 === null || p.team1 === undefined || p.team2 === null || p.team2 === undefined) return;
                predicted += 1;
                if (getResult(Number(p.team1), Number(p.team2)) === actual) correct += 1;
            });
            return predicted > 0 ? correct / predicted : null;
        }

        // Correct results in a row for this player up to and including this match (completed matches, kickoff order).
        function getCorrectResultRunLength(username, match, prediction) {
            if (!username || !users || !users[username] || !Array.isArray(matches)) return 0;
            const preds = users[username].predictions || {};
            let run = 0;
            for (const m of matches) {
                const current = m.id === match.id ? match : m;
                if (current.actualScore1 === null || current.actualScore2 === null) continue;
                const p = m.id === match.id ? prediction : preds[m.id];
                const ok = !!p && getResult(p.team1, p.team2) === getResult(current.actualScore1, current.actualScore2);
                run = ok ? run + 1 : 0;
                if (m.id === match.id) return run;
            }
            return 0;
        }

        function emptyMatchBreakdown() {
            return {
                points: 0,
                summary: '',
                basePoints: 0,
                correctResult: false,
                perfectScore: false,
                team1CloseBonus: 0,
                team2CloseBonus: 0,
                drawBonus: 0,
                jokerApplied: false,
                jokerMultiplier: 2,
                marginBonus: 0,
                totalBonus: 0,
                narrowMissBonus: 0,
                minorityBonus: 0,
                streakBonus: 0,
                jokerPenalty: 0,
                bankerApplied: false,
                bankerPenalty: 0,
                isBanker: false,
                matchMultiplier: 1,
                roundMultiplier: 1,
                extraParts: [],
                baseExtraCount: 0
            };
        }

        // Order: result and perfect score; close, margin and total tiers; draw, narrow miss and minority;
        // streak; Joker or Banker; match then round multiplier; round to whole points; never below 0.
        // ctx (optional): { username, isBanker, minorityShare, runLength }
        function calculateMatchPointsBreakdownWithRules(prediction, match, isJoker, rules, ctx = null) {
            if (!prediction || match.actualScore1 === null || match.actualScore2 === null) {
                return emptyMatchBreakdown();
            }

            const extras = rules.extras || normalizeScoringExtras(null);
            const context = ctx || {};
            const actualResult = getResult(match.actualScore1, match.actualScore2);
            const predictedResult = getResult(prediction.team1, prediction.team2);
            const correctResult = actualResult === predictedResult;
            const parts = [];
            // Rows for the Classic pop-up beyond the long-standing ones: [label, detail, points]
            const extraParts = [];
            let basePoints = 0;
            let perfectScore = false;
            let team1CloseBonus = 0;
            let team2CloseBonus = 0;
            let drawBonus = 0;
            let marginBonus = 0;
            let totalBonus = 0;
            let narrowMissBonus = 0;
            let minorityBonus = 0;
            let streakBonus = 0;
            const actualMargin = match.actualScore1 - match.actualScore2;
            const predictedMargin = prediction.team1 - prediction.team2;
            const actualTotal = match.actualScore1 + match.actualScore2;
            const predictedTotal = prediction.team1 + prediction.team2;

            if (correctResult) {
                if (rules.correctResultPoints > 0) {
                    basePoints += rules.correctResultPoints;
                    parts.push(`Correct Result (+${rules.correctResultPoints})`);
                }

                const team1Diff = Math.abs(prediction.team1 - match.actualScore1);
                const team2Diff = Math.abs(prediction.team2 - match.actualScore2);
                perfectScore = team1Diff === 0 && team2Diff === 0;

                if (perfectScore) {
                    if (rules.perfectScoreBonus > 0) {
                        basePoints += rules.perfectScoreBonus;
                        parts.push(`Perfect Score (+${rules.perfectScoreBonus})`);
                    }
                } else {
                    // Close-score bonus for both teams (default), or only the real winner or loser (a draw counts both)
                    const applyTo = extras.closeApplyTo || 'both';
                    const winnerSide = actualResult === 'draw' ? null : actualResult;
                    const sideAllowed = (side) => applyTo === 'both' || !winnerSide
                        || (applyTo === 'winner' ? side === winnerSide : side !== winnerSide);
                    const team1Tier = sideAllowed('team1') ? findCloseTierForDiff(team1Diff, rules) : null;
                    if (team1Tier && team1Tier.bonusPoints > 0) {
                        team1CloseBonus = team1Tier.bonusPoints;
                        basePoints += team1CloseBonus;
                        parts.push(`${match.team1} Close Score (+${team1CloseBonus})`);
                    }

                    const team2Tier = sideAllowed('team2') ? findCloseTierForDiff(team2Diff, rules) : null;
                    if (team2Tier && team2Tier.bonusPoints > 0) {
                        team2CloseBonus = team2Tier.bonusPoints;
                        basePoints += team2CloseBonus;
                        parts.push(`${match.team2} Close Score (+${team2CloseBonus})`);
                    }
                }

                const marginDiff = Math.abs(predictedMargin - actualMargin);
                const marginTier = findBestTier(marginDiff, extras.marginTiers);
                if (marginTier) {
                    marginBonus = marginTier.bonus;
                    basePoints += marginBonus;
                    const label = marginTier.within === 0 ? 'Exact margin' : `Margin within ${marginTier.within}`;
                    parts.push(`${label} (+${marginBonus})`);
                    extraParts.push([label, marginDiff === 0 ? 'exact' : `off by ${marginDiff}`, marginBonus]);
                }
            }

            if (correctResult || !extras.totalNeedsResult) {
                const totalDiff = Math.abs(predictedTotal - actualTotal);
                const totalTier = findBestTier(totalDiff, extras.totalTiers);
                if (totalTier) {
                    totalBonus = totalTier.bonus;
                    basePoints += totalBonus;
                    const label = totalTier.within === 0 ? 'Exact total points' : `Total points within ${totalTier.within}`;
                    parts.push(`${label} (+${totalBonus})`);
                    extraParts.push([label, totalDiff === 0 ? 'exact' : `off by ${totalDiff}`, totalBonus]);
                }
            }

            if (correctResult && actualResult === 'draw' && rules.drawBonus > 0) {
                drawBonus = rules.drawBonus;
                basePoints += drawBonus;
                parts.push(`Draw Bonus (+${drawBonus})`);
            }

            if (!correctResult && extras.narrowMiss.enabled && extras.narrowMiss.points > 0
                && Math.abs(actualMargin) <= extras.narrowMiss.margin && Math.abs(predictedMargin) <= extras.narrowMiss.margin) {
                narrowMissBonus = extras.narrowMiss.points;
                basePoints += narrowMissBonus;
                parts.push(`Narrow miss (+${narrowMissBonus})`);
                extraParts.push(['Narrow miss', `both margins ${extras.narrowMiss.margin} or less`, narrowMissBonus]);
            }

            if (correctResult && extras.minority.enabled && extras.minority.points > 0) {
                const share = context.minorityShare !== undefined ? context.minorityShare : getCorrectResultShare(match);
                if (share !== null && share !== undefined && share * 100 <= extras.minority.pct + 1e-9) {
                    minorityBonus = extras.minority.points;
                    basePoints += minorityBonus;
                    parts.push(`Minority pick (+${minorityBonus})`);
                    extraParts.push(['Minority pick', `${Math.round(share * 100)}% got it`, minorityBonus]);
                }
            }

            if (correctResult && extras.streak.enabled && extras.streak.points > 0) {
                const run = context.runLength !== undefined
                    ? context.runLength
                    : getCorrectResultRunLength(context.username || null, match, prediction);
                if (run > 0 && run % extras.streak.length === 0) {
                    streakBonus = extras.streak.points;
                    basePoints += streakBonus;
                    parts.push(`Streak of ${run} (+${streakBonus})`);
                    extraParts.push(['Streak bonus', `${run} right in a row`, streakBonus]);
                }
            }

            const baseExtraCount = extraParts.length;
            let points = basePoints;
            const jokerMultiplier = extras.jokerMultiplier || 2;
            let jokerApplied = false;
            let jokerPenalty = 0;
            let bankerApplied = false;
            let bankerPenalty = 0;
            const isBanker = !isJoker && !!context.isBanker && extras.banker.enabled;
            if (isJoker && !correctResult && extras.jokerPenalty > 0) {
                jokerPenalty = extras.jokerPenalty;
                points -= jokerPenalty;
                parts.push(`Joker penalty (-${jokerPenalty})`);
                extraParts.push(['Joker penalty', 'wrong result', -jokerPenalty]);
            } else if (isJoker && basePoints > 0) {
                jokerApplied = true;
                points *= jokerMultiplier;
                parts.push(`Joker Bonus (x${jokerMultiplier}: ${basePoints} to ${points})`);
            }
            if (isBanker) {
                if (correctResult) {
                    if (points > 0 && extras.banker.multiplier !== 1) {
                        bankerApplied = true;
                        const before = points;
                        points *= extras.banker.multiplier;
                        parts.push(`Banker x${formatMultiplier(extras.banker.multiplier)} (${formatMultiplier(before)} to ${formatMultiplier(points)})`);
                        extraParts.push(['Banker', `x${formatMultiplier(extras.banker.multiplier)}`, points - before]);
                    }
                } else if (extras.banker.penalty > 0) {
                    bankerPenalty = extras.banker.penalty;
                    points -= bankerPenalty;
                    parts.push(`Banker penalty (-${bankerPenalty})`);
                    extraParts.push(['Banker penalty', 'wrong result', -bankerPenalty]);
                }
            }

            const matchMultiplier = getMatchMultiplier(match);
            if (matchMultiplier !== 1 && points > 0) {
                const before = points;
                points *= matchMultiplier;
                parts.push(`Super match x${formatMultiplier(matchMultiplier)} (${formatMultiplier(before)} to ${formatMultiplier(points)})`);
                extraParts.push(['Super match', `x${formatMultiplier(matchMultiplier)}`, points - before]);
            }
            const roundMultiplier = getRoundMultiplier(rules, match.round);
            if (roundMultiplier !== 1 && points > 0) {
                const before = points;
                points *= roundMultiplier;
                parts.push(`Round ${match.round} x${formatMultiplier(roundMultiplier)} (${formatMultiplier(before)} to ${formatMultiplier(points)})`);
                extraParts.push([`Round ${match.round}`, `x${formatMultiplier(roundMultiplier)}`, points - before]);
            }
            const unrounded = points;
            points = Math.round(points);
            if (points !== unrounded) {
                parts.push(`rounded to ${points}`);
                extraParts.push(['Rounded', 'to whole points', points - unrounded]);
            }
            const anyPenalty = jokerPenalty > 0 || bankerPenalty > 0;
            if (points < 0) {
                extraParts.push(['Floor', 'never below 0', -points]);
                points = 0;
                parts.push('never below 0');
            }

            return {
                points,
                summary: (points === 0 && !anyPenalty) ? '' : parts.join(' + '),
                basePoints,
                correctResult,
                perfectScore,
                team1CloseBonus,
                team2CloseBonus,
                drawBonus,
                jokerApplied,
                jokerMultiplier,
                marginBonus,
                totalBonus,
                narrowMissBonus,
                minorityBonus,
                streakBonus,
                jokerPenalty,
                bankerApplied,
                bankerPenalty,
                isBanker,
                matchMultiplier,
                roundMultiplier,
                extraParts,
                baseExtraCount
            };
        }

        // Return both points and a short explanation for completed matches.
        function getMatchPointsBreakdown(prediction, match, isJoker = false, username = null) {
            const rules = getEffectiveScoringRules();
            const owner = username || findPredictionOwner(prediction, match);
            const ctx = { username: owner, isBanker: !!owner && isUserBankerForMatch(owner, match.id) };
            return calculateMatchPointsBreakdownWithRules(prediction, match, isJoker, rules, ctx);
        }

        // Calculate points based on scoring rules
        function calculatePoints(username) {
            const user = users[username];
            if (!user) return 0;
            let totalPoints = 0;

            matches.forEach(match => {
                const prediction = user.predictions[match.id];
                const matchPoints = calculateMatchPoints(prediction, match, isUserJokerForMatch(username, match.id), username);
                if (matchPoints !== null) totalPoints += matchPoints;
            });

            return totalPoints;
        }

        // Tie-breaker figures for one player (only the ones the season uses are compared).
        function getTieBreakerStats(username) {
            const user = users[username];
            const stats = { perfect: 0, correct: 0, triesDiff: Number.POSITIVE_INFINITY, jokersUsed: 0 };
            if (!user) return stats;
            matches.forEach(match => {
                if (match.actualScore1 === null || match.actualScore2 === null) return;
                const prediction = user.predictions && user.predictions[match.id];
                if (!prediction) return;
                if (getResult(prediction.team1, prediction.team2) !== getResult(match.actualScore1, match.actualScore2)) return;
                stats.correct += 1;
                if (prediction.team1 === match.actualScore1 && prediction.team2 === match.actualScore2) stats.perfect += 1;
            });
            const target = (typeof isTournamentTriesFinalized === 'function' && isTournamentTriesFinalized())
                ? getTotalActualTries()
                : (typeof getProjectedTournamentTriesTotal === 'function' ? getProjectedTournamentTriesTotal() : null);
            const guess = user.totalTries;
            if (target !== null && target !== undefined && guess !== null && guess !== undefined && guess !== '' && Number.isFinite(Number(guess))) {
                stats.triesDiff = Math.abs(Number(guess) - target);
            }
            stats.jokersUsed = getUserSelectedJokerMatchIds(username).length;
            return stats;
        }

        // Sort a list of { username, totalPoints, ... } into standings. Points first, then the season's
        // tie-breakers in order. Each entry gets a tieKey: rows with the same tieKey share a rank.
        // With no tie-breakers set this is a plain points sort, as it has always been.
        function sortUsersByStanding(list) {
            const order = getEffectiveScoringRules().extras.tieBreakers || [];
            const rows = (list || []).slice();
            if (order.length === 0) {
                rows.forEach(row => { row.tieKey = String(row.totalPoints); });
                return rows.sort((a, b) => b.totalPoints - a.totalPoints);
            }
            const metric = (stats, key) => {
                if (key === 'perfect') return -stats.perfect;
                if (key === 'correct') return -stats.correct;
                if (key === 'tries') return stats.triesDiff;
                if (key === 'fewestJokers') return stats.jokersUsed;
                return 0;
            };
            rows.forEach(row => {
                const stats = getTieBreakerStats(row.username);
                row.tieValues = order.map(key => metric(stats, key));
                row.tieKey = [row.totalPoints, ...row.tieValues].join('|');
            });
            return rows.sort((a, b) => {
                if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
                for (let i = 0; i < order.length; i += 1) {
                    if (a.tieValues[i] !== b.tieValues[i]) return a.tieValues[i] - b.tieValues[i];
                }
                return 0;
            });
        }

        // Rank of sortedUsers[index]: tied rows (same tieKey) share the rank of the first of them.
        function getStandingRank(sortedUsers, index) {
            const key = (u) => (u.tieKey !== undefined ? u.tieKey : String(u.totalPoints));
            let i = index;
            while (i > 0 && key(sortedUsers[i - 1]) === key(sortedUsers[index])) i -= 1;
            return i + 1;
        }

        // Helper function to determine result (win/draw)
        function getResult(score1, score2) {
            if (score1 > score2) return 'team1';
            if (score2 > score1) return 'team2';
            return 'draw';
        }

        function formatStatNameList(usernames) {
            const names = (usernames || []).map(username => getStattoDisplayName(username));
            if (names.length === 0) return '';
            if (names.length === 1) return names[0];
            if (names.length === 2) return `${names[0]} and ${names[1]}`;
            if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
            return `${names.slice(0, 3).join(', ')} and ${names.length - 3} others`;
        }

        function formatActualScoreline(match) {
            return `${match.team1} ${match.actualScore1}-${match.actualScore2} ${match.team2}`;
        }

        function formatPredictedOutcomeSnippet(username, match, predictedResult, prediction) {
            if (predictedResult === 'team1') {
                return `opting for ${match.team1} over ${match.team2} with a ${prediction.team1}-${prediction.team2} card`;
            }
            if (predictedResult === 'team2') {
                return `opting for ${match.team2} over ${match.team1} with a ${prediction.team1}-${prediction.team2} card`;
            }
            return `calling a ${prediction.team1}-${prediction.team2} draw in ${match.team1} vs ${match.team2}`;
        }

        function isMatchComplete(match) {
            return match.actualScore1 !== null && match.actualScore2 !== null;
        }

        function isFinalRoundRunInActive() {
            if (!matches || matches.length === 0) return false;
            const rounds = [...new Set(matches.map(match => Number(match.round) || 0))]
                .filter(round => round > 0)
                .sort((a, b) => a - b);
            if (rounds.length === 0) return false;

            const finalRound = rounds[rounds.length - 1];
            const finalRoundMatches = matches.filter(match => match.round === finalRound);
            if (finalRoundMatches.length === 0) return false;
            if (!finalRoundMatches.some(match => !isMatchComplete(match))) return false;

            const earlierRounds = matches.filter(match => (Number(match.round) || 0) < finalRound);
            return earlierRounds.every(isMatchComplete);
        }

        function getRemainingFinalRoundMatches() {
            if (!isFinalRoundRunInActive()) return [];
            const finalRound = Math.max(...matches.map(match => Number(match.round) || 0));
            return matches.filter(match => match.round === finalRound && !isMatchComplete(match));
        }

        function isTournamentComplete() {
            return matches.length > 0 && matches.every(isMatchComplete);
        }

        // ---- Other people's predictions stay hidden until predictions are locked, so nobody is influenced by them ----
        // (the tournament having started, i.e. any result in, also counts as revealed, for years that were never locked)
        function predictionsRevealed() {
            return !!(appSettings && appSettings.predictionsLocked) || matches.some(m => m.actualScore1 !== null && m.actualScore2 !== null);
        }

        // You can always see your own; everyone else's once revealed
        function canSeePredictionsOf(username) {
            return predictionsRevealed() || (!!currentUsername && username === currentUsername);
        }

        function getViewablePrediction(username, matchId) {
            if (!canSeePredictionsOf(username)) return undefined;
            const userData = users[username];
            return userData && userData.predictions ? userData.predictions[matchId] : undefined;
        }
