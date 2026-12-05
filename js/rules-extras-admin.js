// Admin: the optional scoring extras (scoring_rules.extra_rules) in the Rules and Prize Fund forms.
// Classic script (shared global scope); load order is set in js/load-order.txt.
// Every option has an on/off switch and a one-line explanation; switched off, a season scores as it always has.

        const EXTRAS_TIEBREAK_TEXT = {
            perfect: 'Most perfect scores',
            tries: 'Closest total tries guess',
            correct: 'Most correct results',
            fewestJokers: 'Fewest Jokers used'
        };

        function rxEl(id) { return document.getElementById(id); }
        function rxChecked(id) { const el = rxEl(id); return !!(el && el.checked); }
        function rxValue(id) { const el = rxEl(id); return el ? String(el.value || '').trim() : ''; }

        function rxSwitch(id, label, checked, help) {
            return `<div class="extras-row"><label><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}> <strong>${label}</strong></label></div>`
                + (help ? `<p class="extras-help">${help}</p>` : '');
        }

        function rxNumber(id, label, value, attrs = 'min="0" step="1"') {
            return `<label for="${id}">${label} <input type="number" id="${id}" ${attrs} value="${value === null || value === undefined ? '' : value}"></label>`;
        }

        function rxTierRows(prefix, tiers, withinLabel) {
            let html = '';
            for (let i = 1; i <= 3; i += 1) {
                const t = tiers[i - 1] || null;
                html += `<div class="extras-row extras-sub">Tier ${i}: ${rxNumber(`${prefix}Within${i}`, withinLabel, t ? t.within : '')} ${rxNumber(`${prefix}Bonus${i}`, 'bonus', t ? t.bonus : '')}</div>`;
            }
            return html;
        }

        function getRoundsForExtrasForm(byRound) {
            const fromMatches = (matches || []).map(m => Number(m.round) || 0).filter(r => r > 0);
            const fromRules = Object.keys(byRound || {}).map(Number).filter(r => r > 0);
            const rounds = [...new Set([...fromMatches, ...fromRules])].sort((a, b) => a - b);
            return rounds.length ? rounds : [1, 2, 3, 4, 5];
        }

        function renderExtrasForm(extras) {
            const e = extras || normalizeScoringExtras(null);
            const rulesBox = rxEl('rulesExtrasContainer');
            if (rulesBox) {
                const rounds = getRoundsForExtrasForm(e.roundMultipliers.byRound);
                const order = [...e.tieBreakers, ...TIE_BREAKER_KEYS.filter(k => !e.tieBreakers.includes(k))];
                rulesBox.innerHTML = `
                    <h3>More scoring options</h3>
                    <p style="margin: 0 0 0.8rem 0; font-size: 0.9rem; opacity: 0.85;">Optional extras for ${escapeHtml(String(selectedYear))}. Each is off until you switch it on; everything here shows in the score breakdowns and the rules text.</p>

                    <details class="extras-section" open><summary>Scoring extras</summary>
                        <div class="extras-row"><label for="rxCloseApplyTo"><strong>Close-score bonus applies to</strong>
                            <select id="rxCloseApplyTo">
                                <option value="both" ${e.closeApplyTo === 'both' ? 'selected' : ''}>Both teams</option>
                                <option value="winner" ${e.closeApplyTo === 'winner' ? 'selected' : ''}>Winning team only</option>
                                <option value="loser" ${e.closeApplyTo === 'loser' ? 'selected' : ''}>Losing team only</option>
                            </select></label></div>
                        <p class="extras-help">Which team's score earns the close-score bonus (a draw always counts both).</p>
                        ${rxSwitch('rxMarginOn', 'Winning margin bonus', e.marginTiers.length > 0, 'Right result and the winning margin within the set points of the real one. "Within 0" is the exact margin; the best tier counts.')}
                        ${rxTierRows('rxMargin', e.marginTiers, 'margin within')}
                        ${rxSwitch('rxTotalOn', 'Total points bonus', e.totalTiers.length > 0, 'Both teams\' points added together, within the set points of the real total.')}
                        ${rxTierRows('rxTotal', e.totalTiers, 'total within')}
                        <div class="extras-row extras-sub"><label><input type="checkbox" id="rxTotalNeedsResult" ${e.totalNeedsResult ? 'checked' : ''}> Only with the right result</label></div>
                        ${rxSwitch('rxNarrowOn', 'Narrow miss', e.narrowMiss.enabled, 'Wrong result, but the real game and the prediction were both decided by the set margin or less.')}
                        <div class="extras-row extras-sub">${rxNumber('rxNarrowMargin', 'margin up to', e.narrowMiss.margin)} ${rxNumber('rxNarrowPoints', 'points', e.narrowMiss.points)}</div>
                        ${rxSwitch('rxMinorityOn', 'Minority pick bonus', e.minority.enabled, 'Right result that no more than the set share of the players who predicted the match also got.')}
                        <div class="extras-row extras-sub">${rxNumber('rxMinorityPct', 'share up to %', e.minority.pct, 'min="0" max="100" step="1"')} ${rxNumber('rxMinorityPoints', 'points', e.minority.points)}</div>
                        ${rxSwitch('rxStreakOn', 'Streak bonus', e.streak.enabled, 'Points on the match that completes a run of right results in a row (and again every run after that).')}
                        <div class="extras-row extras-sub">${rxNumber('rxStreakLength', 'run of', e.streak.length, 'min="2" step="1"')} ${rxNumber('rxStreakPoints', 'points', e.streak.points)}</div>
                    </details>

                    <details class="extras-section" open><summary>Joker &amp; Banker</summary>
                        <div class="extras-row"><label for="rxJokerMultiplier"><strong>Joker multiplier</strong>
                            <select id="rxJokerMultiplier">
                                <option value="2" ${e.jokerMultiplier === 2 ? 'selected' : ''}>x2</option>
                                <option value="3" ${e.jokerMultiplier === 3 ? 'selected' : ''}>x3</option>
                            </select></label></div>
                        <p class="extras-help">A Joker multiplies that match's points by this.</p>
                        ${rxSwitch('rxJokerRoundOn', 'Jokers per round limit', e.jokerMaxPerRound > 0, 'At most this many Jokers in any one round (as well as the season limit above).')}
                        <div class="extras-row extras-sub">${rxNumber('rxJokerMaxPerRound', 'per round', e.jokerMaxPerRound > 0 ? e.jokerMaxPerRound : 1, 'min="1" step="1"')}</div>
                        ${rxSwitch('rxJokerPenaltyOn', 'Joker penalty', e.jokerPenalty > 0, 'Points taken off when a Joker is played on a wrong result (a match never goes below 0).')}
                        <div class="extras-row extras-sub">${rxNumber('rxJokerPenalty', 'minus', e.jokerPenalty > 0 ? e.jokerPenalty : 2)}</div>
                        ${rxSwitch('rxBankerOn', 'Banker', e.banker.enabled, 'Each player may pick one Banker match per round (not their Joker match): points multiplied if the result is right, points off if wrong.')}
                        <div class="extras-row extras-sub">${rxNumber('rxBankerMultiplier', 'right: x', e.banker.multiplier, 'min="1" step="0.5"')} ${rxNumber('rxBankerPenalty', 'wrong: minus', e.banker.penalty)}</div>
                    </details>

                    <details class="extras-section" open><summary>Multipliers</summary>
                        ${rxSwitch('rxRoundMultOn', 'Round multipliers', e.roundMultipliers.enabled, 'Multiply every match\'s points in a round, for example x1.5 for the last round. Super matches are set per fixture on the Fixtures screen.')}
                        <div class="extras-row extras-sub">${rounds.map(r => rxNumber(`rxRoundMult${r}`, `Round ${r} x`, e.roundMultipliers.byRound[r] !== undefined ? e.roundMultipliers.byRound[r] : 1, 'min="0" step="0.25" data-round-mult="' + r + '"')).join(' ')}</div>
                    </details>

                    <details class="extras-section" open><summary>Tie-breakers</summary>
                        ${rxSwitch('rxTieOn', 'Break ties on points', e.tieBreakers.length > 0, 'Players level on points are ordered by the ticked tie-breakers, top first. Players level on all of them share a place.')}
                        <ul class="tiebreak-list extras-sub" id="rxTieList">
                            ${order.map(k => `<li data-tie-key="${k}"><label><input type="checkbox" data-tie-check="${k}" ${e.tieBreakers.includes(k) ? 'checked' : ''}> ${EXTRAS_TIEBREAK_TEXT[k]}</label>
                                <button type="button" class="btn-small" data-tie-move="up" aria-label="Move ${EXTRAS_TIEBREAK_TEXT[k]} up">↑</button>
                                <button type="button" class="btn-small" data-tie-move="down" aria-label="Move ${EXTRAS_TIEBREAK_TEXT[k]} down">↓</button></li>`).join('')}
                        </ul>
                    </details>`;
            }
            const prizeBox = rxEl('prizeExtrasContainer');
            if (prizeBox) {
                prizeBox.innerHTML = `
                    <h3>More prizes</h3>
                    <p style="margin: 0 0 0.8rem 0; font-size: 0.9rem; opacity: 0.85;">Optional extra prizes for ${escapeHtml(String(selectedYear))}. Percentages here count towards the 100% total above.</p>
                    <details class="extras-section" open><summary>Prizes</summary>
                        ${rxSwitch('rxRoundPrizeOn', 'Round winner prize', e.roundPrizePct > 0, 'A share of the fund split evenly between the rounds; the top scorer of each round wins it (ties share).')}
                        <div class="extras-row extras-sub">${rxNumber('rxRoundPrizePct', 'of fund %', e.roundPrizePct > 0 ? e.roundPrizePct : '', 'min="0" step="0.01"')}</div>
                        ${rxSwitch('rxSpoonOn', 'Wooden Spoon', e.spoon.value > 0, 'A prize for last place (ties share): a fixed amount taken from the fund first, or a percentage of it.')}
                        <div class="extras-row extras-sub">
                            <label for="rxSpoonMode">as <select id="rxSpoonMode">
                                <option value="amount" ${e.spoon.mode === 'amount' ? 'selected' : ''}>a fixed amount (GBP)</option>
                                <option value="pct" ${e.spoon.mode === 'pct' ? 'selected' : ''}>a % of the fund</option>
                            </select></label>
                            ${rxNumber('rxSpoonValue', 'value', e.spoon.value > 0 ? e.spoon.value : '', 'min="0" step="0.01"')}
                        </div>
                    </details>`;
            }
            syncExtrasFormState();
        }

        // Grey out the settings of switched-off options
        function syncExtrasFormState() {
            const groups = [
                ['rxMarginOn', ['rxMarginWithin1', 'rxMarginBonus1', 'rxMarginWithin2', 'rxMarginBonus2', 'rxMarginWithin3', 'rxMarginBonus3']],
                ['rxTotalOn', ['rxTotalWithin1', 'rxTotalBonus1', 'rxTotalWithin2', 'rxTotalBonus2', 'rxTotalWithin3', 'rxTotalBonus3', 'rxTotalNeedsResult']],
                ['rxNarrowOn', ['rxNarrowMargin', 'rxNarrowPoints']],
                ['rxMinorityOn', ['rxMinorityPct', 'rxMinorityPoints']],
                ['rxStreakOn', ['rxStreakLength', 'rxStreakPoints']],
                ['rxJokerRoundOn', ['rxJokerMaxPerRound']],
                ['rxJokerPenaltyOn', ['rxJokerPenalty']],
                ['rxBankerOn', ['rxBankerMultiplier', 'rxBankerPenalty']],
                ['rxRoundPrizeOn', ['rxRoundPrizePct']],
                ['rxSpoonOn', ['rxSpoonMode', 'rxSpoonValue']]
            ];
            groups.forEach(([sw, ids]) => {
                if (!rxEl(sw)) return;
                const on = rxChecked(sw);
                ids.forEach(id => { const el = rxEl(id); if (el) el.disabled = !on; });
            });
            const roundOn = rxChecked('rxRoundMultOn');
            document.querySelectorAll('[data-round-mult]').forEach(el => { el.disabled = !roundOn; });
            const tieOn = rxChecked('rxTieOn');
            document.querySelectorAll('#rxTieList input, #rxTieList button').forEach(el => { el.disabled = !tieOn; });
            const bankerPreview = rxEl('rulesPreviewBankerGroup');
            if (bankerPreview) bankerPreview.style.display = rxChecked('rxBankerOn') ? '' : 'none';
            const jokerLabel = rxEl('rulesPreviewJokerLabel');
            if (jokerLabel) jokerLabel.textContent = `Apply Joker (x${rxValue('rxJokerMultiplier') || 2})`;
        }

        // Read the extras from the form: { extras, errors }. Without the extras markup (form not drawn) the saved extras stay.
        function readExtrasForm() {
            const errors = [];
            if (!rxEl('rulesExtrasContainer') || !rxEl('rxCloseApplyTo')) {
                return { extras: normalizeScoringExtras(activeScoringRules && activeScoringRules.extras), errors };
            }
            const numberOf = (id, label, { min = 0, integer = false, max = Infinity } = {}) => {
                const raw = rxValue(id);
                const n = Number(raw);
                if (raw === '' || !Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
                    errors.push(`${label} must be ${integer ? 'a whole number' : 'a number'} ${min} or higher${max !== Infinity ? ` (up to ${max})` : ''}.`);
                    return min;
                }
                return n;
            };
            const tiersOf = (prefix, name) => {
                const out = [];
                for (let i = 1; i <= 3; i += 1) {
                    const w = rxValue(`${prefix}Within${i}`);
                    const b = rxValue(`${prefix}Bonus${i}`);
                    if (!w && !b) continue;
                    if (!w || !b) { errors.push(`${name} tier ${i} needs both "within" and "bonus".`); continue; }
                    out.push({ within: numberOf(`${prefix}Within${i}`, `${name} tier ${i} within`, { integer: true }), bonus: numberOf(`${prefix}Bonus${i}`, `${name} tier ${i} bonus`, { integer: true }) });
                }
                if (out.length === 0) errors.push(`${name}: add at least one tier, or switch it off.`);
                return out;
            };
            const extras = {
                closeApplyTo: rxValue('rxCloseApplyTo') || 'both',
                marginTiers: rxChecked('rxMarginOn') ? tiersOf('rxMargin', 'Winning margin bonus') : [],
                totalTiers: rxChecked('rxTotalOn') ? tiersOf('rxTotal', 'Total points bonus') : [],
                totalNeedsResult: rxEl('rxTotalNeedsResult') ? rxChecked('rxTotalNeedsResult') : true,
                narrowMiss: { enabled: rxChecked('rxNarrowOn'), margin: 3, points: 1 },
                minority: { enabled: rxChecked('rxMinorityOn'), pct: 25, points: 2 },
                streak: { enabled: rxChecked('rxStreakOn'), length: 3, points: 2 },
                jokerMultiplier: Number(rxValue('rxJokerMultiplier')) === 3 ? 3 : 2,
                jokerMaxPerRound: 0,
                jokerPenalty: 0,
                banker: { enabled: rxChecked('rxBankerOn'), multiplier: 2, penalty: 0 },
                roundMultipliers: { enabled: rxChecked('rxRoundMultOn'), byRound: {} },
                tieBreakers: [],
                roundPrizePct: 0,
                spoon: { mode: rxValue('rxSpoonMode') === 'pct' ? 'pct' : 'amount', value: 0 }
            };
            // Switched-off options keep their numbers (so switching back on restores them), but only valid ones are checked
            const keep = (on, id, label, opts, fallback) => (on ? numberOf(id, label, opts) : (Number.isFinite(Number(rxValue(id))) && rxValue(id) !== '' ? Number(rxValue(id)) : fallback));
            extras.narrowMiss.margin = keep(extras.narrowMiss.enabled, 'rxNarrowMargin', 'Narrow miss margin', { integer: true }, 3);
            extras.narrowMiss.points = keep(extras.narrowMiss.enabled, 'rxNarrowPoints', 'Narrow miss points', { integer: true }, 1);
            extras.minority.pct = keep(extras.minority.enabled, 'rxMinorityPct', 'Minority share %', { max: 100 }, 25);
            extras.minority.points = keep(extras.minority.enabled, 'rxMinorityPoints', 'Minority bonus points', { integer: true }, 2);
            extras.streak.length = keep(extras.streak.enabled, 'rxStreakLength', 'Streak length', { min: 2, integer: true }, 3);
            extras.streak.points = keep(extras.streak.enabled, 'rxStreakPoints', 'Streak bonus points', { integer: true }, 2);
            if (rxChecked('rxJokerRoundOn')) extras.jokerMaxPerRound = numberOf('rxJokerMaxPerRound', 'Jokers per round', { min: 1, integer: true });
            if (rxChecked('rxJokerPenaltyOn')) extras.jokerPenalty = numberOf('rxJokerPenalty', 'Joker penalty', { min: 1, integer: true });
            extras.banker.multiplier = keep(extras.banker.enabled, 'rxBankerMultiplier', 'Banker multiplier', { min: 1 }, 2);
            extras.banker.penalty = keep(extras.banker.enabled, 'rxBankerPenalty', 'Banker penalty', { integer: true }, 0);
            document.querySelectorAll('[data-round-mult]').forEach(el => {
                const r = Number(el.getAttribute('data-round-mult'));
                const v = extras.roundMultipliers.enabled
                    ? numberOf(el.id, `Round ${r} multiplier`, { max: 10 })
                    : (Number.isFinite(Number(el.value)) && String(el.value).trim() !== '' ? Number(el.value) : 1);
                if (v !== 1) extras.roundMultipliers.byRound[r] = v;
            });
            if (extras.roundMultipliers.enabled && Object.keys(extras.roundMultipliers.byRound).length === 0) {
                errors.push('Round multipliers: set at least one round to something other than x1, or switch them off.');
            }
            if (rxChecked('rxTieOn')) {
                extras.tieBreakers = [...document.querySelectorAll('#rxTieList li')]
                    .map(li => li.getAttribute('data-tie-key'))
                    .filter(k => { const c = document.querySelector(`[data-tie-check="${k}"]`); return c && c.checked; });
                if (extras.tieBreakers.length === 0) errors.push('Tie-breakers: tick at least one, or switch them off.');
            }
            if (rxEl('rxRoundPrizeOn') && rxChecked('rxRoundPrizeOn')) {
                extras.roundPrizePct = numberOf('rxRoundPrizePct', 'Round winner prize %', { max: 100 });
                if (extras.roundPrizePct === 0) errors.push('Round winner prize % must be more than 0, or switch it off.');
            }
            if (rxEl('rxSpoonOn') && rxChecked('rxSpoonOn')) {
                extras.spoon.value = numberOf('rxSpoonValue', 'Wooden Spoon value', extras.spoon.mode === 'pct' ? { max: 100 } : {});
                if (extras.spoon.value === 0) errors.push('Wooden Spoon value must be more than 0, or switch it off.');
            }
            return { extras, errors };
        }

        function initializeExtrasFormBindings() {
            ['rulesExtrasContainer', 'prizeExtrasContainer'].forEach(id => {
                const box = rxEl(id);
                if (!box || box.dataset.bound) return;
                box.dataset.bound = '1';
                const changed = () => {
                    syncExtrasFormState();
                    setRulesFeedback('');
                    updateRulesPublishState();
                    renderRulesPreview();
                };
                box.addEventListener('input', changed);
                box.addEventListener('change', changed);
                box.addEventListener('click', (event) => {
                    const btn = event.target.closest('[data-tie-move]');
                    if (!btn) return;
                    const li = btn.closest('li');
                    if (!li) return;
                    if (btn.getAttribute('data-tie-move') === 'up' && li.previousElementSibling) li.parentNode.insertBefore(li, li.previousElementSibling);
                    if (btn.getAttribute('data-tie-move') === 'down' && li.nextElementSibling) li.parentNode.insertBefore(li.nextElementSibling, li);
                    btn.focus();
                    changed();
                });
            });
        }
