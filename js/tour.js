// Guided tour of the main features, started from the App Help pop-up (admin features have their own tour)
// Classic script (shared global scope); load order is set in index.html.

let tourState = null;           // { index, steps, kind }
let tourDemoActive = false;     // set by dev/tour-demo.js while the tour screenshots are taken; stops reloads from replacing example data
let tourSuppressOffer = false;

// The season's rules in plain words, built only from the viewed season's settings (getEffectiveScoringRules):
// an option that is switched off is not mentioned, and every number is the season's own.
function rulesTextItems(r) {
    const pts = (n) => `${formatMultiplier(n)} point${n === 1 ? '' : 's'}`;
    const e = r.extras;
    const tierText = (t, what) => t.within === 0 ? `exact ${what}: <strong>+${t.bonus}</strong>` : `${what} within <strong>${t.within}</strong>: <strong>+${t.bonus}</strong>`;
    const items = [];
    items.push(`Pick the right winner (or a draw): <strong>${pts(r.correctResultPoints)}</strong>.`);
    items.push(`Get the exact score: <strong>+${r.perfectScoreBonus}</strong> bonus.`);
    if (r.drawBonus > 0) items.push(`Call a draw correctly: <strong>+${r.drawBonus}</strong> bonus.`);
    const closeWho = e.closeApplyTo === 'winner' ? "The winning team's score" : e.closeApplyTo === 'loser' ? "The losing team's score" : "Each team's score";
    r.closeTiers.filter(t => t.bonusPoints > 0).forEach(t => {
        items.push(`${closeWho} within <strong>${t.withinPoints}</strong> of the real one: <strong>+${t.bonusPoints}</strong>.`);
    });
    if (e.marginTiers.length) items.push(`Right result and the winning margin close (best tier counts): ${e.marginTiers.map(t => tierText(t, 'margin')).join(', ')}.`);
    if (e.totalTiers.length) items.push(`Total points of both teams close${e.totalNeedsResult ? ' (with the right result)' : ''}: ${e.totalTiers.map(t => tierText(t, 'total')).join(', ')}.`);
    if (e.narrowMiss.enabled && e.narrowMiss.points > 0) items.push(`Narrow miss: wrong result, but the game and your prediction were both decided by <strong>${e.narrowMiss.margin}</strong> or less: <strong>+${e.narrowMiss.points}</strong>.`);
    if (e.minority.enabled && e.minority.points > 0) items.push(`Minority pick: a right result that no more than <strong>${formatMultiplier(e.minority.pct)}%</strong> of players got: <strong>+${e.minority.points}</strong>.`);
    if (e.streak.enabled && e.streak.points > 0) items.push(`Streak: <strong>+${e.streak.points}</strong> for every <strong>${e.streak.length}</strong> right results in a row.`);
    if (r.maxJokersPerUser > 0) {
        const perRound = e.jokerMaxPerRound > 0 ? ` (at most ${e.jokerMaxPerRound} a round)` : '';
        const verb = e.jokerMultiplier === 2 ? 'doubled' : `multiplied by <strong>${e.jokerMultiplier}</strong>`;
        items.push(`<strong>${r.maxJokersPerUser} Joker${r.maxJokersPerUser === 1 ? '' : 's'}</strong>${perRound}: choose ${r.maxJokersPerUser === 1 ? 'it' : 'them'} on a Joker eligible match and the points for that match are ${verb}${e.jokerPenalty > 0 ? `, but a wrong result costs <strong>${e.jokerPenalty}</strong>` : ''}.`);
    }
    if (e.banker.enabled) {
        items.push(`<strong>Banker</strong>: one match a round (not your Joker match): points x<strong>${formatMultiplier(e.banker.multiplier)}</strong> if the result is right${e.banker.penalty > 0 ? `, <strong>-${e.banker.penalty}</strong> if it is wrong` : ''}.`);
    }
    const supers = (matches || []).filter(m => getMatchMultiplier(m) !== 1);
    if (supers.length) items.push(`Super match${supers.length === 1 ? '' : 'es'}: ${supers.map(m => `${escapeHtml(m.team1)} v ${escapeHtml(m.team2)} <strong>x${formatMultiplier(getMatchMultiplier(m))}</strong>`).join(', ')}.`);
    if (e.roundMultipliers.enabled) {
        const rounds = Object.keys(e.roundMultipliers.byRound).map(Number).sort((a, b) => a - b);
        if (rounds.length) items.push(`Round multipliers: ${rounds.map(n => `Round ${n} <strong>x${formatMultiplier(e.roundMultipliers.byRound[n])}</strong>`).join(', ')}.`);
    }
    if (e.jokerPenalty > 0 || e.banker.penalty > 0) items.push('A match never scores below 0.');
    if (e.tieBreakers.length) items.push(`Level on points? Ties are broken by ${e.tieBreakers.map(k => TIE_BREAKER_LABELS[k]).join(', then ')}.`);
    const prizes = [];
    if (r.payoutFirstPct > 0) prizes.push(`1st ${r.payoutFirstPct}%`);
    if (r.payoutSecondPct > 0) prizes.push(`2nd ${r.payoutSecondPct}%`);
    if (r.payoutThirdPct > 0) prizes.push(`3rd ${r.payoutThirdPct}%`);
    if (r.payoutClosestTriesPct > 0) prizes.push(`closest tries ${r.payoutClosestTriesPct}%`);
    if (e.roundPrizePct > 0) prizes.push(`round winners ${e.roundPrizePct}% (split between the rounds)`);
    if (e.spoon.value > 0) prizes.push(`Wooden Spoon ${e.spoon.mode === 'pct' ? `${e.spoon.value}%` : formatCurrencyAmount(e.spoon.value)}`);
    if (r.entryFeeAmount > 0 || prizes.length) {
        items.push(`Prizes${r.entryFeeAmount > 0 ? ` (entry ${formatCurrencyAmount(r.entryFeeAmount)})` : ''}: ${prizes.join(', ') || 'to be confirmed'}.`);
    }
    return items;
}

