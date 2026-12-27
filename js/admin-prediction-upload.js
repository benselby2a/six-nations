// Admin > Predictions: download a spreadsheet template for one competitor and upload it back, so an admin can enter a player's
// scores, Joker and total tries on their behalf. The file is checked first and shown as a preview; nothing is saved until the admin
// confirms. Saving goes through the same path as the Edit button on the same screen (Storage.savePredictions / saveUserJokerSelections).
// The template is downloaded as .xlsx only; an upload may be .csv, .xls or .xlsx. Writing and reading .xlsx and .csv is in js/xlsx-lite.js,
// reading the old binary .xls (and .xls files that are really XML or an HTML table) is in js/xls-lite.js.

let adminUploadPlan = null;   // the checked upload waiting for the admin to confirm

// Laid out to read like a form for someone who has never used the app: "France [ ] [ ] Ireland". The Match id the upload needs is the
// last column, hidden. The upload finds columns by name, so older templates (Match id first) still work.
const ADMIN_TEMPLATE_HEADER = ['Round', 'Date', 'Time', 'Home team', 'Home score', 'Away score', 'Away team', 'Joker', 'Match id'];

function syncAdminTemplateTools() {
    const box = document.getElementById('adminTemplateTools');
    if (!box) return;
    const username = adminPredictionUsername;
    const show = !!username && !!users[username];
    box.classList.toggle('hidden', !show);
    if (!show) { adminUploadPlan = null; clearAdminUploadPreview(); }
}

function clearAdminUploadPreview() {
    adminUploadPlan = null;
    const preview = document.getElementById('adminUploadPreview');
    if (preview) { preview.innerHTML = ''; preview.classList.add('hidden'); }
    const input = document.getElementById('adminUploadFile');
    if (input) input.value = '';
}

function setAdminUploadStatus(text, isError) {
    const el = document.getElementById('adminUploadStatus');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('error', !!isError);
}

// ---- the template ----
function buildAdminTemplate(username) {
    // With no competitor chosen the template is blank (Player and Username empty, no saved scores); with one it is pre-filled with theirs
    const user = username && users[username] ? users[username] : null;
    const required = getRequiredJokerCount();
    const selected = new Set(user ? getUserSelectedJokerMatchIds(username) : []);
    const predictions = (user && user.predictions) || {};
    const rows = [];
    rows.push([`Six Nations Guesser ${selectedYear}: your predictions`]);
    rows.push(['Season', Number(selectedYear)]);
    rows.push(['Player', user ? getDisplayName(username) : '', user ? '' : 'Type your name here.']);
    rows.push(['Username', user ? username : '']);   // hidden: the upload checks it against the chosen competitor
    rows.push(['Total tries', user && user.totalTries !== null && user.totalTries !== undefined ? user.totalTries : '', 'Tries in all matches added together']);
    rows.push(['How to fill this in']);
    rows.push(['1. In the yellow boxes, type the score you expect for each match.']);
    rows.push([required === 0 ? '2. Jokers are not being used, so leave the Joker column as it is.'
        : `2. For extra points, change No to Yes in the Joker column (you have ${required}).`]);
    rows.push(['3. Type your total tries guess in the yellow box above.']);
    rows.push(['4. Save the file and email it back.']);
    rows.push([]);
    const headerRow = rows.length;
    rows.push(ADMIN_TEMPLATE_HEADER.slice());
    const inputCells = [{ row: 4, col: 1 }];
    if (!user) inputCells.push({ row: 2, col: 1 });
    const validations = [];
    const jokerCells = [];
    matches.forEach(match => {
        const prediction = predictions[match.id];
        const r = rows.length;
        const eligible = !!match.jokerEligible && required > 0;
        rows.push([
            match.round || '', match.date || '', match.time || '', match.team1,
            prediction ? prediction.team1 : '', prediction ? prediction.team2 : '', match.team2,
            eligible ? (selected.has(match.id) ? 'Yes' : 'No') : 'n/a', match.id
        ]);
        inputCells.push({ row: r, col: 4 }, { row: r, col: 5 });
        if (eligible) { inputCells.push({ row: r, col: 7 }); jokerCells.push('H' + (r + 1)); }
    });
    const last = rows.length;
    if (matches.length) validations.push({ type: 'whole', sqref: `E${headerRow + 2}:F${last}`, formula: '0', title: 'Score', message: 'Enter a whole number of 0 or more, or leave blank.' });
    validations.push({ type: 'whole', sqref: 'B5', formula: '0', title: 'Total tries', message: 'Enter a whole number of 0 or more, or leave blank.' });
    if (jokerCells.length) validations.push({ type: 'list', sqref: jokerCells.join(' '), formula: '"Yes,No"', title: 'Joker', message: 'Choose Yes or No.' });
    return { sheetName: 'Predictions', rows, titleRows: [0], boldRows: [5], headerRows: [headerRow], hiddenRows: [3], hiddenCols: [8], fitToWidth: true, inputCells, validations, widths: [12, 14, 8, 16, 12, 12, 16, 9, 9] };
}

