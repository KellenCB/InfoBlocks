import { performRest, REST_LABELS, formatDice } from './restRecharge.js';
import { initExhaustion, getExhaustion, MAX_EXHAUSTION, withExhaustion } from './exhaustion.js';
// uiHandlers.js
// Combines: CharacterSheetCalulations.js, circleToggle.js, editButtonHandler.js, pageUtils.js

/* ==================================================================*/
/* ================ CHARACTER SHEET CALCULATIONS ====================*/
/* ==================================================================*/

// Determine if a save or skill toggle is proficient

export function evaluateStatExpression(expr) {
    const trimmed = expr.trim();
    if (!/[+\-]/.test(trimmed)) return null;
    if (!/^[+\-]?[\d\.]+(\s*[+\-]\s*[\d\.]+)*$/.test(trimmed)) return null;
    const matches = trimmed.match(/[+\-]?\s*[\d\.]+/g);
    if (!matches) return null;
    const result = matches.reduce((sum, part) => sum + parseFloat(part.replace(/\s/g, '')), 0);
    if (isNaN(result)) return null;
    return Number.isInteger(result) ? result : parseFloat(result.toFixed(2));
}

function syncHitDieMax(tabPrefix) {
    const level = localStorage.getItem(`${tabPrefix}_level`) || '';
    const el = document.querySelector(`[data-storage-key="${tabPrefix}_hit_die_max"]`);
    if (el) el.textContent = level;
}

function isProficient(toggleKey) {
    const toggle = document.querySelector(`[data-storage-key="${toggleKey}"]`);
    return toggle && toggle.classList.contains("filled");
}

// Compute and display a saving throw: stat bonus + proficiency (if active)
function calculateSavingThrow(statBonusKey, toggleKey, profKey, saveKey) {
    const statBonus = parseInt(localStorage.getItem(statBonusKey) || "0", 10);
    const profBonus = parseInt(localStorage.getItem(profKey) || "0", 10);
    const total = statBonus + (isProficient(toggleKey) ? profBonus : 0);
    const el = document.querySelector(`[data-storage-key="${saveKey}"]`);
    if (el) el.textContent = (total >= 0 ? "+" : "") + total;
}

// Compute and display a skill total: ability bonus + proficiency (if active)
function calculateSkill(skillKey, abilityBonusKey, toggleKey, profKey) {
    const abilityBonus = parseInt(localStorage.getItem(abilityBonusKey) || "0", 10);
    const profBonus    = parseInt(localStorage.getItem(profKey) || "0", 10);
    const total = abilityBonus + (isProficient(toggleKey) ? profBonus : 0);
    const el = document.querySelector(`[data-storage-key="${skillKey}"]`);
    if (el) el.textContent = (total >= 0 ? "+" : "") + total;
}

// Calculate D&D ability modifier from score; blank or "00" yields "00"
function calculateAbilityBonus(scoreKey, bonusKey) {
    const raw = localStorage.getItem(scoreKey);
    const el = document.querySelector(`[data-storage-key="${bonusKey}"]`);
    if (!raw || raw.trim() === "" || raw.trim() === "00") {
        localStorage.setItem(bonusKey, "0");
        if (el) el.textContent = "00";
        return;
    }
    const evaluated = evaluateStatExpression(raw);
    const score = evaluated !== null ? evaluated : parseInt(raw, 10);
    const mod = Math.floor((score - 10) / 2);
    localStorage.setItem(bonusKey, mod);
    if (el) el.textContent = (mod >= 0 ? "+" : "") + mod;
}

// Update ability modifiers for Tab 4
function updateTab4AbilityBonuses() {
    ["str","dex","con","int","wis","cha"].forEach(ab =>
        calculateAbilityBonus(`tab4_${ab}_score`, `tab4_${ab}_bonus`)
    );
}

// Update ability modifiers for Tab 8
function updateTab8AbilityBonuses() {
    ["str","dex","con","int","wis","cha"].forEach(ab =>
        calculateAbilityBonus(`tab8_${ab}_score`, `tab8_${ab}_bonus`)
    );
}

// Prepared spells counter (resources strip on the Hazard sheet).
// Count = Feats & Magic (tab9) blocks tagged "Prepared".
// Max   = Hazard's INT modifier + half his level (rounded down), minimum 1.
function updatePreparedCounter() {
    const el = document.getElementById('prepared_spells_count');
    if (!el) return;

    let blocks = [];
    try { blocks = JSON.parse(localStorage.getItem('userBlocks_tab9') || '[]'); } catch { blocks = []; }
    const prepared = blocks.filter(b => Array.isArray(b.tags) && b.tags.includes('Prepared')).length;

    const intMod = parseInt(localStorage.getItem('tab4_int_bonus') || '0', 10) || 0;
    const level  = parseInt(localStorage.getItem('tab4_level') || '0', 10) || 0;
    const max    = Math.max(1, intMod + Math.floor(level / 2));

    el.textContent = `${prepared} / ${max}`;
    el.classList.toggle('over', prepared > max);
}

// Recount whenever blocks are re-rendered (add, edit, delete, import)
document.addEventListener('tagsUpdated', updatePreparedCounter);
document.addEventListener('blocksRerendered', updatePreparedCounter);

// Recalculate all derived stats (modifiers, saves, skills) — called by breakdown popover
export function triggerStatRecalculation(key) {
    if (key && key.endsWith("_score")) {
        if (key.startsWith("tab4_")) updateTab4AbilityBonuses();
        else if (key.startsWith("tab8_")) updateTab8AbilityBonuses();
    }
    updateTab4Saves();
    updateTab8Saves();
    updateTab4Skills();
    updateTab8Skills();
    updatePreparedCounter();
}

// Update all saving throws for Tab 4
function updateTab4Saves() {
    ["str","dex","con","int","wis","cha"].forEach(ab =>
        calculateSavingThrow(`tab4_${ab}_bonus`, `tab4_save_${ab}_toggle`, `tab4_prof`, `tab4_save_${ab}`)
    );
}

// Update all saving throws for Tab 8
function updateTab8Saves() {
    ["str","dex","con","int","wis","cha"].forEach(ab =>
        calculateSavingThrow(`tab8_${ab}_bonus`, `tab8_save_${ab}_toggle`, `tab8_prof`, `tab8_save_${ab}`)
    );
}

// Update all skills for Tab 4
function updateTab4Skills() {
    const skills = [
        ["acrobatics","dex"],
        ["animal_handling","wis"],
        ["arcana","int"],
        ["athletics","str"],
        ["deception","cha"],
        ["history","int"],
        ["insight","wis"],
        ["intimidation","cha"],
        ["investigation","int"],
        ["medicine","wis"],
        ["nature","int"],
        ["perception","wis"],
        ["performance","cha"],
        ["persuasion","cha"],
        ["religion","int"],
        ["sleight_of_hand","dex"],
        ["stealth","dex"],
        ["survival","wis"]
    ];
    skills.forEach(([skill, ab]) =>
        calculateSkill(`tab4_skill_${skill}`, `tab4_${ab}_bonus`, `tab4_skill_${skill}_toggle`, `tab4_prof`)
    );
}

// Update all skills for Tab 8
function updateTab8Skills() {
    const skills = [
        ["acrobatics","dex"],
        ["animal_handling","wis"],
        ["arcana","int"],
        ["athletics","str"],
        ["deception","cha"],
        ["history","int"],
        ["insight","wis"],
        ["intimidation","cha"],
        ["investigation","int"],
        ["medicine","wis"],
        ["nature","int"],
        ["perception","wis"],
        ["performance","cha"],
        ["persuasion","cha"],
        ["religion","int"],
        ["sleight_of_hand","dex"],
        ["stealth","dex"],
        ["survival","wis"]
    ];
    skills.forEach(([skill, ab]) =>
        calculateSkill(`tab8_skill_${skill}`, `tab8_${ab}_bonus`, `tab8_skill_${skill}_toggle`, `tab8_prof`)
    );
}

// Wire click-to-roll on every save and skill row in tabs 4 and 8
function initSaveSkillRollHandlers() {
    const rows = document.querySelectorAll(
        '#tab4 .save-row, #tab4 .skill-row, #tab8 .save-row, #tab8 .skill-row'
    );

    rows.forEach(row => {
        row.addEventListener('click', async (e) => {
            // Don't intercept proficiency toggle circle clicks
            if (e.target.closest('.toggle-circle')) return;

            const isSave   = row.classList.contains('save-row');
            const labelEl  = row.querySelector('.save-label, .skill-label');
            const bonusEl  = row.querySelector('.skill-plus');
            if (!labelEl || !bonusEl) return;

            const label     = labelEl.textContent.trim();
            const modifier  = parseInt(bonusEl.textContent.trim(), 10) || 0;
            const rollLabel = `${label} ${isSave ? 'Saving Throw' : 'Skill Check'}`;

            const { rollDice } = await import('./diceRoller.js');
            const charTab = row.closest('#tab8') ? 'tab8' : 'tab4';
            const ex = withExhaustion(charTab, modifier, rollLabel);
            rollDice([{ qty: 1, sides: 20 }], ex.modifier, ex.label, { penalty: ex.penalty });
        });
    });
}

// Click the "Initiative" label to roll initiative (the number itself still
// opens the stat breakdown editor). Initiative is a DEX check, so exhaustion applies.
function initInitiativeRollHandlers() {
    ['tab4', 'tab8'].forEach(tab => {
        const valEl   = document.querySelector(`#${tab} [data-storage-key="${tab}_initiative"]`);
        const labelEl = valEl?.closest('.cs-ref-item')?.querySelector('.cs-ref-label');
        if (!labelEl || labelEl.classList.contains('cs-roll-label')) return;

        labelEl.classList.add('cs-roll-label');
        labelEl.setAttribute('role', 'button');
        labelEl.setAttribute('tabindex', '0');
        labelEl.dataset.tooltip = 'Roll initiative';

        const roll = async (e) => {
            e.stopPropagation();
            const modifier = parseInt(valEl.textContent.trim(), 10) || 0;
            const { rollDice } = await import('./diceRoller.js');
            const ex = withExhaustion(tab, modifier, 'Initiative');
            rollDice([{ qty: 1, sides: 20 }], ex.modifier, ex.label, { penalty: ex.penalty });
        };
        labelEl.addEventListener('click', roll);
        labelEl.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); roll(e); }
        });
    });
}