function tourRulesHtml() {
    const items = rulesTextItems(getEffectiveScoringRules());
    return `<ul class="tour-list">${items.map(i => `<li>${i}</li>`).join('')}</ul>`;
}


function tourCanAddToHomeScreen() {
    const ua = navigator.userAgent || '';
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return ios && !isStandaloneApp();
}

// ---- Steps: a fixed card with a static picture of the feature (taken from the app on example data),
// numbered marks on the picture, and numbered instructions that match them. Pictures: tour-images/, js/tour-images.js ----
function tourStep(id, title, items, extra) {
    return { id, title, items, extra: extra || '' };
}

// On a phone the main tabs are the bar at the bottom of the screen; on a wider screen they are along the top
function tourOnPhone() { return !!(window.matchMedia && window.matchMedia('(max-width: 600px)').matches); }
function tourTabsPlace() { return tourOnPhone() ? 'at the bottom of the screen' : 'at the top of the screen'; }

function tourBuildSteps(rulesHtml) {
    const steps = [];
    steps.push({ id: null, title: 'Review the rules', raw: () => `<p>Here is how points are won in ${selectedYear}.</p>${rulesHtml}` });
    steps.push(tourStep('predictions', 'Add your predictions', [
        `Tap <strong>My Predictions</strong> ${tourTabsPlace()}.`,
        `Tap <strong>Edit</strong> next to a match, enter your scores, tick <strong>Use Joker</strong> on a Joker match${isBankerEnabled() ? ' and <strong>Use Banker</strong> on one match a round' : ''}, then tap <strong>Save</strong>.`
    ], isGuest
        ? '<p>Sign in to enter your own predictions.</p>'
        : '<p>Predictions lock when the tournament starts, so get them in early. Tap your initial at the top right and choose <strong>Take a tour</strong> any time to see how points are won again.</p>'));
    steps.push(tourStep('score', 'See the leaderboard', [
        `Tap <strong>Match Summary</strong>${tourOnPhone() ? ' at the bottom' : ''}, the screen you land on after signing in.`,
        'Ranks and totals are on the left, with each prediction and its points. Tap a prediction to see how it was scored.',
        'The <strong>download icon</strong> saves the table as a PDF.',
        '<strong>Show match details</strong> adds the date and tries to the headings.'
    ], '<p>A 🃏 marks a Joker.</p>'));
    steps.push({ id: null, title: 'Choose your view', raw: () => tourViewsHtml(), needsViewChoice: true });
    return steps;
}