function downloadAdminBlob(bytes, type, filename) {
    const blob = new Blob([bytes], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function setAdminTemplateStatus(text, isError) {
    const el = document.getElementById('adminTemplateStatus');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('error', !!isError);
}

const ADMIN_XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// The template as a file: blank when no competitor is chosen, pre-filled with their saved predictions when one is
function makePredictionTemplateFile() {
    const username = adminPredictionUsername && users[adminPredictionUsername] ? adminPredictionUsername : null;
    const name = `predictions-template-${selectedYear}` + (username ? '-' + username.replace(/[^a-z0-9_-]+/gi, '_') : '') + '.xlsx';
    return { username, name, bytes: writeXlsx(buildAdminTemplate(username)) };
}

const ADMIN_TEMPLATE_FAILED = 'The template could not be created in this browser. Try again, or use a different browser.';

// Always available, above the competitor list
function downloadPredictionTemplate() {
    try {
        const { username, name, bytes } = makePredictionTemplateFile();
        downloadAdminBlob(bytes, ADMIN_XLSX_TYPE, name);
        setAdminTemplateStatus(username ? `Template for ${getDisplayName(username)} downloaded, with their saved predictions.` : 'Blank template downloaded.', false);
    } catch (error) {
        setAdminTemplateStatus(ADMIN_TEMPLATE_FAILED, true);
    }
}

// Phones (and Safari) can hand the file to Mail through the share sheet. Elsewhere no web page can attach a file to an email, so the
// file is downloaded and a ready-written email opens (to the competitor's address if there is one) for the admin to attach it to.
async function emailPredictionTemplate() {
    let template;
    try { template = makePredictionTemplateFile(); }
    catch (error) { setAdminTemplateStatus(ADMIN_TEMPLATE_FAILED, true); return; }
    const { username, name, bytes } = template;
    const subject = `Six Nations Guesser ${selectedYear}: your predictions`;
    const body = `Hi${username ? ' ' + getDisplayName(username) : ''},\n\nPlease fill in the yellow boxes in the attached spreadsheet with your score for each match, save it, and email it back to me.\n\nThanks`;
    const file = typeof File === 'function' ? new File([bytes], name, { type: ADMIN_XLSX_TYPE }) : null;
    if (file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: subject, text: body });
            setAdminTemplateStatus('Template shared.', false);
            return;
        } catch (error) {
            if (error && error.name === 'AbortError') { setAdminTemplateStatus('', false); return; }   // closed the share sheet
        }
    }
    downloadAdminBlob(bytes, ADMIN_XLSX_TYPE, name);
    if (username && !competitorEmails[username] && !competitorEmails2[username]) {   // not loaded yet on this screen
        const { data } = await supabaseClient.rpc('admin_list_competitor_emails');
        (data || []).forEach(row => {
            if (row.email) competitorEmails[row.username] = row.email;
            if (row.email2) competitorEmails2[row.username] = row.email2;
        });
    }
    const to = username ? [competitorEmails[username], competitorEmails2[username]].filter(Boolean).map(a => encodeURIComponent(a).replace(/%40/g, '@')).join(',') : '';
    const link = document.createElement('a');
    link.href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setAdminTemplateStatus(`Email started. Attach the downloaded file ${name} before sending.`, false);
}