// Initial calculation after all load handlers
window.addEventListener("load", () => {
    setTimeout(() => {
        syncHitDieMax('tab4');
        syncHitDieMax('tab8');
        updateTab4AbilityBonuses();
        updateTab8AbilityBonuses();
        updateTab4Saves();
        updateTab8Saves();
        updateTab4Skills();
        updateTab8Skills();
        initSaveSkillRollHandlers();
        initInitiativeRollHandlers();
        updatePreparedCounter();
    }, 0);
});

// Recalc on editable input
document.addEventListener("input", (e) => {
    if (!e.target.matches("[contenteditable=true]")) return;
    const key = e.target.getAttribute("data-storage-key");
    if (!key) return;
    localStorage.setItem(key, e.target.textContent);
    if (key === 'tab4_level') syncHitDieMax('tab4');
    else if (key === 'tab8_level') syncHitDieMax('tab8');
    if (key.endsWith("_score")) {
        if (key.startsWith("tab4_")) updateTab4AbilityBonuses();
        else if (key.startsWith("tab8_")) updateTab8AbilityBonuses();
    }
    updateTab4Saves();
    updateTab8Saves();
    updateTab4Skills();
    updateTab8Skills();
    updatePreparedCounter();
});

/* ==================================================================*/
/* ========================= HP BAR SECTION ========================*/
/* ==================================================================*/

function animateHeight(el, fromH, toH, onDone) {
    if (fromH === toH) { onDone?.(); return; }
    el.style.height = fromH + 'px';
    el.style.overflow = 'hidden';
    el.style.transition = 'none';
    void el.offsetHeight;
    el.style.transition = 'height 0.5s ease';
    el.style.height = toH + 'px';
    const cleanup = () => {
        el.style.height = '';
        el.style.overflow = '';
        el.style.transition = '';
        onDone?.();
    };
    el.addEventListener('transitionend', (ev) => {
        if (ev.target === el && ev.propertyName === 'height') cleanup();
    }, { once: true });
    setTimeout(cleanup, 600);
}

