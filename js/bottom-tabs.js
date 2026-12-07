// Phone bottom tab bar. The buttons only click the matching top tab (#appView .app-bar > .tabs), so showTab() and everything
// it does stays in one place; the bar just mirrors which top tab is active (and whether Admin Functions is shown).
(function () {
    const topTabs = () => Array.from(document.querySelectorAll('#appView .app-bar > .tabs > .tab'));
    const topFor = (key) => key === 'predictions' ? topTabs()[0] : key === 'summary' ? topTabs()[1] : document.querySelector('#appView .app-bar > .tabs .admin-top-tab');

    function syncBottomTabs() {
        const bar = document.getElementById('bottomTabs');
        if (!bar) return;
        bar.querySelectorAll('.bottom-tab').forEach(btn => {
            const top = topFor(btn.dataset.top);
            const on = !!top && top.classList.contains('active');
            btn.classList.toggle('active', on);
            if (on) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
            if (btn.dataset.top === 'admin') btn.classList.toggle('hidden', !top || top.classList.contains('hidden'));
        });
    }

    function initBottomTabs() {
        const bar = document.getElementById('bottomTabs');
        if (!bar) return;
        bar.addEventListener('click', (e) => {
            const btn = e.target.closest('.bottom-tab');
            const top = btn && topFor(btn.dataset.top);
            if (!top) return;
            top.click();
            window.scrollTo({ top: 0 });
            syncBottomTabs();
        });
        const obs = new MutationObserver(syncBottomTabs);
        topTabs().concat([document.querySelector('#appView .app-bar > .tabs .admin-top-tab')]).filter(Boolean)
            .forEach(t => obs.observe(t, { attributes: true, attributeFilter: ['class'] }));
        // The bar steps aside while the on-screen keyboard is up
        const typing = (el) => !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(checkbox|radio|button|submit|file)$/.test(el.type || '');
        document.addEventListener('focusin', (e) => { if (typing(e.target)) document.body.classList.add('bottom-tabs-hide'); });
        document.addEventListener('focusout', () => { setTimeout(() => { if (!typing(document.activeElement)) document.body.classList.remove('bottom-tabs-hide'); }, 60); });
        syncBottomTabs();
    }
    window.syncBottomTabs = syncBottomTabs;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initBottomTabs); else initBottomTabs();
})();
