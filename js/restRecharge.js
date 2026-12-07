// restRecharge.js — "Recharges on" setting for blocks with uses, and the rest logic
// that refills them (spells tab = tab9, inventory = tab6).
//
// block.recharge = { type, dice }
//   type: 'combat' | 'short' | 'long' | 'dawn' | 'manual'   (missing → 'long')
//   dice: only for 'dawn' — { count, sides, bonus } to roll, or null = all charges
//
// block.uses[i] === true means that use is SPENT (shown as an unfilled circle).

import { rollDice } from './diceRoller.js';

export const RECHARGE_OPTIONS = [
    { type: 'combat', label: 'Per combat' },
    { type: 'short',  label: 'Short rest' },
    { type: 'long',   label: 'Long rest'  },
    { type: 'dawn',   label: 'Dawn'       },
    { type: 'manual', label: 'Manual'     },
];
export const DIE_SIDES = [4, 6, 8, 10, 12, 20];
// Same colours as the dice roller
const DIE_COLORS = { 4: '#f4a261', 6: '#06ade4', 8: '#f0c040', 10: '#4CAF50', 12: '#bf5eff', 20: '#ff6b6b' };
const TYPES = RECHARGE_OPTIONS.map(o => o.type);

// Which recharge types each rest refills
export const REST_REFILLS = {
    combat: ['combat'],
    short:  ['combat', 'short'],
    long:   ['combat', 'short', 'long', 'dawn'],   // a long rest counts as dawn
    dawn:   ['dawn'],
};
export const REST_LABELS = { combat: 'End of combat', short: 'Short rest', long: 'Long rest', dawn: 'Dawn' };

const BLOCK_TABS = ['tab9', 'tab6'];

const clampInt = (v, min, max, dflt) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};

// Always returns a valid { type, dice } (old blocks default to Long rest)
export function getRecharge(block) {
    const r = block?.recharge || {};
    const type = TYPES.includes(r.type) ? r.type : 'long';
    let dice = null;
    if (type === 'dawn' && r.dice && DIE_SIDES.includes(Number(r.dice.sides))) {
        dice = {
            count: clampInt(r.dice.count, 1, 20, 1),
            sides: Number(r.dice.sides),
            bonus: clampInt(r.dice.bonus, -20, 50, 0),
        };
    }
    return { type, dice };
}

export const formatDice = ({ count, sides, bonus }) =>
    `${count}d${sides}${bonus ? (bonus > 0 ? ` + ${bonus}` : ` − ${Math.abs(bonus)}`) : ''}`;

/* ==================================================================*/
/* ======================== FORM FIELD ==============================*/
/* ==================================================================*/

// HTML for the "Recharges" field. Wrap it where the form wants it.
export function buildRechargeFieldHTML(recharge) {
    const { type, dice } = getRecharge({ recharge });
    const d = dice || { count: 1, sides: null, bonus: 0 };   // no die chosen yet
    const chips = RECHARGE_OPTIONS.map(o =>
        `<button type="button" class="recharge-chip text-body-sm${o.type === type ? ' selected' : ''}" data-type="${o.type}">${o.label}</button>`
    ).join('');
    const dieBtn = `<button type="button" class="recharge-chip recharge-die-btn text-body-sm${d.sides ? ' selected' : ''}" data-sides="${d.sides || ''}"${d.sides ? ` style="--chip-color:${DIE_COLORS[d.sides]}"` : ''} aria-haspopup="listbox" aria-label="Die type">${d.sides ? `d${d.sides}` : 'Die'}<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg></button>`;
    return `
        <div class="recharge-field" data-mode="${dice ? 'dice' : 'all'}">
            <div class="recharge-label text-label">Recharges</div>
            <div class="recharge-options">${chips}</div>
            <div class="recharge-dawn${type === 'dawn' ? '' : ' hidden'}">
                <button type="button" class="recharge-chip recharge-mode text-body-sm${dice ? '' : ' selected'}" data-mode="all">All charges</button>
                <button type="button" class="recharge-chip recharge-mode text-body-sm${dice ? ' selected' : ''}" data-mode="dice">Roll</button>
                <span class="recharge-dice${dice ? '' : ' hidden'}">
                    <input type="number" class="recharge-num rc-count text-body-sm" min="1" max="20" value="${d.count}" aria-label="Number of dice">
                    ${dieBtn}
                    <span class="text-body-sm">+</span>
                    <input type="number" class="recharge-num rc-bonus text-body-sm" min="-20" max="50" value="${d.bonus}" aria-label="Bonus">
                </span>
            </div>
        </div>`;
}