function initHpSection(tabPrefix) {
    const tabEl = document.getElementById(tabPrefix);
    if (!tabEl) return;

    const hpSection = tabEl.querySelector('.hp-section');
    if (!hpSection) return;

    // Each character's HP is drawn in two places: its own (main) bar, and a
    // faded mirror bar on the other character's sheet. Both are driven from
    // this one state so they always render and animate identically.
    const makeBar = (area, isMirror) => ({
        area,
        isMirror,
        tint:   area.querySelector('.hp-bar-tint'),
        fill:   area.querySelector('.hp-bar-fill'),
        hl:     area.querySelector('.hp-bar-hl'),
        temp:   area.querySelector('.hp-bar-temp'),
        tempHl: area.querySelector('.hp-bar-temp-hl'),
        glow:   area.querySelector('.hp-bar-glow'),
        text:   area.querySelector('.hp-bar-text'),
        delta:  null
    });

    const barArea  = hpSection.querySelector(':scope > .hp-bar-area');
    const mainBar  = makeBar(barArea, false);
    const mirrorEl = document.querySelector(`.hp-mirror[data-char="${tabPrefix}"]`);
    const mirrorArea = mirrorEl?.querySelector('.hp-bar-area');
    const bars     = mirrorArea ? [mainBar, makeBar(mirrorArea, true)] : [mainBar];

    // Set bar text on every copy of this character's bar
    const setBarHtml = (html) => bars.forEach(b => { b.text.innerHTML = html; });
    const setBarText = (txt)  => bars.forEach(b => { b.text.textContent = txt; });

    const maxEl      = hpSection.querySelector(`[data-storage-key="${tabPrefix}_maxhp"]`);
    const mirrorMaxEl = mirrorEl?.querySelector('.hp-mirror-max');

    // "<Name>'s HP" labels (main + mirror)
    const nameEl = document.querySelector(`[data-storage-key="${tabPrefix}_character_name"]`);
    const hpLabels = [
        hpSection.querySelector(':scope > .hp-section-header .hp-section-label'),
        mirrorEl?.querySelector('.hp-section-label')
    ].filter(Boolean);
    const renderHpLabels = () => {
        const name = (nameEl?.textContent || '').trim();
        hpLabels.forEach(l => { l.textContent = name ? `${name}'s HP` : 'HP'; });
    };
    const renderMirrorMax = () => {
        if (mirrorMaxEl) mirrorMaxEl.textContent = maxEl ? maxEl.textContent : String(maxHp);
    };
    const inputEl    = hpSection.querySelector('.hp-input-field');
    const actionBtns = hpSection.querySelectorAll('.hp-action-btn');

    const hdTypeEl     = hpSection.querySelector(`[data-storage-key="${tabPrefix}_hit_die"]`);
    const hdCurrentEl  = hpSection.querySelector(`[data-storage-key="${tabPrefix}_hit_die_current"]`);
    const hdMaxEl      = hpSection.querySelector(`[data-storage-key="${tabPrefix}_hit_die_max"]`);
    const hdQtyDisplay = hpSection.querySelector('.hd-qty-display');
    const hdMinusBtn   = hpSection.querySelector('.hd-minus');
    const hdPlusBtn    = hpSection.querySelector('.hd-plus');
    const hdRollBtn    = hpSection.querySelector('.hd-roll-btn');
    const hdRollDetail = hpSection.querySelector('.hd-roll-detail');


    // ── State ────────────────────────────────────────────────────────
    let currentHp = parseInt(localStorage.getItem(`${tabPrefix}_hp`)) || 0;
    let maxHp     = parseInt(localStorage.getItem(`${tabPrefix}_maxhp`)) || 0;
    let tempHp    = parseInt(localStorage.getItem(`${tabPrefix}_temp_hp`)) || 0;
    let hdQty      = 1;

    // ── Helpers ──────────────────────────────────────────────────────
    const getConMod  = () => parseInt(localStorage.getItem(`${tabPrefix}_con_bonus`)) || 0;

    const getHdSides = () => {
        const raw = hdTypeEl?.textContent || localStorage.getItem(`${tabPrefix}_hit_die`) || 'd8';
        const m = raw.match(/d(\d+)/i);
        return m ? parseInt(m[1]) : 8;
    };

    const getHdCurrent = () => parseInt(hdCurrentEl?.textContent) || 0;

const getBarColors = (pct) => {
        if (pct > 50) return {
            base: '#3b8a1e', bright: '#5ec430',
            highlight: 'rgba(180,255,130,0.3)',
            shadow: 'rgba(76,175,80,0.5)',
            tint: 'rgba(76,175,80,0.08)',
            edge: 'rgba(180,255,130,0.55)',
            edgeDim: 'rgba(180,255,130,0.3)'
        };
        if (pct > 25) return {
            base: '#b8760e', bright: '#e8a020',
            highlight: 'rgba(255,220,140,0.3)',
            shadow: 'rgba(244,162,97,0.5)',
            tint: 'rgba(244,162,97,0.08)',
            edge: 'rgba(255,220,140,0.55)',
            edgeDim: 'rgba(255,220,140,0.3)'
        };
        return {
            base: '#8b1a1a', bright: '#d43030',
            highlight: 'rgba(255,160,140,0.3)',
            shadow: 'rgba(255,80,80,0.5)',
            tint: 'rgba(255,80,80,0.08)',
            edge: 'rgba(255,160,140,0.55)',
            edgeDim: 'rgba(255,160,140,0.3)'
        };
    };

    // ── Bar rendering ────────────────────────────────────────────────
const currentHpState = () => currentHp;
    const tempHpState    = () => tempHp;
    const renderBar = () => {
        // Exhaustion 6: draw the bar empty, but keep the real HP saved so
        // lowering back to level 5 restores it
        const exDead = getExhaustion(tabPrefix) >= MAX_EXHAUSTION;
        const currentHp = exDead ? 0 : currentHpState();
        const tempHp    = exDead ? 0 : tempHpState();
        const pct    = maxHp > 0 ? Math.round((currentHp / maxHp) * 100) : 0;
        const c      = getBarColors(pct);
        const pool   = Math.max(maxHp, currentHp + tempHp);
        const greenW = pool > 0 ? (currentHp / pool) * 100 : 0;
        const tempW  = tempHp > 0 && pool > 0 ? (tempHp / pool) * 100 : 0;
        const atEnd  = Math.round(greenW + tempW) >= 100;
        const isFull = tempHp === 0 && currentHp >= maxHp;

        bars.forEach(b => {
        b.area.classList.toggle('hp-full', isFull);
        b.area.classList.toggle('hp-temp-end', atEnd && tempHp > 0);

        // Tint
        b.tint.style.background = c.tint;

        // Main fill
        b.fill.style.width      = greenW + '%';
        b.fill.style.background = `linear-gradient(90deg, ${c.bright} 0%, ${c.base} 60%)`;

        // Top highlight
        b.hl.style.width      = greenW + '%';
        b.hl.style.background = `linear-gradient(180deg, ${c.highlight} 0%, transparent 50%, rgba(0,0,0,0.15) 100%)`;

        // Outer glow
        b.glow.style.width     = greenW + '%';
        b.glow.style.boxShadow = greenW > 0
            ? `0 0 12px 2px ${c.shadow}, inset 0 1px 0 ${c.highlight}`
            : 'none';

        // Temp HP
        if (tempHp > 0) {
            b.temp.style.opacity    = '0.35';
            b.temp.style.left       = greenW + '%';
            b.temp.style.width      = tempW + '%';
            b.temp.style.background = `linear-gradient(90deg, ${c.bright} 0%, ${c.base} 70%)`;
            b.temp.style.boxShadow  = `inset 2px 0 4px ${c.edge}, inset -2px 0 4px ${c.edgeDim}`;

            b.tempHl.style.opacity    = '0.35';
            b.tempHl.style.left       = greenW + '%';
            b.tempHl.style.width      = tempW + '%';
            b.tempHl.style.background = `linear-gradient(180deg, ${c.highlight} 0%, transparent 50%, rgba(0,0,0,0.15) 100%)`;

            b.text.innerHTML = `${currentHp}&nbsp;<span class="hp-bar-temp-text">+ ${tempHp}</span>`;
        } else {
            b.temp.style.opacity   = '0';
            b.temp.style.width     = '0%';
            b.temp.style.left      = greenW + '%';
            b.temp.style.boxShadow = 'none';
            b.tempHl.style.opacity = '0';
            b.tempHl.style.width   = '0%';
            b.tempHl.style.left    = greenW + '%';

            b.text.textContent = `${currentHp}`;
        }
        });

        // Exhaustion level 6 — the character is dead
        if (getExhaustion(tabPrefix) >= MAX_EXHAUSTION) {
            setBarHtml('<span class="hp-bar-dead">Dead</span>');
        }
    };
    
    

    const saveHp = () => {
        localStorage.setItem(`${tabPrefix}_hp`, currentHp);
        localStorage.setItem(`${tabPrefix}_temp_hp`, tempHp);
    };

    // ── Count animation helper ────────────────────────────────────
    function hpCountTo(from, to) {
        if (from === to) { setBarText(to); return; }
        const diff = Math.abs(to - from);
        const duration = Math.min(600, Math.max(200, diff * 15));
        const start = performance.now();
        const delta = to - from;
        function tick(now) {
            const t = Math.min((now - start) / duration, 1);
            const eased = t < 0.5 ? 2 * t * t : (1 - Math.pow(-2 * t + 2, 2) / 2);
            setBarText(Math.round(from + delta * eased));
            if (t < 1) requestAnimationFrame(tick);
            else setBarText(to);
        }
        requestAnimationFrame(tick);
    }

    // ── Death saves ──────────────────────────────────────────────────
    const dsPanel          = hpSection.querySelector('.ds-panel');
    const dsSuccessCircles = hpSection.querySelectorAll('.ds-success');
    const dsFailCircles    = hpSection.querySelectorAll('.ds-fail');
    const dsRollBtn        = hpSection.querySelector('.ds-roll-btn');

    let dsSuccesses = parseInt(localStorage.getItem(`${tabPrefix}_ds_successes`)) || 0;
    let dsFailures  = parseInt(localStorage.getItem(`${tabPrefix}_ds_failures`))  || 0;

    const saveDs = () => {
        localStorage.setItem(`${tabPrefix}_ds_successes`, dsSuccesses);
        localStorage.setItem(`${tabPrefix}_ds_failures`, dsFailures);
    };

    const renderDs = () => {
        const active = currentHp === 0;
        dsPanel.classList.toggle('ds-active', active);

        dsSuccessCircles.forEach((c, i) => c.classList.toggle('filled', i < dsSuccesses));
        dsFailCircles.forEach((c, i) => c.classList.toggle('filled', i < dsFailures));

        if (dsFailures >= 3) {
            setBarHtml('<span class="hp-bar-dead">Dead</span>');
            dsRollBtn.disabled = true;
        } else if (dsSuccesses >= 3) {
            setBarHtml('<span class="hp-bar-stabilized">Stabilized</span>');
            dsRollBtn.disabled = true;
        } else {
            if (active) renderBar();
            dsRollBtn.disabled = !active;
        }
    };
    const dsCard = hpSection.closest('.cs-hp-card');

    // Remove the no-transition class after first paint so future changes animate
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            dsPanel.classList.remove('ds-no-transition');
        });
    });

    const resetDs = () => {
        dsSuccesses = 0;
        dsFailures  = 0;
        saveDs();
    };

    const addDsSuccess = (count = 1) => {
        dsSuccesses = Math.min(3, dsSuccesses + count);
        saveDs();
        renderDs();
    };

    const addDsFailure = (count = 1) => {
        dsFailures = Math.min(3, dsFailures + count);
        saveDs();
        renderDs();
    };

    // Manual circle toggling
    dsSuccessCircles.forEach((circle, i) => {
        circle.addEventListener('click', () => {
            if (dsFailures >= 3) return;
            dsSuccesses = circle.classList.contains('filled') ? i : i + 1;
            saveDs();
            renderDs();
        });
    });

    dsFailCircles.forEach((circle, i) => {
        circle.addEventListener('click', () => {
            if (dsSuccesses >= 3) return;
            dsFailures = circle.classList.contains('filled') ? i : i + 1;
            saveDs();
            renderDs();
        });
    });

    // Roll button — uses the app's dice roller
    dsRollBtn?.addEventListener('click', async () => {
        if (dsFailures >= 3 || dsSuccesses >= 3) return;

        try {
            const { rollDice } = await import('./diceRoller.js');
            // A death save is a saving throw, so exhaustion applies (nat 1 / 20 use the die)
            const ex = withExhaustion(tabPrefix, 0, 'Death Save');
            const result = await rollDice([{ qty: 1, sides: 20 }], ex.modifier, ex.label, { penalty: ex.penalty });
            if (!result) return;

            const roll = result.rolls[0];
            const saveTotal = roll + ex.modifier + ex.penalty;

            if (roll === 20) {
                // Nat 20: regain 1 HP and exit death saves
                resetDs();
                currentHp = 1;
                saveHp();
                renderBar();
                flashBar();
                renderDs();
            } else if (roll === 1) {
                // Nat 1: two failures
                addDsFailure(2);
            } else if (saveTotal >= 10) {
                addDsSuccess();
            } else {
                addDsFailure();
            }
        } catch (err) {
            console.error('Death save roll failed:', err);
        }
    });

    // ── Damage / Heal / Temp ─────────────────────────────────────────
    const applyAction = (mode) => {
        const v = parseInt(inputEl.value) || 0;
        
        const oldHp = currentHp;
        const oldTemp = tempHp;

        if (mode === 'dmg') {
            let dmg = v;

            // Temp HP absorbs first
            if (tempHp > 0) {
                const absorbed = Math.min(tempHp, dmg);
                tempHp -= absorbed;
                dmg    -= absorbed;
            }

            const wasAboveZero = currentHp > 0;
            const overflow     = Math.max(0, dmg - currentHp);
            currentHp          = Math.max(0, currentHp - dmg);

            if (currentHp === 0) {
                if (wasAboveZero) {
                    if (overflow >= maxHp) {
                        // Massive damage → instant death
                        resetDs();
                        dsFailures = 3;
                        saveDs();
                    } else {
                        // Entered death saves — reset trackers
                        resetDs();
                    }
                } else {
                    // Already at 0 and took damage → auto-fail
                    addDsFailure();
                }
            }

        } else if (mode === 'heal') {
            const wasAtZero = currentHp === 0;
            currentHp = Math.min(maxHp, currentHp + v);
            if (wasAtZero && currentHp > 0) {
                resetDs();
            }

        } else if (mode === 'temp') {
            if (v > tempHp) tempHp = v;
        }

        inputEl.value = '';
        saveHp();
        renderBar();
        renderDs();
        flashBar();

        const netChange = (currentHp + tempHp) - (oldHp + oldTemp);
        if (netChange !== 0) {
            showHpDelta(netChange);
            requestAnimationFrame(() => floatHpDelta());
        }
    };

    // ── Hit dice rendering ───────────────────────────────────────────
    const renderHd = () => {
        const hdCur    = getHdCurrent();
        const conMod   = getConMod();
        const sides    = getHdSides();
        const totalCon = conMod * hdQty;
        const sign     = totalCon >= 0 ? '+ ' + totalCon : '− ' + Math.abs(totalCon);

        if (hdRollDetail) hdRollDetail.textContent = `${hdQty}d${sides} ${sign}`;
        hdRollBtn?.classList.toggle('hd-disabled', hdCur <= 0);

        if (hdQty > hdCur && hdCur > 0) {
            hdQty = hdCur;
            hdQtyDisplay.textContent = hdQty;
        }
    };

    // ── Event wiring ─────────────────────────────────────────────────

    // Action buttons — mousedown prevents blur so single-click works
    actionBtns.forEach(btn => {
        btn.addEventListener('pointerdown', e => e.preventDefault());
        btn.addEventListener('click', () => applyAction(btn.dataset.action));
    });

    // Max HP edit → re-render bar (save handled by generic input handler)
    maxEl?.addEventListener('input', () => {
        const newMax = Math.max(0, parseInt(maxEl.textContent) || 0);
        maxHp = newMax;
        if (currentHp > maxHp) currentHp = maxHp;
        renderMirrorMax();
        saveHp();
        renderBar();
    });

    // Character name edit → update "<Name>'s HP" labels
    nameEl?.addEventListener('input', renderHpLabels);

    // Hit die quantity buttons
    hdMinusBtn?.addEventListener('click', () => {
        if (hdQty > 1) { hdQty--; hdQtyDisplay.textContent = hdQty; renderHd(); }
    });

    hdPlusBtn?.addEventListener('click', () => {
        if (hdQty < getHdCurrent()) { hdQty++; hdQtyDisplay.textContent = hdQty; renderHd(); }
    });

    // Hit die roll
    hdRollBtn?.addEventListener('click', async () => {
        let hdCur = getHdCurrent();
        if (hdCur <= 0) return;

        const count    = Math.min(hdQty, hdCur);
        const sides    = getHdSides();
        const conMod   = getConMod();
        const totalCon = conMod * count;

        try {
            const { rollDice } = await import('./diceRoller.js');
            const result = await rollDice([{ qty: count, sides }], totalCon, 'Hit Dice');
            if (!result) return;

            const total = Math.max(count, result.total + totalCon);

            hdCur -= count;
            if (hdCurrentEl) {
                hdCurrentEl.textContent = hdCur;
                localStorage.setItem(`${tabPrefix}_hit_die_current`, String(hdCur));
            }

            const wasAtZero = currentHp === 0;
            currentHp = Math.min(maxHp, currentHp + total);
            if (wasAtZero && currentHp > 0) resetDs();
            saveHp();
            renderDs();

            hdQty = 1;
            hdQtyDisplay.textContent = hdQty;
            renderBar();
            flashBar();
            renderHd();

            const originalText = hdRollBtn.innerHTML;
            hdRollBtn.innerHTML = `<span class="hd-roll-fadeout">${originalText}</span>`;
            setTimeout(() => {
                hdRollBtn.innerHTML = `<span class="hd-roll-result">+${total} HP</span>`;
                setTimeout(() => {
                    hdRollBtn.innerHTML = `<span class="hd-roll-fadein">${originalText}</span>`;
                    setTimeout(() => { hdRollBtn.innerHTML = originalText; }, 300);
                }, 3000);
            }, 300);
        } catch (err) {
            console.error('Hit die roll failed:', err);
        }
    });

    // Manual edits to hit die fields → re-render
    hdCurrentEl?.addEventListener('input', () => renderHd());
    hdTypeEl?.addEventListener('input', () => renderHd());