// The summary view choices, each with a picture: tapping one makes it the default (the same switch as above the table)
const TOUR_VIEW_OPTIONS = [
    ['compact', 'Default', [
        'Designed for small screens: just the countries and scores, so more fits.',
        'Tap the details button beside the download icon to add match dates and try counts to the headers.',
        'Tap a match header or a prediction for the full details. The header row stays pinned as you scroll.'
    ]],
    ['classic', 'Classic', [
        'Best on a bigger screen (or pinch to zoom on a phone).',
        'An Excel-styled page: a spreadsheet-style grid, in light or dark.',
        'The whole tournament on one sheet, with win and lose shading and rank colours.'
    ]],
    ['simple', 'Jumbo', [
        'The easiest to read: larger plain text, no icons or flags.',
        'The Default view\'s layout: just the countries and scores.',
        'A Joker is shown by light gold shading on the cell, not a card.'
    ]]
];
// A big picture of the chosen view above the choices, and what is good about it below. Tapping a choice makes it the default.
function tourViewsHtml() {
    const chosen = !!(tourState && tourState.viewChosen);
    const current = (typeof summaryViewMode !== 'undefined') ? summaryViewMode : 'compact';
    const pictures = TOUR_VIEW_OPTIONS.map(([mode, label]) => {
        const image = (typeof TOUR_IMAGES !== 'undefined') ? TOUR_IMAGES['view-' + mode] : null;
        const img = image ? `<img src="${image.src}?v=${image.v}" alt="The ${label} view" width="${image.w}" height="${image.h}" style="aspect-ratio:${image.w}/${image.h}">` : '';
        return `<div class="tour-view-pic" data-view="${mode}"${mode === current ? '' : ' hidden'}>${img}</div>`;
    }).join('');
    // Nothing is highlighted until the person taps a view: that tap is their choice of default, and it unlocks Next
    const tabs = TOUR_VIEW_OPTIONS.map(([mode, label]) => {
        const on = chosen && mode === current;
        return `<span class="tour-view-cell"><button type="button" class="tour-view-tab${on ? ' on' : ''}" data-view="${mode}" aria-pressed="${on}" onclick="tourPickView('${mode}')"><i class="tour-radio" aria-hidden="true"></i><b>${label}</b></button></span>`;
    }).join('');
    const points = TOUR_VIEW_OPTIONS.map(([mode, label, list]) =>
        `<ul class="tour-view-points" data-view="${mode}"${mode === current ? '' : ' hidden'}>${list.map(t => `<li>${t}</li>`).join('')}</ul>`).join('');
    // A column: the picture takes whatever room is left above, so the choices and their highlights keep their place at the bottom
    return `<div class="tour-views-wrap"><p class="tour-views-intro">Tap a view to make it your default.</p>`
        + `<div class="tour-view-pics">${pictures}</div><div class="tour-view-tabs${chosen ? '' : ' pending'}" role="group" aria-label="Choose your view">${tabs}</div>`
        + `<p class="tour-views-need"${chosen ? ' hidden' : ''}>Choose a view to continue.</p><div class="tour-view-points-stack">${points}</div>`
        + `<p class="tour-views-note">Change it any time from your initial at the top right, where you can also pick Light, Dark or Auto.</p></div>`;
}
function tourPickView(mode) {
    if (typeof setSummaryView === 'function') setSummaryView(mode);
    if (tourState) tourState.viewChosen = true;
    tourUpdateNext();
    const group = document.querySelector('#tourBody .tour-view-tabs');
    if (group) group.classList.remove('pending');
    const need = document.querySelector('#tourBody .tour-views-need');
    if (need) need.hidden = true;
    document.querySelectorAll('#tourBody [data-view]').forEach(el => {
        const on = el.dataset.view === mode;
        if (el.classList.contains('tour-view-tab')) { el.classList.toggle('on', on); el.setAttribute('aria-pressed', on ? 'true' : 'false'); }
        else el.hidden = !on;
    });
    if (typeof tourFitSoon === 'function') tourFitSoon();
}