// ---- reading and checking an upload ----
const cellText = (value) => (value === null || value === undefined) ? '' : String(value).trim();

function parseWholeNumber(raw) {
    const text = cellText(raw);
    if (text === '') return { blank: true };
    const n = Number(text);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0 || n > 999) return { error: true };
    return { value: n };
}

function parseJokerCell(raw) {
    const text = cellText(raw).toLowerCase();
    if (['yes', 'y', 'true', '1', 'x', 'joker'].includes(text)) return { value: true };
    if (['', 'no', 'n', 'false', '0', 'n/a', 'na', '-'].includes(text)) return { value: false };
    return { error: true };
}

// Turns the rows of a file into a checked plan: what would be saved, plus errors (block the save) and warnings.
function buildAdminUploadPlan(grid, username) {
    const plan = { username, errors: [], warnings: [], notes: [], rows: [], predictions: null, jokers: null, totalTries: undefined, triesChange: null, changed: 0, nameMismatch: false };
    const user = users[username];
    const currentPredictions = user.predictions || {};
    const required = getRequiredJokerCount();
    const labelRow = (label) => grid.find(row => cellText(row[0]).toLowerCase() === label);

    const seasonRow = labelRow('season');
    if (seasonRow) {
        const season = Number(cellText(seasonRow[1]));
        if (Number.isFinite(season) && season !== Number(selectedYear)) plan.errors.push(`This template is for the ${season} season but ${selectedYear} is selected. Nothing was read from it.`);
    }
    // Only a filled-in Player / Username that differs from the chosen competitor warns; blank cells are fine
    const nameRow = labelRow('username');
    const playerRow = labelRow('player');
    const fileUsername = nameRow ? cellText(nameRow[1]) : '';
    const filePlayer = playerRow ? cellText(playerRow[1]) : '';
    const chosenNames = [username, getDisplayName(username)].map(n => String(n).toLowerCase());
    const mismatch = fileUsername ? fileUsername.toLowerCase() !== username : (filePlayer && !chosenNames.includes(filePlayer.toLowerCase()));
    if (mismatch) {
        plan.nameMismatch = true;
        plan.warnings.push(`This template was made for "${fileUsername || filePlayer}" but you are saving it for ${getDisplayName(username)}.`);
    }

    const headerIndex = grid.findIndex(row => row.some(cell => cellText(cell).toLowerCase() === 'match id'));
    if (headerIndex < 0) {
        plan.errors.push('The "Match id" header row was not found. Use the template downloaded from this screen.');
        return plan;
    }
    const header = grid[headerIndex].map(cell => cellText(cell).toLowerCase());
    const col = (name) => header.findIndex(h => h === name);
    const cMatch = col('match id'), cHome = col('home score'), cAway = col('away score'), cJoker = col('joker');
    const cTeam1 = col('home team'), cTeam2 = col('away team');
    if (cHome < 0 || cAway < 0) {
        plan.errors.push('The "Home score" and "Away score" columns were not found. Use the template downloaded from this screen.');
        return plan;
    }

    // total tries
    const triesRow = labelRow('total tries');
    if (triesRow) {
        const raw = cellText(triesRow[1]);   // only the box itself: the cell beside it holds a hint
        if (raw === '') plan.totalTries = undefined;
        else {
            const parsed = parseWholeNumber(raw);
            if (parsed.error) plan.errors.push(`Total tries "${raw}" must be a whole number of 0 or more.`);
            else plan.totalTries = parsed.value;
        }
    }
    const oldTries = (user.totalTries === null || user.totalTries === undefined) ? null : user.totalTries;
    if (plan.totalTries !== undefined && plan.totalTries !== oldTries) plan.triesChange = { from: oldTries, to: plan.totalTries };

    const byId = new Map(matches.map(m => [m.id, m]));
    const seen = new Set();
    const newPredictions = { ...currentPredictions };
    const jokerYes = new Set();
    const jokerRowsSeen = new Set();

    for (let i = headerIndex + 1; i < grid.length; i++) {
        const row = grid[i] || [];
        const excelRow = i + 1;
        const idText = cellText(row[cMatch]);
        const cells = [row[cHome], row[cAway], cJoker >= 0 ? row[cJoker] : ''].map(cellText);
        if (idText === '' && cells.every(v => v === '' || v.toLowerCase() === 'n/a')) continue;
        const id = Number(idText);
        if (idText === '' || !Number.isInteger(id)) { plan.errors.push(`Row ${excelRow}: the Match id is missing or not a number.`); continue; }
        const match = byId.get(id);
        if (!match) { plan.errors.push(`Row ${excelRow}: match id ${id} is not one of the ${selectedYear} fixtures.`); continue; }
        if (seen.has(id)) { plan.errors.push(`Row ${excelRow}: match id ${id} appears more than once.`); continue; }
        seen.add(id);
        const label = `${match.team1} v ${match.team2}`;
        if (cTeam1 >= 0 && cTeam2 >= 0) {
            const t1 = cellText(row[cTeam1]).toLowerCase(), t2 = cellText(row[cTeam2]).toLowerCase();
            if ((t1 && t1 !== String(match.team1).toLowerCase()) || (t2 && t2 !== String(match.team2).toLowerCase())) plan.warnings.push(`Row ${excelRow}: the teams in the file (${cellText(row[cTeam1])} v ${cellText(row[cTeam2])}) differ from the fixture (${label}). The Match id is used.`);
        }
        const s1 = parseWholeNumber(row[cHome]), s2 = parseWholeNumber(row[cAway]);
        const old = currentPredictions[id];
        const item = { matchId: id, label, round: match.round, oldText: old ? `${old.team1}-${old.team2}` : '--', newText: '', joker: null, status: 'same', completed: match.actualScore1 !== null && match.actualScore1 !== undefined && match.actualScore2 !== null && match.actualScore2 !== undefined };
        if (s1.error || s2.error) {
            plan.errors.push(`Row ${excelRow} (${label}): scores must be whole numbers of 0 or more (up to 999).`);
        } else if (s1.blank !== s2.blank) {
            plan.errors.push(`Row ${excelRow} (${label}): enter both scores, or leave both blank to keep the saved prediction.`);
        } else if (!s1.blank) {
            item.newText = `${s1.value}-${s2.value}`;
            newPredictions[id] = { team1: s1.value, team2: s2.value };
            item.status = !old ? 'new' : (old.team1 === s1.value && old.team2 === s2.value ? 'same' : 'changed');
            if (item.status !== 'same' && item.completed) plan.warnings.push(`${label} already has a result, so this changes ${getDisplayName(username)}'s points for it.`);
        } else {
            item.newText = old ? 'no change' : '--';
        }
        if (cJoker >= 0) {
            const joker = parseJokerCell(row[cJoker]);
            if (joker.error) plan.errors.push(`Row ${excelRow} (${label}): Joker must be Yes or No.`);
            else {
                jokerRowsSeen.add(id);
                if (joker.value) {
                    if (!match.jokerEligible) plan.errors.push(`Row ${excelRow} (${label}): this fixture is not Joker-eligible.`);
                    else if (required === 0) plan.errors.push(`Row ${excelRow} (${label}): Jokers are switched off in the current rules.`);
                    else jokerYes.add(id);
                }
                item.joker = joker.value;
            }
        }
        plan.rows.push(item);
    }
    if (plan.rows.length === 0 && plan.errors.length === 0) plan.errors.push('No fixture rows were found in the file.');

    // The file decides the Joker on every fixture it lists; Jokers on fixtures it does not list stay as they are.
    const before = getUserSelectedJokerMatchIds(username);
    const kept = before.filter(id => !jokerRowsSeen.has(id));
    const jokers = [...new Set([...kept, ...jokerYes])].sort((a, b) => a - b);
    if (jokers.length > required) plan.errors.push(`Too many Jokers: ${jokers.length} selected but only ${required} ${required === 1 ? 'is' : 'are'} allowed.`);
    jokers.forEach(id => { if (!newPredictions[id]) { const m = byId.get(id); plan.errors.push(`The Joker on ${m ? m.team1 + ' v ' + m.team2 : 'match ' + id} needs a prediction for that fixture.`); } });
    const jokersChanged = jokers.length !== before.length || jokers.some((id, k) => id !== before[k]);
    plan.jokers = { list: jokers, before, changed: jokersChanged };
    plan.predictions = newPredictions;
    plan.changed = plan.rows.filter(r => r.status === 'new' || r.status === 'changed').length + (plan.triesChange ? 1 : 0) + (jokersChanged ? 1 : 0);
    if (appSettings && appSettings.predictionsLocked) plan.notes.push('Predictions are locked for competitors. Admin entry still works.');
    return plan;
}