// ── HP bar drag to heal/damage ────────────────────────────────
    const HP_DRAG_THRESHOLD = 5;
    let hpDragState = null;

    // Floating +/- number element on each bar
    bars.forEach(b => {
        b.delta = document.createElement('div');
        b.delta.className = 'hp-drag-delta text-md';
        b.area.appendChild(b.delta);
    });

    function showHpDelta(d, bar = mainBar) {
        const hpDragDelta = bar.delta;
        hpDragDelta.style.animation = 'none';
        hpDragDelta.offsetHeight;
        hpDragDelta.style.animation = '';
        if (d === 0) { hpDragDelta.className = 'hp-drag-delta text-md'; return; }
        hpDragDelta.textContent = (d > 0 ? '+' : '') + d;
        hpDragDelta.className = 'hp-drag-delta text-md hp-drag-live ' + (d > 0 ? 'hp-drag-pos' : 'hp-drag-neg');
    }

    function floatHpDelta(bar = mainBar) {
        const hpDragDelta = bar.delta;
        if (!hpDragDelta.classList.contains('hp-drag-live')) return;
        const color = hpDragDelta.classList.contains('hp-drag-pos') ? 'hp-drag-pos' : 'hp-drag-neg';
        hpDragDelta.style.animation = 'none';
        hpDragDelta.offsetHeight;
        hpDragDelta.style.animation = '';
        hpDragDelta.className = 'hp-drag-delta text-md hp-drag-floating ' + color;
        hpDragDelta.addEventListener('animationend', () => {
            hpDragDelta.className = 'hp-drag-delta text-md';
        }, { once: true });
    }

    // Same drag behaviour on the main bar and the faded mirror bar
    bars.forEach(bar => {
    const barArea = bar.area;

    barArea.addEventListener('pointerdown', (e) => {
        hpDragState = {
            startX: e.clientX,
            startHp: currentHp,
            startTemp: tempHp,
            targetHp: currentHp,
            targetTemp: tempHp,
            moved: false
        };
        barArea.setPointerCapture(e.pointerId);
    });

    barArea.addEventListener('pointermove', (e) => {
        if (!hpDragState) return;
        if (!hpDragState.moved && Math.abs(e.clientX - hpDragState.startX) < HP_DRAG_THRESHOLD) return;
        hpDragState.moved = true;

        const barWidth = barArea.offsetWidth;
        const hpPerPixel = maxHp > 0 ? maxHp / barWidth : 0.5;
        const diff = Math.round((e.clientX - hpDragState.startX) * hpPerPixel);

        if (diff > 0) {
            hpDragState.targetTemp = hpDragState.startTemp;
            hpDragState.targetHp = Math.min(maxHp, hpDragState.startHp + diff);
        } else if (diff < 0) {
            let dmg = Math.abs(diff);
            hpDragState.targetTemp = hpDragState.startTemp;
            hpDragState.targetHp = hpDragState.startHp;
            if (hpDragState.targetTemp > 0) {
                const absorbed = Math.min(hpDragState.targetTemp, dmg);
                hpDragState.targetTemp -= absorbed;
                dmg -= absorbed;
            }
            hpDragState.targetHp = Math.max(0, hpDragState.targetHp - dmg);
        } else {
            hpDragState.targetHp = hpDragState.startHp;
            hpDragState.targetTemp = hpDragState.startTemp;
        }

        const netChange = (hpDragState.targetHp + hpDragState.targetTemp) - (hpDragState.startHp + hpDragState.startTemp);
        showHpDelta(netChange, bar);
    });

    barArea.addEventListener('pointerup', () => {
        if (!hpDragState) return;
        const wasMoved = hpDragState.moved;
        const startHp = hpDragState.startHp;
        const startTemp = hpDragState.startTemp;
        const oldDisplayHp = currentHp;
        currentHp = hpDragState.targetHp;
        tempHp = hpDragState.targetTemp;
        hpDragState = null;

        if (!wasMoved) {
            // Plain click on the faded bar → switch to that character's sheet
            if (bar.isMirror) {
                document.querySelector(`.tab-button[data-tab="${tabPrefix}"]`)?.click();
            }
            return;
        }

        if (currentHp === 0 && startHp > 0) {
            resetDs();
        } else if (currentHp > 0 && startHp === 0) {
            resetDs();
        }

        saveHp();
        renderBar();
        hpCountTo(oldDisplayHp, currentHp);
        renderDs();

        const netChange = (currentHp + tempHp) - (startHp + startTemp);
        if (netChange !== 0) {
            requestAnimationFrame(() => floatHpDelta(bar));
        }
    });

    barArea.addEventListener('pointercancel', () => {
        if (!hpDragState) return;
        hpDragState = null;
        bar.delta.style.animation = 'none';
        bar.delta.className = 'hp-drag-delta text-md';
    });
    });

    // ── Long rest listener ───────────────────────────────────────────
    document.addEventListener('longRest', () => {
        // Refill HP to max
        currentHp = maxHp;

        // Remove temp HP
        tempHp = 0;

        // Recover all spent hit dice — 2024 rules
        const hdMax     = parseInt(hdMaxEl?.textContent) || 0;
        const newHdCur  = Math.max(hdMax, 0);
        if (hdCurrentEl) {
            hdCurrentEl.textContent = newHdCur;
            localStorage.setItem(`${tabPrefix}_hit_die_current`, String(newHdCur));
        }

        // Reset death saves
        resetDs();

        // Remove one level of exhaustion (2024 rules). Stored for the
        // upcoming exhaustion tracker; 'exhaustionChanged' lets it update.
        const exKey = `${tabPrefix}_exhaustion`;
        const exhaustion = parseInt(localStorage.getItem(exKey), 10) || 0;
        if (exhaustion > 0) {
            localStorage.setItem(exKey, String(exhaustion - 1));
            document.dispatchEvent(new CustomEvent('exhaustionChanged', { detail: { tab: tabPrefix, level: exhaustion - 1 } }));
        }

        saveHp();
        renderBar();
        renderHd();
        renderDs();
        flashBar();
    });

    // Exhaustion changes can make the bar show / stop showing "Dead"
    document.addEventListener('exhaustionChanged', (e) => {
        if (e.detail?.tab !== tabPrefix) return;
        renderBar();
        renderDs();
    });

    // ── Initial render ───────────────────────────────────────────────
    renderHpLabels();
    renderMirrorMax();
    renderBar();
    renderHd();
    renderDs();
}

// Initialise after all editable fields have loaded from localStorage
window.addEventListener("load", () => {
    setTimeout(() => {
        initHpSection('tab4');
        initHpSection('tab8');
        initExhaustion('tab4');
        initExhaustion('tab8');
        console.log('✅ HP bar sections initialised.');
    }, 0);
});

/* ==================================================================*/
/* ========================= CIRCLE TOGGLE ==========================*/
/* ==================================================================*/

// ==============================
// Blocks
// ==============================
export function toggleBlockUse(blockId, idx, event, element) {
  event.stopPropagation();
  element.classList.toggle('unfilled');
  const newState = element.classList.contains('unfilled');

  const activeTab = document.querySelector(".tab-button.active")?.dataset.tab || "tab4";
  const blocks = JSON.parse(localStorage.getItem(`userBlocks_${activeTab}`)) || [];
  const block = blocks.find(b => b.id === blockId);
  if (!block) return;
  if (!Array.isArray(block.uses)) block.uses = [];
  block.uses[idx] = newState;
  localStorage.setItem(`userBlocks_${activeTab}`, JSON.stringify(blocks));
  // Let views that keep their own copy of blocks (inventory bag) stay in sync
  document.dispatchEvent(new CustomEvent('blockUsesChanged', {
    detail: { tab: activeTab, blockId, uses: [...block.uses] }
  }));
}
window.toggleBlockUse = toggleBlockUse;

export function toggleObjective(blockId, idx, event, element) {
  event.stopPropagation();

  const blocks = JSON.parse(localStorage.getItem('userBlocks_tab3')) || [];
  const block = blocks.find(b => b.id === blockId);
  if (!block || !Array.isArray(block.objectives) || !block.objectives[idx]) return;

  block.objectives[idx].done = !block.objectives[idx].done;
  localStorage.setItem('userBlocks_tab3', JSON.stringify(blocks));

  // Update the objective row in place
  element.classList.toggle('done', block.objectives[idx].done);

  // Update progress bar + count inside the same block (expanded AND mini progress)
  const blockEl = element.closest('.block');
  if (blockEl) {
    const total = block.objectives.length;
    const done  = block.objectives.filter(o => o.done).length;
    const pct   = total > 0 ? (done / total) * 100 : 0;

    blockEl.querySelectorAll('.quest-progress-fill').forEach(fill => {
      fill.style.width = `${pct}%`;
    });
    blockEl.querySelectorAll('.quest-progress-count').forEach(count => {
      count.textContent = `${done} / ${total}`;
    });
  }
}
window.toggleObjective = toggleObjective;

// ==============================
// Circle Toggles for Stats, Saves & Skills (Tab 4 & Tab 8)
// ==============================

document.addEventListener('DOMContentLoaded', () => {
  // --- Tab 4 Toggles ---
  const tab4Circles = document.querySelectorAll('#tab4 .toggle-circle');
  tab4Circles.forEach((circle, index) => {
    const key = circle.getAttribute('data-storage-key') || `tab4Toggle_${index}`;
    const saved = localStorage.getItem(key) === 'true';
    circle.classList.add(saved ? 'filled' : 'unfilled');

    circle.addEventListener('click', () => {
      const isNowFilled = circle.classList.toggle('filled');
      circle.classList.toggle('unfilled', !isNowFilled);
      localStorage.setItem(key, isNowFilled.toString());
      if (typeof updateTab4Saves === 'function') updateTab4Saves();
      if (typeof updateTab4Skills === 'function') updateTab4Skills();
    });
  });
  console.log('✅ Tab 4 toggle-circles bound');

  // --- Tab 8 Toggles ---
  const tab8Circles = document.querySelectorAll('#tab8 .toggle-circle');
  tab8Circles.forEach((circle, index) => {
    const key = circle.getAttribute('data-storage-key') || `tab8Toggle_${index}`;
    const saved = localStorage.getItem(key) === 'true';
    circle.classList.add(saved ? 'filled' : 'unfilled');

    circle.addEventListener('click', () => {
      const isNowFilled = circle.classList.toggle('filled');
      circle.classList.toggle('unfilled', !isNowFilled);
      localStorage.setItem(key, isNowFilled.toString());
      if (typeof updateTab8Saves === 'function') updateTab8Saves();
      if (typeof updateTab8Skills === 'function') updateTab8Skills();
    });
  });
  console.log('✅ Tab 8 toggle-circles bound');

  // --- Initial Recalculation ---
  if (typeof updateTab4Saves === 'function') updateTab4Saves();
  if (typeof updateTab4Skills === 'function') updateTab4Skills();
  if (typeof updateTab8Saves === 'function') updateTab8Saves();
  if (typeof updateTab8Skills === 'function') updateTab8Skills();
});