function tourBuildAdminSteps() {
    return [
        tourStep('admin-menu', 'Your admin menu', [
            'Tap <strong>Admin Functions</strong> at the top of the screen.',
            'Each button opens a section, and the menu stays at the top so you can jump between sections.'
        ], '<p>The <strong>Setup Checklist</strong> button opens a screen showing which setup tasks for the year are done, including locking predictions once everyone is in and entering scores for finished matches.</p>'),
        tourStep('admin-fixtures', 'Fixtures and Scores', [
            'Admin Functions, then <strong>Fixtures and Scores</strong>. Tap a row to edit a fixture, set it Joker eligible, or enter its score and tries.',
            '<strong>Bulk Import</strong> adds a whole year at once, one fixture per line. Tip: ask Google AI to write the lines as <em>DD/MM/YYYY, HH:MM, Home, Away</em>.'
        ], '<p>Add New Fixture adds a single match. Rounds are worked out from the dates.</p>'),
        tourStep('admin-scores', 'Adding scores to matches', [
            'Quickest, on the day: tap the red <strong>+ score</strong> button above the Match Summary, enter the score and tries, and save. It offers the match that is on now (or the next one still without a score), and becomes <strong>Update</strong> once a score is in.',
            'Any other match, or to correct a mistake: Admin Functions, then <strong>Fixtures and Scores</strong>, tap <strong>Edit</strong> on the fixture and enter its score and tries.',
            'The <strong>Setup Checklist</strong> lists matches still missing a score and takes you straight to Fixtures and Scores.'
        ], '<p>Points, ranks and the Points Progression chart update as soon as a score is saved. Everyone\'s Match Summary picks it up on their next refresh (every 2 minutes during a match).</p>'),
        tourStep('admin-lock', 'Predictions and the lock', [
            'Admin Functions, then <strong>Predictions</strong>.',
            'Switch on <strong>Lock Predictions</strong> when the tournament starts. Each year has its own lock.',
            'Pick a competitor to review or correct their predictions, Jokers and tries guess.'
        ]),
        tourStep('admin-competitors', 'Competitors', [
            'Admin Functions, then <strong>Competitors</strong>. Everyone who has played before is listed here, so use this tab both to edit an existing player and to add a new one.',
            'Returning player: open their card and tick <strong>Playing</strong> for this year. Each card also changes their name, emails (two allowed), teams, <strong>prize fund exemption</strong> (has not paid) and admin access.',
            'New player: add their <strong>email first</strong>, in <strong>+ Add a competitor</strong>. Only registered emails can sign in, so do this before they try. They then sign in with an emailed code and fill in their own name and teams.'
        ]),
        tourStep('admin-rules', 'Guesser Rules', [
            'Admin Functions, then <strong>Guesser Rules</strong>.',
            'Set the points for a correct result, an exact score, draws, close scores and Jokers. Check the preview, then save.'
        ], '<p>Competitors see these rules at the start of their tour.</p>'),
        tourStep('admin-prize', 'Prize Fund', [
            'Admin Functions, then <strong>Prize Fund</strong>.',
            'Set the entry fee and how the pot is split between 1st, 2nd, 3rd and closest tries.'
        ], '<p>Everyone sees the projected prize money under the Match Summary.</p>'),
        tourStep('admin-years', 'Years', [
            'Admin Functions, then <strong>Years</strong>.',
            'Add a new year here, copying last year\'s rules if you like.',
            'Each year lists its fixtures, results and predictions.'
        ], '<p>A year that still has predictions cannot be removed until they are cleared.</p>')
    ];
}

// Load the tour pictures ahead of time so each one is already there when its step opens
const tourPreloaded = [];
function tourPreload(kind, urgent) {
    if (typeof TOUR_IMAGES === 'undefined') return;
    Object.keys(TOUR_IMAGES).filter(id => (kind === 'admin') === id.startsWith('admin-')).forEach(id => {
        const info = TOUR_IMAGES[id];
        const src = `${info.src}?v=${info.v}`;
        if (tourPreloaded.some(img => img.dataset.src === src)) return;
        const img = new Image();
        img.dataset.src = src;
        img.decoding = 'sync';
        img.fetchPriority = urgent ? 'high' : 'low';   // quietly in the background, but at once when the tour has been opened
        img.src = src;
        tourPreloaded.push(img);   // keep a reference so the download is not dropped
    });
}

// Fit the card to the area that is really visible (iPhone Safari's toolbars change it), not to 100vh
let tourLastW = 0, tourLastH = 0;
function tourFitScreen(evt) {
    const vv = window.visualViewport;
    const h = Math.round((vv && vv.height) || window.innerHeight);
    const w = Math.round((vv && vv.width) || window.innerWidth);
    document.documentElement.style.setProperty('--tour-h', `${h}px`);
    const top = (vv && vv.offsetTop) || 0;
    document.getElementById('tourLayer').style.top = `${Math.round(top)}px`;
    // Scrolling the page behind the tour makes iPhone Safari's toolbars collapse and expand, which fires resize / visual-viewport
    // events: only the first fit and a real size change re-fit the card (and then without hiding the picture), so nothing flickers
    const changed = !tourLastH || Math.abs(h - tourLastH) > 1 || Math.abs(w - tourLastW) > 1;
    const first = !evt || !tourLastH;
    tourLastW = w; tourLastH = h;
    if (first) tourFitSoon();
    else if (changed) tourFitSoon(true);
}