// ---- upload flow ----
const ADMIN_UPLOAD_TYPES_MESSAGE = 'Upload a .csv, .xls or .xlsx file.';

// The extension decides what is allowed (.csv, .xls, .xlsx); the first bytes decide how it is read, because Excel and other tools
// often save an .xls that is really XML or an HTML table, and a .csv may be a re-named workbook.
async function readAdminUploadFile(file) {
    const extension = (String(file.name || '').match(/\.([^.]+)$/) || [])[1];
    if (!extension || !['csv', 'xls', 'xlsx'].includes(extension.toLowerCase())) throw new Error(ADMIN_UPLOAD_TYPES_MESSAGE);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length > 4 * 1024 * 1024) throw new Error('That file is too large to be a prediction template.');
    if (!bytes.length) throw new Error('That file is empty.');
    if (bytes[0] === 0x50 && bytes[1] === 0x4B) {   // a zip: .xlsx
        try { return await readXlsx(bytes); }
        catch (error) { throw new Error('Could not read this .xlsx file; save it again from Excel as .xlsx or .csv and try again'); }
    }
    if (xlsIsOle(bytes)) return readXls(bytes);   // the old binary Excel format
    // anything else must be text
    const head = bytes.subarray(0, 4096);
    if (head.includes(0) || (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) throw new Error(`That is not a spreadsheet. ${ADMIN_UPLOAD_TYPES_MESSAGE}`);
    let text = new TextDecoder('utf-8').decode(bytes);
    if (text.includes('\ufffd')) text = new TextDecoder('windows-1252').decode(bytes);
    const start = text.replace(/^\ufeff/, '').trimStart();
    if (start.startsWith('<')) {
        if (/urn:schemas-microsoft-com:office:spreadsheet/i.test(text)) return readSpreadsheetMl(text.replace(/^\ufeff/, ''));
        if (/<table[\s>]/i.test(text)) return readHtmlTable(text);
        throw new Error(`That is not a spreadsheet. ${ADMIN_UPLOAD_TYPES_MESSAGE}`);
    }
    return parseCsv(text);
}