/* ==================================================================*/
/* ========================= EDIT BUTTON HANDLER ====================*/
/* ==================================================================*/

/* ==================================================================*/
/* ============ RESOURCES STRIP INLINE EDIT MODE ====================*/
/* ==================================================================*/

document.addEventListener('DOMContentLoaded', () => {
    const strip = document.querySelector('.resources-strip');
    if (!strip) return;

    const circlesWrapper   = document.getElementById('suit_uses_circles');
    const spellSlotSection = strip.querySelector('.spell-slot-section');

        const updateFirstInRow = () => {
        requestAnimationFrame(() => {
            const suitSection = strip.querySelector('.circle-section');
            let lastTop = suitSection ? suitSection.offsetTop : null;

            spellSlotSection.querySelectorAll('.spell-slot-group').forEach(group => {
                if (group.classList.contains('hidden')) {
                    group.classList.remove('first-in-row');
                    return;
                }
                const top = group.offsetTop;
                const isFirstInRow = lastTop !== null && Math.abs(top - lastTop) > 2;
                group.classList.toggle('first-in-row', isFirstInRow);
                lastTop = top;
            });
        });
    };

    new ResizeObserver(() => updateFirstInRow()).observe(strip);

    const editSpellBtn     = document.getElementById('edit_spell_slots_button');
    if (!circlesWrapper || !spellSlotSection) return;

    // ── State helpers ──────────────────────────────────────────────────
    const getSuitTotal  = () => parseInt(localStorage.getItem('totalCircles') || '3', 10);
    const getSuitStates = () => JSON.parse(localStorage.getItem('circleStates') || '{}');
    const saveSuit = (states, total) => {
        localStorage.setItem('circleStates', JSON.stringify(states));
        localStorage.setItem('totalCircles', String(total));
    };

    const getLevelTotal  = (n) => parseInt(localStorage.getItem(`spellSlotTotalCircles_group_${n}`) || '0', 10);
    const getLevelStates = (n) => JSON.parse(localStorage.getItem(`spellSlotStates_group_${n}`) || '{}');
    const saveLevel = (n, states, total) => {
        localStorage.setItem(`spellSlotStates_group_${n}`, JSON.stringify(states));
        localStorage.setItem(`spellSlotTotalCircles_group_${n}`, String(total));
    };

    // ── Element factories ──────────────────────────────────────────────
    const makeCircle = (unfilled, onToggle) => {
        const c = document.createElement('div');
        c.classList.add('circle');
        if (unfilled) c.classList.add('unfilled');
        c.addEventListener('click', () => {
            c.classList.toggle('unfilled');
            onToggle(c.classList.contains('unfilled'));
        });
        return c;
    };

    const makeButton = (extraClass, symbol, onClick) => {
        const b = document.createElement('div');
        b.classList.add('circle', 'circle-button', extraClass);
        b.innerHTML = symbol;
        b.addEventListener('click', onClick);
        return b;
    };

    // ── Renderers ──────────────────────────────────────────────────────
    const renderSuit = (editMode) => {
        circlesWrapper.innerHTML = '';
        const total  = getSuitTotal();
        const states = getSuitStates();

        if (editMode) {
            circlesWrapper.appendChild(makeButton('circle-add', '<span class="svg-icon icon-plus" style="width:70%;height:70%"></span>', () => {
                const t = getSuitTotal();
                const s = getSuitStates();
                const newStates = { 0: false };
                for (let i = 0; i < t; i++) newStates[i + 1] = s[i] ?? true;
                saveSuit(newStates, t + 1);
                renderSuit(true);
            }));
            circlesWrapper.appendChild(makeButton('circle-remove', '<span class="svg-icon icon-minus" style="width:70%;height:70%"></span>', () => {
                const t = getSuitTotal();
                if (t <= 0) return;
                const s = getSuitStates();
                delete s[t - 1];
                saveSuit(s, t - 1);
                renderSuit(true);
            }));
        }

        for (let i = 0; i < total; i++) {
            const unfilled = states[i] ?? true;
            circlesWrapper.appendChild(makeCircle(unfilled, (nowUnfilled) => {
                const s = getSuitStates();
                s[i] = nowUnfilled;
                saveSuit(s, getSuitTotal());
            }));
        }
    };

    const renderLevel = (n, editMode) => {
        const group = spellSlotSection.querySelector(`.spell-slot-group[data-group="${n}"]`);
        if (!group) return;
        group.querySelectorAll('.circle, .circle-button').forEach(el => el.remove());

        const total  = getLevelTotal(n);
        const states = getLevelStates(n);

        if (editMode && total > 0) {
            group.appendChild(makeButton('circle-add', '<span class="svg-icon icon-plus" style="width:70%;height:70%"></span>', () => {
                const t = getLevelTotal(n);
                const s = getLevelStates(n);
                const newStates = { 0: false };
                for (let i = 0; i < t; i++) newStates[i + 1] = s[i] ?? true;
                saveLevel(n, newStates, t + 1);
                renderLevel(n, true);
            }));
            group.appendChild(makeButton('circle-remove', '<span class="svg-icon icon-minus" style="width:70%;height:70%"></span>', () => {
                const t = getLevelTotal(n);
                if (t <= 0) return;
                const s = getLevelStates(n);
                delete s[t - 1];
                saveLevel(n, s, t - 1);
                renderLevel(n, true);
                if (t - 1 === 0) renderGhostChips();
            }));
        }

        for (let i = 0; i < total; i++) {
            const unfilled = states[i] ?? true;
            group.appendChild(makeCircle(unfilled, (nowUnfilled) => {
                const s = getLevelStates(n);
                s[i] = nowUnfilled;
                saveLevel(n, s, getLevelTotal(n));
            }));
        }

        group.classList.toggle('hidden', total === 0);
    };

    const renderGhostChips = () => {
        spellSlotSection.querySelectorAll('.ghost-chip').forEach(c => c.remove());
        for (let n = 1; n <= 9; n++) {
            if (getLevelTotal(n) > 0) continue;
            const chip = document.createElement('div');
            chip.classList.add('ghost-chip');
            chip.innerHTML = `<span>${n}</span><span class="ghost-chip-plus"><span class="svg-icon icon-plus" style="width:12px;height:12px;vertical-align:-0.12em"></span></span>`;
            chip.addEventListener('click', () => {
                saveLevel(n, { 0: false }, 1);
                renderLevel(n, true);
                chip.remove();
            });
            spellSlotSection.appendChild(chip);
        }
    };

    // ── Mode toggling ──────────────────────────────────────────────────
    const enterEditMode = () => {
        strip.classList.add('edit-mode');
        spellSlotSection.querySelectorAll('p').forEach(p => p.remove()); // drop legacy placeholder
        renderSuit(true);
        for (let n = 1; n <= 9; n++) renderLevel(n, true);
        renderGhostChips();
        if (editSpellBtn) editSpellBtn.innerHTML = '<span class="svg-icon icon-check" style="width:78%;height:78%"></span>';
    };

    const exitEditMode = () => {
        strip.classList.remove('edit-mode');
        spellSlotSection.querySelectorAll('.ghost-chip').forEach(c => c.remove());
        renderSuit(false);
        for (let n = 1; n <= 9; n++) renderLevel(n, false);
        if (editSpellBtn) editSpellBtn.innerHTML = '<span class="svg-icon icon-pencil" style="width:78%;height:78%"></span>';
    };

    const toggleEditMode = () => {
        if (strip.classList.contains('edit-mode')) exitEditMode();
        else enterEditMode();
    };

    // ── Wire buttons + Escape ──────────────────────────────────────────
    editSpellBtn?.addEventListener('click', toggleEditMode);

    // ── Rest fan: End of combat / Short rest / Long rest / Dawn ─────────
    // Clicking the moon fans out the rest options. Picking an option arms it
    // (fill animation); clicking it again once filled confirms.
    const longRestBtn = document.getElementById('long_rest_button');

    const REST_ICONS = {
        combat: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/><path d="m5 14 4 4"/><path d="m7 17-3 3"/><path d="m3 19 2 2"/></svg>`,
        short:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22"/><path d="M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"/></svg>`,
        long:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
        dawn:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 18a5 5 0 0 0-10 0"/><line x1="12" y1="2" x2="12" y2="9"/><line x1="4.22" y1="10.22" x2="5.64" y2="11.64"/><line x1="1" y1="18" x2="3" y2="18"/><line x1="21" y1="18" x2="23" y2="18"/><line x1="18.36" y1="11.64" x2="19.78" y2="10.22"/><line x1="23" y1="22" x2="1" y2="22"/><polyline points="8 6 12 2 16 6"/></svg>`,
    };
    const REST_ORDER = ['combat', 'short', 'long', 'dawn'];
    const ARM_MS = 750;

    // Long rest also refills suit uses + spell slots and fires 'longRest' (HP, hit dice…)
    const doRefill = () => {
        const suitTotal = getSuitTotal();
        const suitStates = {};
        for (let i = 0; i < suitTotal; i++) suitStates[i] = false;
        saveSuit(suitStates, suitTotal);

        for (let n = 1; n <= 9; n++) {
            const total = getLevelTotal(n);
            const states = {};
            for (let i = 0; i < total; i++) states[i] = false;
            saveLevel(n, states, total);
        }

        const inEdit = strip.classList.contains('edit-mode');
        renderSuit(inEdit);
        for (let n = 1; n <= 9; n++) renderLevel(n, inEdit);
        if (inEdit) renderGhostChips();

        document.dispatchEvent(new CustomEvent('longRest'));
    };

    let restFan = null;
    let armTimer = null;

    const positionFan = () => {
        if (!restFan || !longRestBtn) return;
        const r = longRestBtn.getBoundingClientRect();
        restFan.style.top  = `${r.bottom + 8}px`;
        restFan.style.left = `${Math.max(8, r.left + r.width / 2 - 25)}px`;
    };

    const disarmAll = () => {
        clearTimeout(armTimer);
        restFan?.querySelectorAll('.rest-fan-option').forEach(o => {
            o.classList.remove('arming', 'armed');
            o.querySelector('.rest-fan-label').textContent = REST_LABELS[o.dataset.rest];
        });
    };

    const onFanOutside = (e) => {
        if (restFan?.contains(e.target) || longRestBtn.contains(e.target)) return;
        closeRestFan();
    };
    const onFanKey = (e) => { if (e.key === 'Escape') closeRestFan(); };

    const closeRestFan = () => {
        if (!restFan) return;
        disarmAll();
        const fan = restFan;
        restFan = null;
        fan.classList.remove('open');
        longRestBtn.classList.remove('fan-open');
        setTimeout(() => fan.remove(), 300);
        document.removeEventListener('pointerdown', onFanOutside, true);
        document.removeEventListener('keydown', onFanKey);
        window.removeEventListener('resize', closeRestFan);
    };

    const runRest = async (kind) => {
        if (kind === 'long') doRefill();
        const summary = await performRest(kind);
        showRestSummary(kind, summary);
        console.log(`✅ ${REST_LABELS[kind]} — ${summary.length} block(s) recharged.`);
    };

    const openRestFan = () => {
        if (restFan) return;
        restFan = document.createElement('div');
        restFan.className = 'rest-fan';
        restFan.innerHTML = REST_ORDER.map((kind, i) => `
            <button type="button" class="rest-fan-option" data-rest="${kind}" style="--fan-i:${i}">
                <span class="rest-fan-icon">${REST_ICONS[kind]}</span>
                <span class="rest-fan-label text-body-sm">${REST_LABELS[kind]}</span>
            </button>`).join('');
        document.body.appendChild(restFan);
        positionFan();
        longRestBtn.classList.add('fan-open');
        requestAnimationFrame(() => restFan?.classList.add('open'));

        restFan.addEventListener('click', (e) => {
            const opt = e.target.closest('.rest-fan-option');
            if (!opt) return;
            if (opt.classList.contains('armed')) {
                const kind = opt.dataset.rest;
                closeRestFan();
                runRest(kind);
                return;
            }
            if (opt.classList.contains('arming')) return;   // still filling
            disarmAll();
            opt.querySelector('.rest-fan-label').textContent = `${REST_LABELS[opt.dataset.rest]}?`;
            void opt.offsetWidth;
            opt.classList.add('arming');
            armTimer = setTimeout(() => opt.classList.add('armed'), ARM_MS);
        });

        setTimeout(() => {
            document.addEventListener('pointerdown', onFanOutside, true);
            document.addEventListener('keydown', onFanKey);
            window.addEventListener('resize', closeRestFan);
        }, 0);
    };

    longRestBtn?.addEventListener('click', () => {
        restFan ? closeRestFan() : openRestFan();
    });

    // Short summary toast under the header after a rest
    let summaryTimer = null;
    const showRestSummary = (kind, summary) => {
        document.getElementById('rest-summary')?.remove();
        clearTimeout(summaryTimer);
        const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const rows = summary.map(s => {
            const detail = s.roll
                ? `${formatDice(s.roll.dice)}: rolled ${s.roll.total}, regained ${s.regained}${s.full ? ' (full)' : ''}`
                : `regained ${s.regained} (full)`;
            return `<li><span class="rest-summary-name">${esc(s.title)}</span> <span class="rest-summary-detail">${detail}</span></li>`;
        }).join('');
        const toast = document.createElement('div');
        toast.id = 'rest-summary';
        toast.className = 'rest-summary frosted-glass';
        toast.innerHTML = `
            <div class="rest-summary-title text-body">${REST_LABELS[kind]}</div>
            ${rows ? `<ul class="rest-summary-list text-body-sm">${rows}</ul>`
                   : `<div class="rest-summary-empty text-body-sm">No abilities or items needed recharging.</div>`}`;
        document.body.appendChild(toast);
        if (longRestBtn) {
            const r = longRestBtn.getBoundingClientRect();
            toast.style.top  = `${r.bottom + 8}px`;
            toast.style.left = `${Math.max(8, r.left)}px`;
        }
        requestAnimationFrame(() => toast.classList.add('visible'));
        const hide = () => {
            toast.classList.remove('visible');
            setTimeout(() => toast.remove(), 400);
        };
        toast.addEventListener('click', hide);
        summaryTimer = setTimeout(hide, rows ? 6000 : 2500);
    };

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && strip.classList.contains('edit-mode')) exitEditMode();
    });

    // ── Initial render ───────────────────────────────────────────────
    renderSuit(false);
    for (let n = 1; n <= 9; n++) renderLevel(n, false);

    // Show a hint when no spell slots have been configured yet
    const visibleGroups = spellSlotSection.querySelectorAll('.spell-slot-group:not(.hidden)');
    if (visibleGroups.length === 0 && !spellSlotSection.querySelector('p')) {
        const placeholder = document.createElement('p');
        placeholder.textContent = 'Use the edit tab button to add spell slots here…';
        placeholder.style.margin = 'auto';
        placeholder.style.textAlign = 'center';
        placeholder.style.opacity = '0.25';
        spellSlotSection.appendChild(placeholder);
    }

    console.log('✅ Resources strip inline edit mode initialised.');
});