// Make everything fit without scrolling: the picture shrinks to the space left after the text; on very small screens
// the text tightens up, and as a last resort the picture is left out so the instructions are always fully visible
// Fit now, then once more after the browser has laid out (resizes and iPhone toolbars settle a moment later)
let tourSizeAnimating = false;

// The small text-only card and the full picture card are different sizes: ease from one to the other
function tourAnimateSize(before) {
    const card = document.getElementById('tourCard');
    const after = card.getBoundingClientRect().height;
    if (before < 20 || Math.abs(after - before) < 6 || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) || !card.animate) return;
    tourSizeAnimating = true;
    const move = card.animate([{ height: `${before}px` }, { height: `${after}px` }], { duration: 300, easing: 'ease-out' });
    const done = () => { tourSizeAnimating = false; if (tourState) tourFitSoon(); };
    move.finished.then(done, done);
}

function tourFitSoon(quiet) {
    // Pictures stay invisible until they have loaded and been sized (no flash of a wrong size, never shown tiny)
    const hideable = () => [document.querySelector('#tourBody .tour-figure'), document.querySelector('#tourBody .tour-view-pics')].filter(Boolean);
    if (!quiet) hideable().forEach(el => { el.style.visibility = 'hidden'; });   // quiet: a re-fit after a resize keeps the picture on screen
    if (tourSizeAnimating) return;   // sizes are measured once the card has finished changing size (then this runs again)
    requestAnimationFrame(() => {
        tourFitContent(true);
        setTimeout(() => {
            tourFitContent(true);
            // A picture that has not arrived yet has no size to fit: keep it hidden, and fit again the moment it loads
            const waiting = [...document.querySelectorAll('#tourBody img')].filter(i => !i.complete);
            if (!waiting.length && !quiet) hideable().forEach(el => { el.style.visibility = ''; });
            waiting.forEach(i => i.addEventListener('load', () => { if (tourState) tourFitSoon(); }, { once: true }));
        }, 120);
    });
}

function tourFitContent(allowHide) {
    const body = document.getElementById('tourBody');
    const card = document.getElementById('tourCard');
    if (!body || !card || !tourState) return;
    // The view-choice step: the picture area absorbs the difference between the three pictures (it is a flexible region above the
    // choices); here it is only made smaller if the text under it would otherwise not fit without scrolling
    if (body.querySelector('.tour-view-pics')) {
        card.classList.remove('tour-compact');
        const pics = body.querySelector('.tour-view-pics');
        const overflows = () => body.scrollHeight > body.clientHeight + 1;
        const screenH = (window.visualViewport && window.visualViewport.height) || innerHeight;
        let min = Math.round(screenH * 0.3);
        pics.style.minHeight = min + 'px';
        while (overflows() && min > 50) { min -= 8; pics.style.minHeight = min + 'px'; }
        // A short screen: when the picture would end up small, tighten everything below it (no intro, smaller cards, two highlights)
        if (overflows() || pics.clientHeight < 120) {
            card.classList.add('tour-compact');
            pics.style.minHeight = Math.round(screenH * 0.3) + 'px';
            min = Math.round(screenH * 0.3);
            while (overflows() && min > 30) { min -= 8; pics.style.minHeight = min + 'px'; }
        }
        return;
    }
    const fig = body.querySelector('.tour-figure');
    const img = fig && fig.querySelector('img');
    let naturalHeight = 0;   // how tall the picture would like to be
    const room = () => {
        if (!img) return null;
        img.style.maxHeight = 'none';
        naturalHeight = img.offsetHeight;
        const figStyle = getComputedStyle(fig);
        const figOuter = fig.offsetHeight + parseFloat(figStyle.marginBottom || 0);
        const chrome = fig.offsetHeight - img.offsetHeight;
        const textHeight = body.scrollHeight - figOuter;
        return body.clientHeight - textHeight - parseFloat(figStyle.marginBottom || 0) - chrome;
    };
    card.classList.remove('tour-compact');
    const extra = body.querySelector('.tour-extra');
    if (extra) extra.style.display = '';
    if (fig) fig.style.display = '';
    let space = room();
    if (img && space < Math.min(150, naturalHeight)) { card.classList.add('tour-compact'); space = room(); }
    if (img && space < Math.min(110, naturalHeight) && extra) { extra.style.display = 'none'; space = room(); }
    if (img && space < Math.min(55, naturalHeight) && allowHide) { fig.style.display = 'none'; img.style.maxHeight = ''; if (extra) extra.style.display = ''; card.classList.remove('tour-compact'); return tourFitText(card, body); }
    if (img) {
        let max = Math.max(Math.floor(space) - 4, 40);
        img.style.maxHeight = `${max}px`;
        // Correct any rounding left over: shrink the picture by whatever still overflows
        for (let i = 0; i < 4 && body.scrollHeight > body.clientHeight + 2; i++) {
            max -= (body.scrollHeight - body.clientHeight) + 2;
            img.style.maxHeight = `${Math.max(max, 40)}px`;
        }
        if (allowHide && body.scrollHeight > body.clientHeight + 2) { fig.style.display = 'none'; img.style.maxHeight = ''; }
    }
    tourFitText(card, body);
}

