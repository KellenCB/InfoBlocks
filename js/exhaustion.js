// exhaustion.js — Exhaustion tracker (2024 rules), one per character (tab4 / tab8)
//
//   Level 1–5: −2 × level to every d20 test, −5 ft × level speed
//   Level 6:   dead
//   Long rest: −1 level (handled in uiHandlers' longRest listener)
//
// Stored in localStorage as `${tab}_exhaustion`. Any change fires
// 'exhaustionChanged' { tab, level } so other views can update.

export const MAX_EXHAUSTION = 6;

export const getExhaustion = (tab) =>
    Math.min(MAX_EXHAUSTION, Math.max(0, parseInt(localStorage.getItem(`${tab}_exhaustion`), 10) || 0));

export const exhaustionD20Penalty = (tab) => {
    const lvl = getExhaustion(tab);
    return lvl > 0 && lvl < MAX_EXHAUSTION ? -2 * lvl : 0;
};

// Character whose sheet is open (or was last open) — used for rolls made
// outside a character sheet, e.g. dice written in spell blocks.
export function currentCharacterTab() {
    const active = document.querySelector('.tab-button.active')?.dataset.tab;
    if (active === 'tab4' || active === 'tab8') return active;
    const saved = localStorage.getItem('activeCharTab');
    return saved === 'tab8' ? 'tab8' : 'tab4';
}

// Exhaustion penalty for a d20 test. `modifier` stays the normal bonus; the
// penalty is passed to rollDice separately (opts.penalty) so the roll result
// shows it as its own chip, and it's named in the label too.
export function withExhaustion(tab, modifier, label) {
    const penalty = exhaustionD20Penalty(tab);
    if (!penalty) return { modifier, label, penalty: 0 };
    const note = `Exhaustion ${penalty}`.replace('-', '−');
    return { modifier, label: label ? `${label} · ${note}` : note, penalty };
}

export function setExhaustion(tab, level) {
    const lvl = Math.min(MAX_EXHAUSTION, Math.max(0, level | 0));
    localStorage.setItem(`${tab}_exhaustion`, String(lvl));
    document.dispatchEvent(new CustomEvent('exhaustionChanged', { detail: { tab, level: lvl } }));
}

const effectText = (lvl) => {
    if (lvl <= 0) return 'None';
    if (lvl >= MAX_EXHAUSTION) return 'Dead';
    return `−${2 * lvl} to d20 tests · −${5 * lvl} ft speed`;
};

// Speed shows the reduced value in red while exhausted. The stored value
// (`${tab}_speed`) is never changed, so the base speed comes back at level 0.
function applySpeed(tab) {
    const el = document.querySelector(`#${tab} [data-storage-key="${tab}_speed"]`);
    if (!el) return;
    const lvl  = getExhaustion(tab);
    const base = parseFloat(localStorage.getItem(`${tab}_speed`));
    if (!Number.isFinite(base)) return;            // nothing numeric to adjust
    if (lvl > 0) {
        const eff = lvl >= MAX_EXHAUSTION ? 0 : Math.max(0, base - 5 * lvl);
        el.textContent = String(eff);
        el.classList.add('ex-penalized');
        el.title = `Base ${base} ft − ${base - eff} ft (exhaustion ${lvl})`;
    } else if (el.classList.contains('ex-penalized')) {
        el.textContent = String(base);
        el.classList.remove('ex-penalized');
        el.removeAttribute('title');
    }
}

export function initExhaustion(tab) {
    const hpSection = document.querySelector(`#${tab} .hp-section`);
    if (!hpSection || hpSection.querySelector('.ex-section')) return;

    // ── Tracker row (below hit dice) ──
    const sep = document.createElement('div');
    sep.className = 'hp-section-sep ex-sep';
    const section = document.createElement('div');
    section.className = 'ex-section';
    section.innerHTML = `
        <div class="ex-top-row">
            <span class="ex-label text-label">Exhaustion</span>
            <span class="ex-effect text-body-sm"></span>
        </div>
        <div class="ex-circles" role="group" aria-label="Exhaustion level">
            ${Array.from({ length: MAX_EXHAUSTION }, (_, i) =>
                `<button type="button" class="ex-circle" data-level="${i + 1}" aria-label="Exhaustion level ${i + 1}"></button>`
            ).join('')}
        </div>`;
    hpSection.append(sep, section);

    // Click a circle to set that level; click the current level to step down one
    section.addEventListener('click', e => {
        const c = e.target.closest('.ex-circle');
        if (!c) return;
        e.stopPropagation();
        const lvl = Number(c.dataset.level);
        setExhaustion(tab, getExhaustion(tab) === lvl ? lvl - 1 : lvl);
    });

    // ── Badge on this character's faded mirror bar (on the other sheet) ──
    const mirrorHeader = document.querySelector(`.hp-mirror[data-char="${tab}"] .hp-section-header`);
    let badge = null;
    if (mirrorHeader) {
        badge = document.createElement('span');
        badge.className = 'ex-badge text-body-sm hidden';
        mirrorHeader.querySelector('.hp-section-label')?.after(badge);
    }

    // When the HP card is collapsed and the last level is removed, the row
    // shrinks and fades out instead of vanishing instantly.
    const card = hpSection.closest('.cs-hp-card');
    let leaveTimer = null;
    const clearLeave = () => {
        clearTimeout(leaveTimer);
        leaveTimer = null;
        [sep, section].forEach(el => {
            ['maxHeight', 'overflow', 'opacity', 'marginTop', 'transition'].forEach(p => { el.style[p] = ''; });
        });
    };
    const animateLeave = () => {
        [sep, section].forEach(el => {
            el.style.maxHeight = `${el.offsetHeight}px`;
            el.style.overflow  = 'hidden';
        });
        void section.offsetHeight;
        [sep, section].forEach(el => {
            el.style.transition = 'max-height 0.35s ease, opacity 0.25s ease, margin-top 0.35s ease';
            el.style.maxHeight  = '0px';
            el.style.opacity    = '0';
            el.style.marginTop  = '0px';
        });
        leaveTimer = setTimeout(() => {
            section.classList.remove('ex-active');
            clearLeave();
        }, 360);
    };

    const render = () => {
        const lvl = getExhaustion(tab);
        const wasActive = section.classList.contains('ex-active');
        if (leaveTimer) clearLeave();               // a new change interrupts the fade-out
        const collapsedAndVisible = card?.classList.contains('cs-hp-condensed') && section.offsetParent !== null;
        if (wasActive && lvl === 0 && collapsedAndVisible) {
            animateLeave();                         // removes ex-active when finished
        } else {
            section.classList.toggle('ex-active', lvl > 0);
        }
        section.dataset.level = String(lvl);
        section.querySelectorAll('.ex-circle').forEach((c, i) => c.classList.toggle('filled', i < lvl));
        section.querySelector('.ex-effect').textContent = effectText(lvl);
        if (badge) {
            badge.classList.toggle('hidden', lvl === 0);
            badge.dataset.level = String(lvl);
            badge.textContent = lvl >= MAX_EXHAUSTION ? 'Exhaustion 6 · Dead' : `Exhaustion ${lvl}`;
        }
        applySpeed(tab);
    };

    document.addEventListener('exhaustionChanged', e => { if (e.detail?.tab === tab) render(); });
    // Speed breakdown popover rewrites the value — re-apply the reduction
    document.addEventListener('statDisplayUpdated', e => { if (e.detail?.key === `${tab}_speed`) applySpeed(tab); });

    render();
}