// Wire chip clicks. `usesContainer` (optional): the field hides while the block has no uses.
export function wireRechargeField(root, usesContainer = null) {
    const field = root.querySelector('.recharge-field');
    if (!field) return;
    const dawnRow = field.querySelector('.recharge-dawn');
    const diceRow = field.querySelector('.recharge-dice');

    field.querySelectorAll('.recharge-options .recharge-chip').forEach(chip => {
        chip.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            field.querySelectorAll('.recharge-options .recharge-chip').forEach(c => c.classList.toggle('selected', c === chip));
            dawnRow.classList.toggle('hidden', chip.dataset.type !== 'dawn');
        });
    });
    field.querySelectorAll('.recharge-mode').forEach(chip => {
        chip.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            field.querySelectorAll('.recharge-mode').forEach(c => c.classList.toggle('selected', c === chip));
            field.dataset.mode = chip.dataset.mode;
            diceRow.classList.toggle('hidden', chip.dataset.mode !== 'dice');
        });
    });

    const dieBtn = field.querySelector('.recharge-die-btn');
    dieBtn?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        openDieMenu(dieBtn);
    });

    if (usesContainer) {
        const update = () => {
            const n = usesContainer.querySelectorAll('.uses-circles-container .circle').length;
            field.classList.toggle('hidden', n === 0);
        };
        update();
        new MutationObserver(update).observe(usesContainer, { childList: true, subtree: true });
    }
}

// Die-type menu — a glass panel styled like the rest menu, appended to <body>
// so overlays/blocks with overflow:hidden can't clip it.
let dieMenu = null;
function closeDieMenu() {
    if (!dieMenu) return;
    const m = dieMenu.el;
    dieMenu.cleanup();
    dieMenu = null;
    m.classList.remove('open');
    setTimeout(() => m.remove(), 300);
}
function openDieMenu(btn) {
    const reopen = dieMenu?.btn !== btn;
    closeDieMenu();
    if (!reopen) return;           // second click on the same button closes it
    const current = Number(btn.dataset.sides);
    const el = document.createElement('div');
    el.className = 'die-menu';
    el.setAttribute('role', 'listbox');
    el.innerHTML = DIE_SIDES.map((s, i) => `
        <button type="button" role="option" class="die-menu-option${s === current ? ' selected' : ''}" data-sides="${s}" style="--die-color:${DIE_COLORS[s]};--fan-i:${i}">
            <span class="die-menu-dot"></span><span class="text-body-sm">d${s}</span>
        </button>`).join('');
    document.body.appendChild(el);
    const r = btn.getBoundingClientRect();
    const h = el.offsetHeight;
    const below = r.bottom + 6 + h <= window.innerHeight - 8;
    el.style.left = `${Math.max(8, r.left)}px`;
    el.style.top  = `${below ? r.bottom + 6 : Math.max(8, r.top - 6 - h)}px`;
    el.classList.toggle('above', !below);
    requestAnimationFrame(() => el.classList.add('open'));

    el.addEventListener('click', e => {
        const opt = e.target.closest('.die-menu-option');
        if (!opt) return;
        e.stopPropagation();
        const s = Number(opt.dataset.sides);
        btn.dataset.sides = s;
        btn.style.setProperty('--chip-color', DIE_COLORS[s]);
        btn.classList.add('selected');
        btn.classList.remove('invalid');
        btn.firstChild.textContent = `d${s}`;
        closeDieMenu();
    });
    const outside = e => { if (!el.contains(e.target) && e.target !== btn && !btn.contains(e.target)) closeDieMenu(); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); closeDieMenu(); } };
    const onScroll = e => { if (!el.contains(e.target)) closeDieMenu(); };
    setTimeout(() => {
        document.addEventListener('pointerdown', outside, true);
        document.addEventListener('keydown', key, true);
        document.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', closeDieMenu);
    }, 0);
    dieMenu = {
        el, btn,
        cleanup: () => {
            document.removeEventListener('pointerdown', outside, true);
            document.removeEventListener('keydown', key, true);
            document.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', closeDieMenu);
        },
    };
}

// False (and highlights the die button) when "Dawn → Roll" is chosen without a die.
// A hidden field (block has no uses) is always valid.
export function rechargeFieldIsValid(root) {
    const field = root?.querySelector('.recharge-field');
    if (!field || field.classList.contains('hidden')) return true;
    const type = field.querySelector('.recharge-options .recharge-chip.selected')?.dataset.type;
    if (type !== 'dawn' || field.dataset.mode !== 'dice') return true;
    const btn = field.querySelector('.recharge-die-btn');
    if (btn?.dataset.sides) return true;
    btn?.classList.add('invalid');
    return false;
}