// Text-only steps (and the picture-less fallback) tighten up if they would still need to scroll
function tourFitText(card, body) {
    if (body.scrollHeight > body.clientHeight + 2) card.classList.add('tour-compact');
}

// The page behind the tour does not scroll (that made the toolbars of iPhone Safari move and the card flicker); only the card's own text may
function tourBlockScroll(e) {
    if (!tourState) return;
    const t = e.target && e.target.closest ? e.target.closest('#tourBody') : null;
    if (t && t.scrollHeight > t.clientHeight + 1) return;   // the card's text scrolls when it is longer than the card
    e.preventDefault();
}

function startTour(kind) {
    if (kind !== 'admin') kind = 'app';
    if (kind === 'admin' && !isCurrentUserAdmin()) return;
    closeGlobalHelpModal();
    tourPreload(kind, true);   // the tour is open: fetch every picture now
    const steps = kind === 'admin' ? tourBuildAdminSteps() : tourBuildSteps(tourRulesHtml());
    tourState = { index: 0, steps, kind };
    tourLastW = 0; tourLastH = 0;
    tourFitScreen();
    document.addEventListener('touchmove', tourBlockScroll, { passive: false });
    document.addEventListener('wheel', tourBlockScroll, { passive: false });
    window.addEventListener('resize', tourFitScreen);
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', tourFitScreen); window.visualViewport.addEventListener('scroll', tourFitScreen); }
    document.body.classList.add('tour-open');
    document.getElementById('tourLayer').setAttribute('aria-hidden', 'false');
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (tourState) tourFitSoon(); });   // web fonts that arrive late change the text height
    document.addEventListener('keydown', tourKeys);
    showTourStep(0);
}

function tourKeys(event) {
    if (!tourState) return;
    if (event.key === 'Escape') endTour();
    else if (event.key === 'ArrowRight') nextTourStep();
    else if (event.key === 'ArrowLeft') prevTourStep();
}

function tourFigureHtml(id) {
    const image = (typeof TOUR_IMAGES !== 'undefined') ? TOUR_IMAGES[id] : null;
    if (!image) return '';
    const marks = (image.marks || []).map(m =>
        `<span class="tour-mark" style="left:${m.x}%;top:${m.y}%;width:${m.w}%;height:${m.h}%"><b>${m.n}</b></span>`).join('');
    return `<div class="tour-figure"><div class="tour-figure-inner"><img src="${image.src}?v=${image.v}" alt="" width="${image.w}" height="${image.h}" style="aspect-ratio:${image.w}/${image.h}">${marks}</div></div>`;
}

function showTourStep(index) {
    if (!tourState) return;
    const step = tourState.steps[index];
    const sizeBefore = document.getElementById('tourCard').getBoundingClientRect().height;
    const direction = index > tourState.index ? 'next' : (index < tourState.index ? 'prev' : 'none');
    tourState.index = index;
    const total = tourState.steps.length;
    document.getElementById('tourCount').textContent = `${index + 1} of ${total}`;
    document.getElementById('tourTitle').textContent = step.title;
    const text = step.raw
        ? step.raw()
        : `<ol class="tour-items">${step.items.map(i => `<li>${i}</li>`).join('')}</ol>${step.extra ? `<div class="tour-extra">${step.extra}</div>` : ''}`;
    document.getElementById('tourBody').innerHTML = (step.id ? tourFigureHtml(step.id) : '') + text;
    document.getElementById('tourBody').classList.toggle('tour-body-views', !!step.needsViewChoice);   // this step is a column that fills the card
    document.getElementById('tourBody').scrollTop = 0;
    document.getElementById('tourBack').disabled = index === 0;
    document.getElementById('tourNext').textContent = index === total - 1 ? 'Done' : 'Next';
    document.getElementById('tourDots').innerHTML = tourState.steps.map((_, i) => `<span class="tour-dot ${i === index ? 'on' : ''}"></span>`).join('');
    document.getElementById('tourCard').classList.toggle('tour-short', !step.id);
    tourAnimateSize(sizeBefore);
    tourAnimateStep(direction);
    tourFitSoon();
    tourUpdateNext();
    if (!tourNextBlocked()) document.getElementById('tourNext').focus();
}