async function onAdminUploadFileChosen(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    const username = adminPredictionUsername;
    if (!username || !users[username]) { setAdminUploadStatus('Select a competitor first.', true); return; }
    setAdminUploadStatus('Reading the file...', false);
    try {
        const grid = await readAdminUploadFile(file);
        adminUploadPlan = buildAdminUploadPlan(grid, username);
        setAdminUploadStatus('', false);
        renderAdminUploadPreview();
    } catch (error) {
        adminUploadPlan = null;
        const preview = document.getElementById('adminUploadPreview');
        if (preview) { preview.innerHTML = ''; preview.classList.add('hidden'); }
        setAdminUploadStatus((error && error.message) || 'That file could not be read. Use the template downloaded from this screen.', true);
    }
}

function renderAdminUploadPreview() {
    const preview = document.getElementById('adminUploadPreview');
    const plan = adminUploadPlan;
    if (!preview || !plan) return;
    const name = escapeHtml(getDisplayName(plan.username));
    let html = `<h4 class="admin-upload-title">Check before saving for ${name}</h4>`;
    if (plan.errors.length) html += `<ul class="admin-upload-list admin-upload-errors" role="alert">${plan.errors.map(e => `<li>${escapeHtml(e)}</li>`).join('')}</ul>`;
    if (plan.warnings.length) html += `<ul class="admin-upload-list admin-upload-warnings">${plan.warnings.map(w => `<li>${escapeHtml(w)}</li>`).join('')}</ul>`;
    if (plan.notes.length) html += `<ul class="admin-upload-list">${plan.notes.map(n => `<li>${escapeHtml(n)}</li>`).join('')}</ul>`;
    if (plan.rows.length) {
        html += '<div class="results-table-container"><table class="results-table admin-upload-table"><thead><tr><th>Fixture</th><th>Now</th><th>New</th><th>Joker</th></tr></thead><tbody>';
        plan.rows.forEach(row => {
            const isJoker = plan.jokers && plan.jokers.list.includes(row.matchId);
            html += `<tr class="admin-upload-${row.status}"><td>${escapeHtml(row.label)}</td><td>${escapeHtml(row.oldText)}</td><td>${escapeHtml(row.newText)}${row.status === 'new' ? ' (new)' : row.status === 'changed' ? ' (changed)' : ''}</td><td>${isJoker ? 'Yes' : ''}</td></tr>`;
        });
        html += '</tbody></table></div>';
    }
    if (plan.triesChange) html += `<p class="admin-upload-line">Total tries: ${plan.triesChange.from === null ? 'not set' : escapeHtml(plan.triesChange.from)} to <strong>${escapeHtml(plan.triesChange.to)}</strong></p>`;
    const canSave = plan.errors.length === 0 && plan.changed > 0;
    if (plan.errors.length === 0 && plan.changed === 0) html += '<p class="admin-upload-line">Nothing in this file differs from what is saved.</p>';
    if (plan.nameMismatch) html += '<label class="admin-upload-ack"><input type="checkbox" id="adminUploadAck" onchange="syncAdminUploadConfirm()"> Save it for this competitor anyway</label>';
    html += `<div class="admin-upload-actions"><button type="button" class="btn-small btn-success" id="adminUploadConfirm" onclick="confirmAdminUpload()" ${canSave && !plan.nameMismatch ? '' : 'disabled'}>Save${plan.changed ? ' ' + plan.changed + ' change' + (plan.changed === 1 ? '' : 's') : ''}</button><button type="button" class="btn-cancel" onclick="clearAdminUploadPreview()">Cancel</button></div>`;
    preview.innerHTML = html;
    preview.classList.remove('hidden');
}