/* ==================================================================*/
/* ==================== UPLOAD / DOWNLOAD ===========================*/

// Only these key patterns are restored on import — guards against a crafted
// JSON file overwriting unrelated localStorage keys (app settings, keys used
// by other sites/apps on the same origin, etc.).
const IMPORT_ALLOWED_KEY_PREFIXES = [
    'userBlocks_', 'tab3_', 'tab4_', 'tab6_', 'tab7_', 'tab8_', 'tab9_',
    'pinnedBlockOrder_', 'activeSortOrder_', 'activeViewState_',
    'filterVisible_', 'accordionOpen_', 'spellSlotStates_group_',
    'spellSlotTotalCircles_group_', 'boardState_', 'boardView_',
    'migration_', 'inline_edit_uses_', 'inline_add_uses_',
];
const IMPORT_ALLOWED_KEYS = new Set([
    'circleStates', 'totalCircles', 'activeTab', 'activeCharTab',
    'splitViewActive', 'sessionListCollapsed', 'shared_header_condensed',
    'resultsTitles', 'rollChipsHidden',
]);
function isImportAllowedKey(key) {
    return IMPORT_ALLOWED_KEYS.has(key)
        || IMPORT_ALLOWED_KEY_PREFIXES.some(prefix => key.startsWith(prefix));
}