// Slide the new step's title and content in from the side you are heading towards (the card itself stays put)
function tourAnimateStep(direction) {
    const card = document.getElementById('tourCard');
    card.classList.remove('tour-go-next', 'tour-go-prev');
    if (direction === 'none') return;
    void card.offsetWidth;   // restart the animation
    card.classList.add(direction === 'next' ? 'tour-go-next' : 'tour-go-prev');
}

// The view step cannot be skipped past: Next waits until a default view has been chosen
function tourNextBlocked() {
    const step = tourState && tourState.steps[tourState.index];
    return !!(step && step.needsViewChoice && !tourState.viewChosen);
}
function tourUpdateNext() {
    const btn = document.getElementById('tourNext');
    if (!btn || !tourState) return;
    btn.disabled = tourNextBlocked();
    btn.setAttribute('aria-disabled', btn.disabled ? 'true' : 'false');
    // On the view step the button says what is needed until a view has been chosen
    if (btn.disabled) btn.textContent = 'Select view';
    else btn.textContent = tourState.index === tourState.steps.length - 1 ? 'Done' : 'Next';
}
function nextTourStep() {
    if (!tourState || tourNextBlocked()) return;
    if (tourState.index >= tourState.steps.length - 1) { endTour(true); return; }
    showTourStep(tourState.index + 1);
}

function prevTourStep() {
    if (!tourState || tourState.index === 0) return;
    showTourStep(tourState.index - 1);
}

// ---- After the player tour: on an iPhone/iPad in Safari (not yet on the Home Screen), a small one-time tip about adding the app ----
const HOME_SCREEN_TIP_KEY_PREFIX = 'homeScreenTipSeen:';
const HOME_SCREEN_SHARE_ICON = '<svg class="tour-share-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let homeScreenTipTimer = null;

function homeScreenTipKey() { return HOME_SCREEN_TIP_KEY_PREFIX + (currentUsername || ''); }

function homeScreenTipSeen() {
    try { return !!localStorage.getItem(homeScreenTipKey()); } catch (error) { return true; }   // no storage: never nag
}

function dismissHomeScreenTip() {
    try { localStorage.setItem(homeScreenTipKey(), 'yes'); } catch (error) { /* ignore */ }
    const tip = document.getElementById('homeScreenTip');
    if (tip) tip.remove();
}

function showHomeScreenTip() {
    if (document.getElementById('homeScreenTip')) return;
    const tip = document.createElement('div');
    tip.id = 'homeScreenTip';
    tip.className = 'home-screen-tip';
    tip.setAttribute('role', 'status');
    tip.innerHTML = `<p><strong>Tip:</strong> for one-tap access, add the Six Nations Guesser to your Home Screen. Tap the <strong>Share</strong> button ${HOME_SCREEN_SHARE_ICON} in your browser, then choose <strong>Add to Home Screen</strong>. Open it from there and sign in once.</p>`
        + '<button type="button" id="homeScreenTipGotIt">Got it</button>';
    document.body.appendChild(tip);
    document.getElementById('homeScreenTipGotIt').onclick = dismissHomeScreenTip;
}

// Waits for a quiet moment: no tour, no pop-up (including the What's new notice) open
function homeScreenTipSchedule() {
    if (homeScreenTipTimer || window.__noTourPrompts && !window.__homeScreenTipForce) return;
    if (!tourCanAddToHomeScreen() || homeScreenTipSeen()) return;
    let attempts = 0;
    const attempt = () => {
        homeScreenTipTimer = null;
        attempts++;
        if (homeScreenTipSeen()) return;
        const busy = tourState || document.body.classList.contains('tour-open') || document.querySelector('.modal:not(.hidden)');
        if (busy) { if (attempts < 40) homeScreenTipTimer = setTimeout(attempt, 1500); return; }
        showHomeScreenTip();
    };
    homeScreenTipTimer = setTimeout(attempt, 1200);
}

