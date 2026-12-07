// Pull down to refresh, for the home-screen app only (a browser tab has its own pull to refresh and a reload button).
// Reloads the data with the same refresh the Refresh button uses, and never starts while a dialog is open,
// the page is scrolled, or the finger started inside the sideways-scrolling summary table.
(function () {
    if (typeof isStandaloneApp !== 'function' || !isStandaloneApp()) return;
    const THRESHOLD = 70, MAX = 110;
    let startY = 0, startX = 0, pulling = false, dy = 0, busy = false, ind = null;

    function indicator() {
        if (!ind) { ind = document.createElement('div'); ind.className = 'ptr-indicator'; ind.setAttribute('aria-hidden', 'true'); ind.textContent = '↻'; document.body.appendChild(ind); }
        return ind;
    }
    function blocked(target) {
        if (busy || window.scrollY > 0) return true;
        const appView = document.getElementById('appView');
        if (!appView || appView.classList.contains('hidden')) return true;
        if (target && target.closest && target.closest('.summary-container, .modal, .global-help-modal-content, textarea, input, select, [role="dialog"]')) return true;
        if ([...document.querySelectorAll('.modal, .tour-layer, .fixture-chat, .global-help-modal')].some(el => !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden')) return true;
        return false;
    }
    function paint(d) {
        const el = indicator();
        el.style.opacity = String(Math.min(1, d / THRESHOLD));
        el.style.transform = 'translateY(' + (Math.min(d, MAX) - 60) + 'px)' + (d >= THRESHOLD ? ' scale(1.1)' : '');
    }
    function reset() { if (ind) { ind.style.transition = 'transform .2s, opacity .2s'; ind.style.opacity = '0'; ind.style.transform = 'translateY(-60px)'; ind.classList.remove('ptr-spin'); setTimeout(() => { if (ind) ind.style.transition = ''; }, 250); } }

    document.addEventListener('touchstart', (e) => {
        pulling = false; dy = 0;
        if (e.touches.length !== 1 || blocked(e.target)) return;
        startY = e.touches[0].clientY; startX = e.touches[0].clientX; pulling = true;
    }, { passive: true });
    document.addEventListener('touchmove', (e) => {
        if (!pulling) return;
        const t = e.touches[0];
        dy = t.clientY - startY;
        if (dy < 0) { pulling = false; reset(); return; }
        if (dy === 0 || Math.abs(t.clientX - startX) > dy || window.scrollY > 0) return;
        if (e.cancelable) e.preventDefault();
        paint(Math.min(dy, MAX));
    }, { passive: false });
    document.addEventListener('touchend', async () => {
        if (!pulling) return;
        pulling = false;
        if (dy < THRESHOLD) { reset(); return; }
        busy = true;
        const el = indicator(); el.style.opacity = '1'; el.style.transform = 'translateY(' + (THRESHOLD - 60) + 'px)'; el.classList.add('ptr-spin');
        try {
            if (typeof refreshKeepingPlace === 'function') await refreshKeepingPlace();
            else if (typeof manualRefreshSummary === 'function') await manualRefreshSummary();
        } catch (err) { console.error('Pull to refresh failed:', err); }
        busy = false; reset();
    }, { passive: true });
    document.addEventListener('touchcancel', () => { pulling = false; reset(); }, { passive: true });
})();