// Replacement for window.prompt() — prompt() is blocked in iframes and some
// privacy/extension configurations, and can't be styled. Resolves with the
// trimmed filename, or null if the user cancels.
function promptForFilename(defaultName) {
    return new Promise((resolve) => {
        const overlay = document.createElement('div');
        overlay.className = 'filename-prompt-overlay';
        Object.assign(overlay.style, {
            position: 'fixed', inset: '0', background: 'rgba(0,0,0,0.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: '100000',
        });
        overlay.innerHTML = `
            <div class="filename-prompt-box" style="background:#222;border-radius:10px;padding:20px;min-width:280px;max-width:90vw;box-shadow:0 8px 24px rgba(0,0,0,0.4);display:flex;flex-direction:column;gap:12px;">
                <span style="color:#eee;font-size:14px;">Enter a name for your file:</span>
                <input type="text" class="filename-prompt-input" style="padding:8px 10px;border-radius:6px;border:1px solid #555;background:#111;color:#eee;font-size:14px;" />
                <div style="display:flex;gap:8px;justify-content:flex-end;">
                    <button type="button" class="button red-button filename-prompt-cancel text-md">Cancel</button>
                    <button type="button" class="button green-button filename-prompt-save text-md">Save</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const input = overlay.querySelector('.filename-prompt-input');
        input.value = defaultName;

        const cleanup = (result) => {
            document.removeEventListener('keydown', onKeydown);
            overlay.remove();
            resolve(result);
        };

        const onKeydown = (e) => {
            if (e.key === 'Enter') { e.preventDefault(); cleanup(input.value.trim() || null); }
            else if (e.key === 'Escape') { e.preventDefault(); cleanup(null); }
        };

        overlay.querySelector('.filename-prompt-save').addEventListener('click', () => cleanup(input.value.trim() || null));
        overlay.querySelector('.filename-prompt-cancel').addEventListener('click', () => cleanup(null));
        overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) cleanup(null); });
        document.addEventListener('keydown', onKeydown);

        requestAnimationFrame(() => { input.focus(); input.select(); });
    });
}

document.addEventListener('DOMContentLoaded', () => {

    /* ── Download ──────────────────────────────────────────────────── */

    document.getElementById('download_button')?.addEventListener('click', async () => {
        try {
            const data = Object.fromEntries(
                Array.from({ length: localStorage.length }, (_, i) => {
                    const key = localStorage.key(i);
                    try { return [key, JSON.parse(localStorage.getItem(key))]; }
                    catch { return [key, localStorage.getItem(key)]; }
                })
            );

            data.resultsTitles = Object.fromEntries(
                [...document.querySelectorAll("[id^='results_title_']")]
                    .map(el => [el.id, el.textContent.trim()])
            );

            const circleSection = document.querySelector('.spell-slot-group');
            if (circleSection) {
                const circles = [...circleSection.querySelectorAll('.circle:not(.circle-button)')];
                data.circleData = {
                    totalCircles: circles.length,
                    states: circles.map(c => c.classList.contains('unfilled') ? 0 : 1)
                };
            }

            const charName = localStorage.getItem('tab4_character_name') || 'InfoBlocks';
            const now = new Date();
            const dateStr = `_${String(now.getDate()).padStart(2,'0')}.${String(now.getMonth()+1).padStart(2,'0')}.${String(now.getFullYear()).slice(-2)}`;
            let filename = await promptForFilename(`InfoBlocks_${charName}${dateStr}`);
            if (!filename) return;
            if (!filename.endsWith('.json')) filename += '.json';

            const a   = Object.assign(document.createElement('a'), {
                href:     URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })),
                download: filename
            });
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(a.href);

            console.log(`✅ Data downloaded as: ${filename}`);
        } catch (err) {
            console.error('❌ Error exporting data:', err);
            alert('An error occurred while exporting data.');
        }
    });

/* ── Download Lite (no inventory drawings) ────────────────────── */

    document.getElementById('download_lite_button')?.addEventListener('click', async () => {
        try {
            const data = Object.fromEntries(
                Array.from({ length: localStorage.length }, (_, i) => {
                    const key = localStorage.key(i);
                    try { return [key, JSON.parse(localStorage.getItem(key))]; }
                    catch { return [key, localStorage.getItem(key)]; }
                })
            );

            data.resultsTitles = Object.fromEntries(
                [...document.querySelectorAll("[id^='results_title_']")]
                    .map(el => [el.id, el.textContent.trim()])
            );

            const circleSection = document.querySelector('.spell-slot-group');
            if (circleSection) {
                const circles = [...circleSection.querySelectorAll('.circle:not(.circle-button)')];
                data.circleData = {
                    totalCircles: circles.length,
                    states: circles.map(c => c.classList.contains('unfilled') ? 0 : 1)
                };
            }

            // Strip inventory drawing data from ALL block arrays
            for (const key of Object.keys(data)) {
                if (Array.isArray(data[key])) {
                    const hasDrawingData = data[key].some(item =>
                        item && typeof item === 'object' && ('bagFabricData' in item || 'bagCellImgs' in item)
                    );
                    if (hasDrawingData) {
                        console.log(`🧹 Stripping drawing data from key: ${key}`);
                        data[key] = data[key].map(block => {
                            const { bagFabricData, bagCellImgs, ...rest } = block;
                            return rest;
                        });
                    }
                }
            }
            console.log('📦 Lite export — all drawing data stripped');

            const charName = localStorage.getItem('tab4_character_name') || 'InfoBlocks';
            const now = new Date();
            const dateStr = `_${String(now.getDate()).padStart(2,'0')}.${String(now.getMonth()+1).padStart(2,'0')}.${String(now.getFullYear()).slice(-2)}`;
            let filename = await promptForFilename(`InfoBlocks_${charName}${dateStr}_lite`);
            if (!filename) return;
            if (!filename.endsWith('.json')) filename += '.json';

            const a = Object.assign(document.createElement('a'), {
                href:     URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })),
                download: filename
            });
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(a.href);

            console.log(`✅ Data (lite) downloaded as: ${filename}`);
        } catch (err) {
            console.error('❌ Error exporting lite data:', err);
            alert('An error occurred while exporting data.');
        }
    });

    /* ── Upload ────────────────────────────────────────────────────── */

    document.getElementById('upload_button')?.addEventListener('click', () => {
        const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/json' });

        input.addEventListener('change', ({ target: { files: [file] } }) => {
            if (!file) return;
            const reader = new FileReader();
            reader.onload = ({ target: { result } }) => {
                try {
                    const data = JSON.parse(result);
                    if (typeof data !== 'object' || Array.isArray(data)) throw new Error('Data must be an object.');

                    Object.entries(data).forEach(([key, value]) => {
                        if (!isImportAllowedKey(key)) {
                            console.warn(`⚠️ Skipped unrecognized key during import: ${key}`);
                            return;
                        }
                        if (key === 'resultsTitles' && typeof value === 'object') {
                            Object.entries(value).forEach(([id, text]) => {
                                const el = document.getElementById(id);
                                if (el) el.textContent = text;
                            });
                        }
                        localStorage.setItem(key, typeof value === 'object' ? JSON.stringify(value) : value);
                    });

                    alert('✅ Data uploaded successfully.');
                    location.reload();
                } catch (err) {
                    console.error('❌ Error uploading data:', err);
                    alert('Invalid JSON file or data structure.');
                }
            };
            reader.readAsText(file);
        });

        input.click();
    });

    console.log('✅ Upload/Download handlers initialized.');
});

// ── Forgiving click targets for small circles ──
// If a click lands inside a circle container but misses every circle,
// trigger the nearest one.
document.addEventListener('click', (e) => {
    if (e.target.closest('.circle')) return;
    const container = e.target.closest('.block-uses, .spell-slot-group, #suit_uses_circles');
    if (!container) return;

    const circles = container.querySelectorAll('.circle:not(.circle-button)');
    if (circles.length === 0) return;

    let closest = null;
    let closestDist = Infinity;
    for (const c of circles) {
        const r = c.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const d = Math.hypot(e.clientX - cx, e.clientY - cy);
        if (d < closestDist) { closestDist = d; closest = c; }
    }

    if (closest && closestDist < 20) {
        closest.click();
    }
});

/* ==================================================================*/
/* =================== HEADER CARD TOGGLE ==========================*/
/* ==================================================================*/

function initHeaderCardToggle(tabPrefix) {
    const tabEl = document.getElementById(tabPrefix);
    if (!tabEl) return;

    const card = tabEl.querySelector('.cs-header-card');
    if (!card) return;

    const details = card.querySelector('.cs-header-details');
    const nameRow = card.querySelector('.cs-header-name-row');
    if (!details || !nameRow) return;

    const SHARED_KEY = 'shared_header_condensed';
    const siblingPrefix = tabPrefix === 'tab4' ? 'tab8' : 'tab4';

    // Silently apply state to the sibling card (no animation — it's hidden)
    function syncSibling(condensed) {
        const siblingTab = document.getElementById(siblingPrefix);
        if (!siblingTab) return;
        const siblingCard = siblingTab.querySelector('.cs-header-card');
        if (!siblingCard) return;
        siblingCard.classList.toggle('cs-header-condensed', condensed);
    }

    // Restore saved state (default: expanded)
    if (localStorage.getItem(SHARED_KEY) === 'true') {
        card.classList.add('cs-header-condensed');
    }

    card.addEventListener('click', (e) => {
        // Don't toggle if clicking on...
        if (e.target.closest('.character-name')) return;
        if (e.target.closest('.descriptor-box') && nameRow.contains(e.target)) return;
        if (e.target.closest('.editable')) return;

        const isCondensed = card.classList.contains('cs-header-condensed');
        const oldHeight = card.offsetHeight;
        const fadeEls = [...card.children].filter(el => !el.classList.contains('cs-header-name-row'));

        if (!isCondensed) {
            // ── Collapsing ──────────────────────────────────────────
            card.classList.add('cs-header-condensed');
            const newHeight = card.offsetHeight;
            card.classList.remove('cs-header-condensed');

            fadeEls.forEach(el => { el.style.opacity = '1'; el.style.transition = 'none'; });

            animateHeight(card, oldHeight, newHeight, () => {
                card.classList.add('cs-header-condensed');
                fadeEls.forEach(el => { el.style.opacity = ''; el.style.transition = ''; });
            });

            fadeEls.forEach(el => { el.style.transition = 'opacity 0.4s ease'; el.style.opacity = '0'; });

            localStorage.setItem(SHARED_KEY, 'true');
            syncSibling(true);

        } else {
            // ── Expanding ───────────────────────────────────────────
            card.classList.remove('cs-header-condensed');
            fadeEls.forEach(el => { el.style.opacity = '0'; el.style.transition = 'none'; });
            const newHeight = card.offsetHeight;

            animateHeight(card, oldHeight, newHeight, () => {
                fadeEls.forEach(el => { el.style.opacity = ''; el.style.transition = ''; });
            });

            fadeEls.forEach(el => { el.style.transition = 'opacity 0.4s ease 0.1s'; el.style.opacity = '1'; });

            localStorage.setItem(SHARED_KEY, 'false');
            syncSibling(false);
        }
    });
}

// Initialise header card toggle for both characters
document.addEventListener('DOMContentLoaded', () => {
    initHeaderCardToggle('tab4');
    initHeaderCardToggle('tab8');
});

/* ==================================================================*/
/* ==================== HP CARD TOGGLE =============================*/
/* ==================================================================*/

function initHpCardToggle(tabPrefix) {
    const tabEl = document.getElementById(tabPrefix);
    if (!tabEl) return;

    const card = tabEl.querySelector('.cs-hp-card');
    if (!card) return;

    const hpSection = card.querySelector('.hp-section');
    if (!hpSection) return;

    const TOGGLE_ZONE_HEIGHT = 35;
    const SHARED_KEY = 'shared_hp_condensed';
    const siblingPrefix = tabPrefix === 'tab4' ? 'tab8' : 'tab4';

    // Silently apply state to the sibling card (no animation — it's hidden)
    function syncSibling(condensed) {
        const siblingTab = document.getElementById(siblingPrefix);
        if (!siblingTab) return;
        const siblingCard = siblingTab.querySelector('.cs-hp-card');
        if (!siblingCard) return;
        siblingCard.classList.toggle('cs-hp-condensed', condensed);
    }

    // Restore saved state (default: expanded)
    if (localStorage.getItem(SHARED_KEY) === 'true') {
        card.classList.add('cs-hp-condensed');
    }

    card.addEventListener('click', (e) => {
        // Only toggle if clicking in the top 35px of the card
        const cardRect = card.getBoundingClientRect();
        if (e.clientY - cardRect.top > TOGGLE_ZONE_HEIGHT) return;

        // Don't toggle if clicking on editable fields
        if (e.target.closest('.editable')) return;

        // Don't toggle when clicking/dragging the faded other-character bar
        if (e.target.closest('.hp-mirror .hp-bar-area')) return;

        const isCondensed = card.classList.contains('cs-hp-condensed');
        const oldHeight = card.offsetHeight;
        const dsPanel = hpSection.querySelector('.ds-panel');
        const fadeEls = [...hpSection.children].filter(el =>
            !el.classList.contains('hp-section-header')
            && !el.classList.contains('hp-bar-area')
            && !el.classList.contains('ds-panel')
            && !el.classList.contains('hp-mirror')
            // Active exhaustion stays visible when collapsed
            && !el.classList.contains('ex-active')
            && !(el.classList.contains('ex-sep') && hpSection.querySelector('.ex-section.ex-active'))
        );

        // Active exhaustion row stays visible in both states, but it moves
        // (below hit dice ↔ under the bar). Slide it with the height animation.
        const exEls = hpSection.querySelector('.ex-section.ex-active')
            ? [...hpSection.querySelectorAll('.ex-sep, .ex-section')] : [];
        const exTop = () => exEls[0]?.getBoundingClientRect().top ?? 0;
        const slideEx = (from, to) => {
            if (!exEls.length) return;
            exEls.forEach(el => { el.style.transition = 'none'; el.style.transform = `translateY(${from}px)`; });
            void card.offsetHeight;
            exEls.forEach(el => { el.style.transition = 'transform 0.5s ease'; el.style.transform = `translateY(${to}px)`; });
        };
        const resetEx = () => exEls.forEach(el => { el.style.transform = ''; el.style.transition = ''; });

        if (!isCondensed) {
            // ── Collapsing ──────────────────────────────────────────
            if (dsPanel) dsPanel.style.transition = 'none';

            // Measure target height without actually hiding content
            const exFrom = exTop();
            card.classList.add('cs-hp-condensed');
            const newHeight = card.offsetHeight;
            const exShift = exTop() - exFrom;
            card.classList.remove('cs-hp-condensed');

            // Lock to old height
            card.style.height = oldHeight + 'px';
            card.style.overflow = 'hidden';
            card.style.transition = 'none';

            fadeEls.forEach(el => {
                el.style.opacity = '1';
                el.style.transition = 'none';
            });

            void card.offsetHeight;

            // Animate height down + fade out simultaneously
            card.style.transition = 'height 0.5s ease';
            card.style.height = newHeight + 'px';
            slideEx(0, exShift);

            fadeEls.forEach(el => {
                el.style.transition = 'opacity 0.4s ease';
                el.style.opacity = '0';
            });

            const cleanup = () => {
                resetEx();
                card.classList.add('cs-hp-condensed');
                resetEx();
                card.style.height = '';
                card.style.overflow = '';
                card.style.transition = '';
                fadeEls.forEach(el => {
                    el.style.opacity = '';
                    el.style.transition = '';
                });
                if (dsPanel) dsPanel.style.transition = '';
            };
            card.addEventListener('transitionend', (ev) => {
                if (ev.target === card && ev.propertyName === 'height') cleanup();
            }, { once: true });
            setTimeout(cleanup, 600);

            localStorage.setItem(SHARED_KEY, 'true');
            syncSibling(true);

        } else {
            // ── Expanding ───────────────────────────────────────────
            if (dsPanel) dsPanel.style.transition = 'none';

            const exFrom = exTop();
            card.classList.remove('cs-hp-condensed');

            fadeEls.forEach(el => {
                el.style.opacity = '0';
                el.style.transition = 'none';
            });

            const newHeight = card.offsetHeight;
            slideEx(exFrom - exTop(), 0);

            card.style.height = oldHeight + 'px';
            card.style.overflow = 'hidden';
            card.style.transition = 'none';

            void card.offsetHeight;

            // Animate height up + fade in simultaneously
            card.style.transition = 'height 0.5s ease';
            card.style.height = newHeight + 'px';

            fadeEls.forEach(el => {
                el.style.transition = 'opacity 0.4s ease 0.1s';
                el.style.opacity = '1';
            });

            const cleanup = () => {
                card.style.height = '';
                card.style.overflow = '';
                card.style.transition = '';
                fadeEls.forEach(el => {
                    el.style.opacity = '';
                    el.style.transition = '';
                });
                if (dsPanel) dsPanel.style.transition = '';
            };
            card.addEventListener('transitionend', (ev) => {
                if (ev.target === card && ev.propertyName === 'height') cleanup();
            }, { once: true });
            setTimeout(cleanup, 600);

            localStorage.setItem(SHARED_KEY, 'false');
            syncSibling(false);
        }
    });
}

// Initialise HP card toggle for both characters
document.addEventListener('DOMContentLoaded', () => {
    initHpCardToggle('tab4');
    initHpCardToggle('tab8');
});

/* ==================================================================*/
/* ====================== CURRENCY TRACKER =========================*/
/* ==================================================================*/

function initCurrencyTracker(tabPrefix) {
    const tabEl = document.getElementById(tabPrefix);
    if (!tabEl) return;

    const card = tabEl.querySelector('.cs-currency-card');
    if (!card) return;

    const DRAG_THRESHOLD = 5;
    const STORAGE_KEYS = {
        gold:   `${tabPrefix}_currency_gold`,
        silver: `${tabPrefix}_currency_silver`,
        copper: `${tabPrefix}_currency_copper`,
    };

    // ── Migrate old inventory pouch values (one-time) ──────────────
    if (!localStorage.getItem(`${tabPrefix}_currency_migrated`)) {
        const oldMap = { gold: 'permanentItem_perm1', silver: 'permanentItem_perm2', copper: 'permanentItem_perm3' };
        for (const [currency, oldKey] of Object.entries(oldMap)) {
            const oldVal = localStorage.getItem(oldKey);
            if (oldVal !== null && localStorage.getItem(STORAGE_KEYS[currency]) === null) {
                const parsed = parseInt(oldVal, 10);
                localStorage.setItem(STORAGE_KEYS[currency], String(isNaN(parsed) ? 0 : parsed));
            }
        }
        localStorage.setItem(`${tabPrefix}_currency_migrated`, 'true');
    }

    const pills = card.querySelectorAll('.coin-pill');

    function getVal(currency) {
        return parseInt(localStorage.getItem(STORAGE_KEYS[currency]), 10) || 0;
    }

    function setVal(currency, v) {
        v = Math.max(0, v);
        localStorage.setItem(STORAGE_KEYS[currency], String(v));
        const pill = card.querySelector(`.coin-pill[data-currency="${currency}"]`);
        pill.querySelector('.coin-pill-num').textContent = v;
    }

    function coinCountTo(el, from, to) {
        if (from === to) { el.textContent = to; return; }
        const diff = Math.abs(to - from);
        const duration = Math.min(600, Math.max(200, diff * 15));
        const start = performance.now();
        const delta = to - from;
        function tick(now) {
            const t = Math.min((now - start) / duration, 1);
            const eased = t < 0.5 ? 2 * t * t : (1 - Math.pow(-2 * t + 2, 2) / 2);
            el.textContent = Math.round(from + delta * eased);
            if (t < 1) requestAnimationFrame(tick);
            else el.textContent = to;
        }
        requestAnimationFrame(tick);
    }

    function showDeltaLive(pill, d) {
        const el = pill.querySelector('.coin-delta-popup');
        el.style.animation = 'none';
        el.offsetHeight;
        el.style.animation = '';
        if (d === 0) { el.className = 'coin-delta-popup'; return; }
        el.textContent = (d > 0 ? '+' : '') + d;
        el.className = 'coin-delta-popup coin-delta-live ' + (d > 0 ? 'coin-delta-pos' : 'coin-delta-neg');
    }

    function floatAway(pill) {
        const el = pill.querySelector('.coin-delta-popup');
        if (!el.classList.contains('coin-delta-live')) return;
        const color = el.classList.contains('coin-delta-pos') ? 'coin-delta-pos' : 'coin-delta-neg';
        el.style.animation = 'none';
        el.offsetHeight;
        el.style.animation = '';
        el.className = 'coin-delta-popup coin-delta-floating ' + color;
        el.addEventListener('animationend', () => {
            el.className = 'coin-delta-popup';
        }, { once: true });
    }

    function hideDelta(pill) {
        const el = pill.querySelector('.coin-delta-popup');
        el.style.animation = 'none';
        el.className = 'coin-delta-popup';
    }

    function enterEditMode(pill) {
        if (pill.classList.contains('coin-pill-editing')) return;
        pill.classList.add('coin-pill-editing');
        const inp = pill.querySelector('.coin-pill-input');
        inp.value = '';
        inp.placeholder = '';
        setTimeout(() => inp.focus(), 10);
    }

    function commitEdit(pill) {
        if (!pill.classList.contains('coin-pill-editing')) return;
        const currency = pill.dataset.currency;
        const inp = pill.querySelector('.coin-pill-input');
        const raw = inp.value.trim();
        if (raw !== '') {
            const delta = parseInt(raw, 10);
            if (!isNaN(delta)) {
                const oldVal = getVal(currency);
                setVal(currency, oldVal + delta);
                showDeltaLive(pill, delta);
                requestAnimationFrame(() => floatAway(pill));
            }
        }
        pill.classList.remove('coin-pill-editing');
    }

    // ── Load initial values ────────────────────────────────────────
    pills.forEach(pill => {
        const currency = pill.dataset.currency;
        pill.querySelector('.coin-pill-num').textContent = getVal(currency);
    });

    // ── Wire interactions per pill ─────────────────────────────────
    pills.forEach(pill => {
        const currency = pill.dataset.currency;
        let startX = 0, startVal = 0, targetVal = 0, dragging = false, moved = false;

        pill.addEventListener('pointerdown', (e) => {
            if (pill.classList.contains('coin-pill-editing') || e.target.classList.contains('coin-pill-input')) return;
            startX = e.clientX;
            startVal = getVal(currency);
            targetVal = startVal;
            dragging = true;
            moved = false;
            pill.setPointerCapture(e.pointerId);
        });

        pill.addEventListener('pointermove', (e) => {
            if (!dragging || pill.classList.contains('coin-pill-editing')) return;
            if (!moved && Math.abs(e.clientX - startX) < DRAG_THRESHOLD) return;
            moved = true;
            const diff = Math.round((e.clientX - startX) / 4);
            targetVal = Math.max(0, startVal + diff);
            showDeltaLive(pill, targetVal - startVal);
        });

        pill.addEventListener('pointerup', () => {
            if (!dragging) return;
            dragging = false;
            if (!moved) {
                enterEditMode(pill);
            } else {
                const oldVal = startVal;
                setVal(currency, targetVal);
                const num = pill.querySelector('.coin-pill-num');
                coinCountTo(num, oldVal, targetVal);
                if (targetVal !== startVal) {
                    requestAnimationFrame(() => floatAway(pill));
                }
            }
        });

        pill.addEventListener('pointercancel', () => {
            if (!dragging) return;
            dragging = false;
            hideDelta(pill);
        });

        // Input field handlers
        const inp = pill.querySelector('.coin-pill-input');
        inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); commitEdit(pill); }
            if (e.key === 'Escape') { pill.classList.remove('coin-pill-editing'); }
        });
        inp.addEventListener('blur', () => commitEdit(pill));
        inp.addEventListener('pointerdown', (e) => e.stopPropagation());

        // Scroll wheel
        let scrollTimer;
        pill.addEventListener('wheel', (e) => {
            if (pill.classList.contains('coin-pill-editing')) return;
            e.preventDefault();
            const d = e.deltaY < 0 ? 1 : -1;
            setVal(currency, getVal(currency) + d);
            showDeltaLive(pill, d);
            clearTimeout(scrollTimer);
            scrollTimer = setTimeout(() => floatAway(pill), 300);
        }, { passive: false });
    });
}

document.addEventListener('DOMContentLoaded', () => {
    initCurrencyTracker('tab4');
});