function syncAdminUploadConfirm() {
    const plan = adminUploadPlan;
    const button = document.getElementById('adminUploadConfirm');
    const ack = document.getElementById('adminUploadAck');
    if (!plan || !button) return;
    button.disabled = !(plan.errors.length === 0 && plan.changed > 0 && (!plan.nameMismatch || (ack && ack.checked)));
}

async function confirmAdminUpload() {
    const plan = adminUploadPlan;
    if (!plan || plan.errors.length || !plan.changed) return;
    const username = plan.username;
    if (username !== adminPredictionUsername || !users[username]) { setAdminUploadStatus('The selected competitor changed. Upload the file again.', true); clearAdminUploadPreview(); return; }
    const button = document.getElementById('adminUploadConfirm');
    if (button) button.disabled = true;
    try {
        const tries = plan.totalTries !== undefined ? plan.totalTries : (users[username].totalTries === undefined ? null : users[username].totalTries);
        users[username].predictions = plan.predictions;
        users[username].totalTries = tries;
        await Storage.savePredictions(username, plan.predictions, tries);
        if (plan.jokers && plan.jokers.changed) {
            setUserSelectedJokerMatchIds(username, plan.jokers.list);
            await Storage.saveUserJokerSelections(username, plan.jokers.list);
        }
        const count = plan.changed;
        clearAdminUploadPreview();
        renderAdminScoreCorrections();
        setAdminUploadStatus(`Saved ${count} change${count === 1 ? '' : 's'} for ${getDisplayName(username)}.`, false);
    } catch (error) {
        console.error('Admin prediction upload failed:', error);
        setAdminUploadStatus('The predictions could not be saved. Check the connection and try again.', true);
        if (button) button.disabled = false;
    }
}