// Read the field back into a block.recharge value
export function readRechargeField(root) {
    const field = root.querySelector('.recharge-field');
    if (!field) return undefined;
    const type = field.querySelector('.recharge-options .recharge-chip.selected')?.dataset.type || 'long';
    let dice = null;
    if (type === 'dawn' && field.dataset.mode === 'dice') {
        dice = {
            count: clampInt(field.querySelector('.rc-count')?.value, 1, 20, 1),
            sides: Number(field.querySelector('.recharge-die-btn')?.dataset.sides) || 6,
            bonus: clampInt(field.querySelector('.rc-bonus')?.value, -20, 50, 0),
        };
    }
    return getRecharge({ recharge: { type, dice } });
}

/* ==================================================================*/
/* ========================== RESTING ===============================*/
/* ==================================================================*/

// Refill `gain` uses (Infinity = all), keeping filled circles on the left
function refillUses(uses, gain) {
    const total  = uses.length;
    const filled = uses.filter(u => !u).length;
    const now    = Math.min(total, filled + gain);
    return { uses: Array.from({ length: total }, (_, i) => i >= now), regained: now - filled };
}

const localRoll = (count, sides) =>
    Array.from({ length: count }, () => Math.floor(Math.random() * sides) + 1);

// Apply a rest to every block with uses. kind: 'combat' | 'short' | 'long' | 'dawn'.
// Returns a summary: [{ title, regained, full, roll?: { dice, rolls, total } }]
export async function performRest(kind) {
    const refills = REST_REFILLS[kind] || [];
    const store = {};               // tab → blocks array
    const toRoll = [];              // dawn items with dice and spent uses
    const summary = [];
    const changedTabs = new Set();

    BLOCK_TABS.forEach(tab => {
        let blocks = [];
        try { blocks = JSON.parse(localStorage.getItem(`userBlocks_${tab}`) || '[]'); } catch { blocks = []; }
        store[tab] = blocks;
        blocks.forEach(block => {
            if (!Array.isArray(block.uses) || !block.uses.some(Boolean)) return; // no spent uses
            const { type, dice } = getRecharge(block);
            if (!refills.includes(type)) return;
            if (type === 'dawn' && dice) {
                toRoll.push({ tab, block, dice });
                return;
            }
            const r = refillUses(block.uses, Infinity);
            block.uses = r.uses;
            changedTabs.add(tab);
            summary.push({ title: block.title, regained: r.regained, full: true });
        });
    });

    // Roll every dawn item at once, in a single throw
    if (toRoll.length) {
        const groups = toRoll.map(t => ({ qty: t.dice.count, sides: t.dice.sides }));
        let rolls = null;
        try {
            const res = await rollDice(groups, 0, REST_LABELS[kind], {
                split: toRoll.map(t => ({ label: `${t.block.title} (recharge)`, count: t.dice.count, modifier: t.dice.bonus })),
            });
            const expected = groups.reduce((n, g) => n + g.qty, 0);
            if (res && Array.isArray(res.rolls) && res.rolls.length === expected) rolls = res.rolls;
        } catch (err) {
            console.warn('Recharge roll fell back to a silent roll:', err);
        }
        let i = 0;
        toRoll.forEach(t => {
            const own = rolls ? rolls.slice(i, i + t.dice.count) : localRoll(t.dice.count, t.dice.sides);
            i += t.dice.count;
            const total = Math.max(0, own.reduce((a, b) => a + b, 0) + t.dice.bonus);
            const r = refillUses(t.block.uses, total);
            t.block.uses = r.uses;
            changedTabs.add(t.tab);
            summary.push({
                title: t.block.title, regained: r.regained,
                full: !r.uses.some(Boolean),
                roll: { dice: t.dice, rolls: own, total },
            });
        });
    }

    changedTabs.forEach(tab => localStorage.setItem(`userBlocks_${tab}`, JSON.stringify(store[tab])));

    // Update the list if it's showing a changed tab. The inventory bag only
    // refreshes its use circles, so items don't drop back in.
    const active = document.querySelector('.tab-button.active')?.dataset.tab;
    if (active && changedTabs.has(active)) {
        const { inventoryBag } = active === 'tab6' ? await import('./inventoryBag.js') : {};
        if (inventoryBag?.isEnabled?.()) {
            inventoryBag.syncUses();
        } else {
            const { filterManager } = await import('./filterManager.js');
            filterManager.applyFilters(active.replace('tab', ''));
        }
    }
    return summary;
}