function endTour(completed) {
    if (!tourState) return;
    const endedKind = tourState.kind;
    if (completed === true) {
        if (tourState.kind === 'admin') rememberAdminTourAnswer('yes'); else rememberTourAnswer('yes');
        trackUsage(tourState.kind === 'admin' ? 'admin tour completed' : 'tour completed');
    }
    tourState = null;
    if (typeof whatsNewSchedule === 'function') whatsNewSchedule();   // a pending new-feature notice can show now
    if (endedKind !== 'admin') homeScreenTipSchedule();   // finished or closed the player tour: the one-time Home Screen tip (iPhone in Safari only)
    document.removeEventListener('keydown', tourKeys);
    window.removeEventListener('resize', tourFitScreen);
    document.removeEventListener('touchmove', tourBlockScroll);
    document.removeEventListener('wheel', tourBlockScroll);
    if (window.visualViewport) { window.visualViewport.removeEventListener('resize', tourFitScreen); window.visualViewport.removeEventListener('scroll', tourFitScreen); }
    document.body.classList.remove('tour-open');
    document.getElementById('tourLayer').setAttribute('aria-hidden', 'true');
}

// ---- First sign-in: offer the tour once and remember the answer (on this device, per person) ----
const TOUR_ANSWERED_KEY_PREFIX = 'tourAnswered:';

function tourAnswerKey() {
    return TOUR_ANSWERED_KEY_PREFIX + (currentUsername || '');
}

function tourAlreadyAnswered() {
    try { return !!localStorage.getItem(tourAnswerKey()); } catch (error) { return true; }   // no storage: do not nag
}

function rememberTourAnswer(answer) {
    try { localStorage.setItem(tourAnswerKey(), answer); } catch (error) { /* ignore */ }
}

function maybeOfferTour() {
    if (window.__noTourPrompts) return;   // test hook
    if (!currentUsername || isGuest || isPdfExportMode || tourState || tourAlreadyAnswered()) return;
    const modal = document.getElementById('tourPromptModal');
    if (!modal) return;
    tourPreload('app');
    document.getElementById('tourPromptText').textContent = `Welcome to the ${selectedYear} Six Nations Guesser, would you like to take a quick tour of the app before you start logging your predictions?`;
    modal.classList.remove('hidden');
    const yes = document.getElementById('tourPromptYes');
    if (yes) yes.focus();
}

function answerTourPrompt(takeTour) {
    // "No thanks" is remembered at once. "Take the tour" is only remembered when the tour is finished, so someone
    // who leaves it half way is asked again next time.
    if (!takeTour) rememberTourAnswer('no');
    const modal = document.getElementById('tourPromptModal');
    if (modal) modal.classList.add('hidden');
    trackUsage(takeTour ? 'tour accepted' : 'tour declined');
    if (takeTour) startTour();
}

// ---- The first time an admin opens the admin panel: offer the admin tour (same rules as the competitor tour) ----
const ADMIN_TOUR_ANSWERED_KEY_PREFIX = 'adminTourAnswered:';

function adminTourAnswerKey() {
    return ADMIN_TOUR_ANSWERED_KEY_PREFIX + (currentUsername || '');
}

function rememberAdminTourAnswer(answer) {
    try { localStorage.setItem(adminTourAnswerKey(), answer); } catch (error) { /* ignore */ }
}

function maybeOfferAdminTour() {
    if (window.__noTourPrompts) return;   // test hook
    if (!currentUsername || isGuest || tourState || tourSuppressOffer || !isCurrentUserAdmin()) return;
    try { if (localStorage.getItem(adminTourAnswerKey())) return; } catch (error) { return; }   // no storage: do not nag
    const modal = document.getElementById('adminTourPromptModal');
    if (!modal) return;
    tourPreload('admin');
    modal.classList.remove('hidden');
    const yes = document.getElementById('adminTourPromptYes');
    if (yes) yes.focus();
}

function answerAdminTourPrompt(takeTour) {
    // "No thanks" is remembered at once; "Take the tour" only once it is finished
    if (!takeTour) rememberAdminTourAnswer('no');
    const modal = document.getElementById('adminTourPromptModal');
    if (modal) modal.classList.add('hidden');
    trackUsage(takeTour ? 'admin tour accepted' : 'admin tour declined');
    if (takeTour) startTour('admin');
}
