import { initSplitView } from './layoutMode.js';
import { appManager, actionButtonHandlers } from './appManager.js';
import { blockActionsHandler } from './blockActionsHandler.js';
import { filterManager } from './filterManager.js';
import { blockTypeConfig } from './tagConfig.js';
import { initScrollFades, initDragToScroll } from './appManager.js';
import { initDiceRoller } from './diceRoller.js';
import { evaluateStatExpression, triggerStatRecalculation } from './uiHandlers.js';
import { initLayoutMode, activateCharTab } from './layoutMode.js';
import { registerSwipe } from './swipeGesture.js';
import { getSearchQuery, buildSearchRegex } from './searchQuery.js';
import { initPasteCleaner } from './pasteCleaner.js';

// Clean all pasted content app-wide (strips CSS/HTML, keeps toolbar formatting + links)
initPasteCleaner();

export function repositionAllSliders() {
    requestAnimationFrame(() => {
        document.querySelectorAll('.uch-tab-group').forEach(group => {
            const slider = group.querySelector('.uch-slider');
            const activeBtn = group.querySelector('.tab-button.active, .tab-button.uch-selected');
            if (!slider || !activeBtn) return;
            slider.style.transition = 'none';
            const groupRect = group.getBoundingClientRect();
            const btnRect = activeBtn.getBoundingClientRect();
            slider.style.left = (btnRect.left - groupRect.left) + 'px';
            slider.style.top = (btnRect.top - groupRect.top) + 'px';
            slider.style.width = btnRect.width + 'px';
            slider.style.height = btnRect.height + 'px';
            requestAnimationFrame(() => { slider.style.transition = ''; });
        });
    });
}

const highlightInHTML = (html, query) => {
    const re = buildSearchRegex(query, true);
    if (!re) return html;
    const container = document.createElement('div');
    container.innerHTML = html;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null, false);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
        const parent = node.parentNode;
        let last = 0;
        const frag = document.createDocumentFragment();
        const txt = node.nodeValue;
        txt.replace(re, (match, p1, offset) => {
            if (offset > last) frag.appendChild(document.createTextNode(txt.slice(last, offset)));
            const span = document.createElement('span');
            span.className = 'highlight';
            span.textContent = match;
            frag.appendChild(span);
            last = offset + match.length;
        });
        if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
        if (frag.childNodes.length) parent.replaceChild(frag, node);
    });
    return container.innerHTML;
};

function stripHighlightsFrom(el) {
    el.querySelectorAll('.highlight').forEach(span => span.replaceWith(span.textContent));
    el.normalize();
}

const isInsideEditForm = (el) => {
    return !!el.closest('.inline-editing, .notes-edit-form') ||
           el.isContentEditable ||
           !!el.closest('[contenteditable="true"]') ||
           !!el.querySelector('[contenteditable="true"]');
};

function applyHighlights(tabNumber, query) {
    const sec = document.getElementById(`results_section_${tabNumber}`);
    if (!sec) return;

    // Strip old highlights from elements not currently being edited
    sec.querySelectorAll('.block-title, .block-body, .block-property').forEach(el => {
        if (!isInsideEditForm(el)) stripHighlightsFrom(el);
    });

    if (!query) return;
    sec.querySelectorAll('.block-title').forEach(el => {
        if (!isInsideEditForm(el)) el.innerHTML = highlightInHTML(el.innerHTML, query);
    });
    sec.querySelectorAll('.block-body').forEach(el => {
        if (!isInsideEditForm(el)) el.innerHTML = highlightInHTML(el.innerHTML, query);
    });
    sec.querySelectorAll('.block-property').forEach(el => {
        if (!isInsideEditForm(el)) el.innerHTML = highlightInHTML(el.innerHTML, query);
    });
}

function applyViewerHighlights(query) {
    const viewer  = document.getElementById('session_log_viewer');
    if (!viewer) return;
    const titleEl = viewer.querySelector('.session-viewer-title');
    const bodyEl  = viewer.querySelector('#session_viewer_body');
    if (titleEl?.isContentEditable || bodyEl?.isContentEditable) return;
    if (viewer.querySelector('.session-viewer-edit-btn.active')) return;

    if (titleEl) stripHighlightsFrom(titleEl);
    if (bodyEl) stripHighlightsFrom(bodyEl);

    if (!query) return;
    if (titleEl && titleEl.contentEditable !== 'true') {
        titleEl.innerHTML = highlightInHTML(titleEl.innerHTML, query);
    }
    if (bodyEl && bodyEl.contentEditable !== 'true') {
        bodyEl.innerHTML = highlightInHTML(bodyEl.innerHTML, query);
    }
}

// Re-apply highlights whenever filterManager re-renders blocks
document.addEventListener('blocksRerendered', e => {
    const tabNumber = e.detail.tab.replace('tab', '');
    const query = getSearchQuery();
    applyHighlights(tabNumber, query);
});

document.addEventListener('sessionViewerRendered', () => {
    const query = getSearchQuery();
    if (query) applyViewerHighlights(query);
});

// 📌 Attach event listeners efficiently
const attachEventListeners = () => {
    console.log("Attaching event listeners");

    actionButtonHandlers.attachActionButtonListeners();
    keyboardShortcutsHandler.handleKeyboardShortcuts();

    blockActionsHandler.attachBlockActions();
};

/* ===================================================================*/
/* ========================== MENU BUTTON ============================*/
/* ===================================================================*/

const menuButton = document.getElementById("Menu_button");
const menuOverlay = document.getElementById("menu_overlay");

function closeMenu() {
    document.getElementById('clear-data-confirm')?.remove();
    closePopoverAnimated(menuOverlay, 'active');
    menuButton?.classList.remove("menu-button-open");
}

function openMenu() {
    closeAllUchPopovers('menu');
    menuOverlay.classList.add("active");
    positionPopoverBelow(menuOverlay, menuButton);
    menuButton.classList.add("menu-button-open");
}

if (menuButton && menuOverlay) {
    menuButton.addEventListener("click", (e) => {
        e.stopPropagation();
        if (menuOverlay.classList.contains("active")) {
            closeMenu();
        } else {
            openMenu();
        }
    });

    menuOverlay.addEventListener("click", (e) => e.stopPropagation());
    setupPopoverHover(menuButton, menuOverlay, closeMenu);
}

// Click outside to close menu popover
document.addEventListener("click", (e) => {
    if (menuOverlay?.classList.contains("active") && !e.target.closest("#menu_overlay") && !e.target.closest("#Menu_button")) {
        closeMenu();
    }
});

/* ===================================================================*/
/* ===================== ROLL SHORTCUTS (GLOBAL) =====================*/
/* ===================================================================*/

// Hides/shows every condensed-header roll chip via a body class (CSS in
// base-layout.css). Each block's own "Show rolls when condensed" setting is
// left untouched, so switching this back on restores them exactly as before.
const ROLL_CHIPS_HIDDEN_KEY = 'rollChipsHidden';
const rollChipsToggle = document.getElementById('roll_chips_toggle');
const applyRollChipsHidden = (hidden) => document.body.classList.toggle('roll-chips-hidden', hidden);

const rollChipsHiddenSaved = localStorage.getItem(ROLL_CHIPS_HIDDEN_KEY) === 'true';
applyRollChipsHidden(rollChipsHiddenSaved);

if (rollChipsToggle) {
    rollChipsToggle.checked = !rollChipsHiddenSaved;
    rollChipsToggle.addEventListener('change', () => {
        const hidden = !rollChipsToggle.checked;
        localStorage.setItem(ROLL_CHIPS_HIDDEN_KEY, hidden ? 'true' : 'false');
        applyRollChipsHidden(hidden);
    });
}

/* ===================================================================*/
/* ================ CHAR SHEET OVERLAY (PORTRAIT) ====================*/
/* ===================================================================*/

function openCharOverlay(tabId) {
    const panel = document.getElementById('char-sheet-panel');
    if (!panel) return;
    panel.style.display = '';
    panel.classList.remove('cs-overlay-closing');
    panel.classList.add('cs-overlay-open', 'frosted-glass');

    // Position top edge just below the header
    const header = document.getElementById('header-row');
    if (header) {
        panel.style.top = header.getBoundingClientRect().bottom + 'px';
    }

    activateCharTab(tabId);
}

function closeCharOverlay(animate = true) {
    const panel = document.getElementById('char-sheet-panel');
    if (!panel || !panel.classList.contains('cs-overlay-open')) return;

    document.querySelectorAll('#uch-char-tabs .tab-button').forEach(btn => {
        btn.classList.remove('uch-selected');
    });

    if (animate) {
        if (panel.classList.contains('cs-overlay-closing')) return;
        panel.classList.add('cs-overlay-closing');
        const onEnd = () => {
            panel.classList.remove('cs-overlay-open', 'cs-overlay-closing', 'frosted-glass');
            panel.style.display = '';
            panel.style.top = '';
        };
        panel.addEventListener('animationend', onEnd, { once: true });
        setTimeout(onEnd, 250);
    } else {
        panel.classList.remove('cs-overlay-open', 'cs-overlay-closing', 'frosted-glass');
        panel.style.display = '';
        panel.style.top = '';
    }

    repositionAllSliders();
}

// Click outside to close char overlay
document.addEventListener("click", (e) => {
    const panel = document.getElementById('char-sheet-panel');
    if (panel?.classList.contains('cs-overlay-open') &&
        !e.target.closest('#char-sheet-panel') &&
        !e.target.closest('#uch-char-tabs')) {
        closeCharOverlay();
    }
});

/* ===================================================================*/
/* ================= CENTRAL OVERLAY CANCEL BUTTONS =================*/
/* ===================================================================*/

// All overlays whose cancel/close button simply dismisses the overlay.
// Note: cancel_remove_button/confirm_remove_button and the
// .remove-block-overlay they belong to are legacy — the delete flow now uses
// blockActionsHandler's inline popup (showDeletePopup) instead, so that
// overlay is never shown and isn't included here.
const overlayCloseConfigs = [
    { buttonId: 'close_spell_slot_edit',       overlaySelector: '.spell-slot-edit-overlay' },
    { buttonId: 'cancel_long_rest_button',     overlaySelector: '.long-rest-overlay' },
];

function initOverlayCancelButtons() {
    overlayCloseConfigs.forEach(({ buttonId, overlaySelector }) => {
        const btn = document.getElementById(buttonId);
        if (btn) {
            btn.addEventListener('click', () => {
                document.querySelector(overlaySelector)?.classList.remove('show');
            });
        } else {
            console.warn(`initOverlayCancelButtons: button "${buttonId}" not found.`);
        }
    });
    console.log('✅ Overlay cancel buttons initialised centrally.');
}

/* ===================================================================*/
/* ======================= DICE ROLLER POPOVERS =======================*/
/* ===================================================================*/

const diceMenuButton    = document.getElementById("dice-menu-button");
const diceHistoryButton = document.getElementById("dice-history-button");
const dicePanel         = document.getElementById("dice-panel");
const diceHistoryPanel  = document.getElementById("dice-history-popover");
const diceMenuImg       = diceMenuButton?.querySelector("img");

function positionPopoverBelow(popover, button) {
    const rect = button.getBoundingClientRect();
    const popWidth = popover.offsetWidth || 340;
    let left = rect.left + rect.width / 2 - popWidth / 2;
    if (left + popWidth > window.innerWidth - 10) left = window.innerWidth - popWidth - 10;
    if (left < 10) left = 10;
    popover.style.top = (rect.bottom + 8) + 'px';
    popover.style.left = left + 'px';
}

function positionPopoverAbove(popover, button) {
    const rect = button.getBoundingClientRect();
    const popWidth = popover.offsetWidth || 340;
    let left = rect.left + rect.width / 2 - popWidth / 2;
    if (left + popWidth > window.innerWidth - 10) left = window.innerWidth - popWidth - 10;
    if (left < 10) left = 10;
    // Anchor by bottom edge so the panel grows upward as content is added
    popover.style.top    = 'auto';
    popover.style.bottom = (window.innerHeight - rect.top + 8) + 'px';
    popover.style.left   = left + 'px';
}

/** Animate a popover closed, then remove the open class */
function closePopoverAnimated(el, openClass = 'open') {
    if (!el || !el.classList.contains(openClass) || el.classList.contains('closing')) return;
    el.classList.add('closing');
    el.addEventListener('animationend', () => {
        el.classList.remove(openClass, 'closing', 'popover-above');
    }, { once: true });
    // Fallback if animationend doesn't fire
    setTimeout(() => el.classList.remove(openClass, 'closing', 'popover-above'), 250);
}

/** Close every UCH popover except the named one */
function closeAllUchPopovers(except) {
    const sortPop = document.getElementById('uch-sort-popover');
    const viewPop = document.getElementById('uch-view-popover');
    if (except !== 'sort' && sortPop?.classList.contains('open'))
        closePopoverAnimated(sortPop);
    if (except !== 'view' && viewPop?.classList.contains('open'))
        closePopoverAnimated(viewPop);
    if (except !== 'menu' && menuOverlay?.classList.contains('active')) {
        closePopoverAnimated(menuOverlay, 'active');
        menuButton?.classList.remove('menu-button-open');
    }
    if (except !== 'dice' && dicePanel?.classList.contains('open')) {
        closePopoverAnimated(dicePanel);
        diceMenuButton?.classList.remove('active');
        if (diceMenuImg) diceMenuImg.src = "images/Dice_Button_v2.svg";
    }
    if (except !== 'history' && diceHistoryPanel?.classList.contains('open')) {
        closePopoverAnimated(diceHistoryPanel);
        diceHistoryButton?.classList.remove('active');
    }
    if (except !== 'latest' && except !== 'dice') closeLatestRoll();
    const breakdownPop = document.getElementById('stat-breakdown-popover');
    if (except !== 'breakdown' && breakdownPop?.classList.contains('open'))
        closePopoverAnimated(breakdownPop);
}

/** Hover delay: close popover after mouse leaves both button and popover */
function setupPopoverHover(button, popover, closeFn) {
    let hoverTimer = null;
    const startClose = () => {
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(closeFn, 300);
    };
    const cancelClose = () => clearTimeout(hoverTimer);
    button.addEventListener('mouseleave', startClose);
    button.addEventListener('mouseenter', cancelClose);
    popover.addEventListener('mouseenter', cancelClose);
    popover.addEventListener('mouseleave', startClose);
}

function setDicePanelState(open) {
    if (open) {
        closeAllUchPopovers('dice');
        dicePanel.classList.add("open", "popover-above");
        diceMenuButton.classList.toggle("active", true);
        // Scroll results to bottom now that the panel is visible
        requestAnimationFrame(() => {
            const results = dicePanel.querySelector('.roll-results');
            if (results) results.scrollTop = results.scrollHeight;
        });
    } else {
        closePopoverAnimated(dicePanel);
        diceMenuButton.classList.remove("active");
    }
}

const diceLatestRoll = document.getElementById('dice-latest-roll');
let latestRollTimer = null;

function setDiceHistoryState(open) {
    if (open) {
        closeAllUchPopovers('history');
        closeLatestRoll();
        diceHistoryPanel.classList.add("open", "popover-above");
        diceHistoryButton.classList.toggle("active", true);
        positionPopoverAbove(diceHistoryPanel, diceHistoryButton);
        setTimeout(() => {
            initScrollFades('.roll-results', '--dice-fade-top-opacity', '--dice-fade-bottom-opacity', '_diceFadeHandler');
        }, 100);
    } else {
        closePopoverAnimated(diceHistoryPanel);
        diceHistoryButton.classList.remove("active");
    }
}

// `count` > 1 when one throw produced several results (e.g. Dawn recharges):
// show the last `count` history entries together in a single toast.
function showLatestRoll(count = 1) {
    const entries = [...document.querySelectorAll('#dice-panel .roll-history-entry')].slice(-Math.max(1, count));
    if (!entries.length || !diceLatestRoll) return;

    const item = document.createElement('div');
    item.classList.add('latest-roll-item');
    if (entries.length > 1) item.classList.add('latest-roll-multi');

    entries.forEach(entry => {
        const clone = entry.cloneNode(true);
        clone.classList.remove('new-entry', 'latest-roll');
        clone.style.cssText = 'margin-bottom: 0;';
        item.appendChild(clone);
    });
    diceLatestRoll.appendChild(item);

    // Remove this item when its fade animation completes
    item.addEventListener('animationend', (e) => {
        if (e.animationName === 'latest-roll-item-fade') item.remove();
    });
}

function closeLatestRoll() {
    clearTimeout(latestRollTimer);
    diceLatestRoll?.querySelectorAll('.latest-roll-item').forEach(el => el.remove());
}

if (diceMenuButton && dicePanel) {
    diceMenuButton.addEventListener("click", (e) => {
        e.stopPropagation();
        if (dicePanel.classList.contains("open")) {
            setDicePanelState(false);
        } else {
            setDicePanelState(true);
        }
    });
}

if (diceHistoryButton && diceHistoryPanel) {
    diceHistoryButton.addEventListener("click", (e) => {
        e.stopPropagation();
        closeLatestRoll();
        if (diceHistoryPanel.classList.contains("open")) {
            setDiceHistoryState(false);
        } else {
            setDiceHistoryState(true);
        }
    });
}

// Show latest roll result when any dice are rolled
document.addEventListener("diceRolled", (e) => {
    // If the combined panel is open, the result is already visible there
    if (dicePanel?.classList.contains("open")) return;
    showLatestRoll(e.detail?.count || 1);
});

// Click outside to close dice popovers
document.addEventListener("click", (e) => {
    if (dicePanel?.classList.contains("open") && !e.target.closest("#dice-panel") && !e.target.closest("#dice-menu-button")) {
        setDicePanelState(false);
    }
    if (diceHistoryPanel?.classList.contains("open") && !e.target.closest("#dice-history-popover") && !e.target.closest("#dice-history-button")) {
        setDiceHistoryState(false);
    }
});

// Stop clicks inside popovers from bubbling
dicePanel?.addEventListener("click", (e) => e.stopPropagation());
diceHistoryPanel?.addEventListener("click", (e) => e.stopPropagation());
diceLatestRoll?.addEventListener("click", (e) => e.stopPropagation());

// Hover delay close
if (diceMenuButton && dicePanel) setupPopoverHover(diceMenuButton, dicePanel, () => setDicePanelState(false));

// Hover pause is handled in CSS via .latest-roll-item:hover

initDiceRoller();

/* ===================================================================*/
/* =================== UCH SLIDER FUNCTIONS =========================*/
/* ===================================================================*/

function initUchSlider(group) {
    const slider = document.createElement('div');
    slider.classList.add('uch-slider');
    group.style.position = 'relative';
    group.insertBefore(slider, group.firstChild);

    function moveSlider(btn) {
        const groupRect = group.getBoundingClientRect();
        const btnRect = btn.getBoundingClientRect();
        slider.style.left = (btnRect.left - groupRect.left) + 'px';
        slider.style.top = (btnRect.top - groupRect.top) + 'px';
        slider.style.width = btnRect.width + 'px';
        slider.style.height = btnRect.height + 'px';
    }

    const activeBtn = group.querySelector('.tab-button.active, .tab-button.uch-selected');
    if (activeBtn) {
        slider.style.transition = 'none';
        requestAnimationFrame(() => {
            moveSlider(activeBtn);
            requestAnimationFrame(() => { slider.style.transition = ''; });
        });
    }

    group.addEventListener('click', e => {
        const btn = e.target.closest('.tab-button');
        if (btn) moveSlider(btn);
    });

    new ResizeObserver(() => {
        const active = group.querySelector('.tab-button.active, .tab-button.uch-selected');
        if (!active) return;
        slider.style.transition = 'none';
        moveSlider(active);
        requestAnimationFrame(() => { slider.style.transition = ''; });
    }).observe(group);
}

/* ===================================================================*/
/* ====================== DATA MIGRATION =============================*/
/* ===================================================================*/

function migrateToTab9() {
    if (localStorage.getItem("migration_tab9_done")) return;

    console.log("🔄 Running tab9 migration...");

    const sources = [
        { key: "userBlocks_tab1", blockType: "Magic Item" },
        { key: "userBlocks_tab2", blockType: "Spell" },
        { key: "userBlocks_tab4", blockType: "Hazard" },
        { key: "userBlocks_tab8", blockType: "Crank" },
    ];

    let merged = JSON.parse(localStorage.getItem("userBlocks_tab9") || "[]");

    sources.forEach(({ key, blockType }) => {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        try {
            const blocks = JSON.parse(raw);
            if (!Array.isArray(blocks)) return;
            blocks.forEach(block => { block.blockType = blockType; });
            merged = merged.concat(blocks);
            localStorage.removeItem(key);
            console.log(`✅ Migrated ${blocks.length} blocks from ${key} with type "${blockType}"`);
        } catch (e) {
            console.error(`❌ Failed to migrate ${key}:`, e);
        }
    });

    localStorage.setItem("userBlocks_tab9", JSON.stringify(merged));
    localStorage.setItem("migration_tab9_done", "true");
    console.log(`✅ Tab9 migration complete. ${merged.length} total blocks in tab9.`);
}

function migrateTab5ToTab3() {
    if (localStorage.getItem("migration_tab5_to_tab3_done")) return;

    console.log("🔄 Running tab5 → tab3 migration...");

    const raw = localStorage.getItem("userBlocks_tab5");
    if (raw) {
        try {
            const tab5Blocks = JSON.parse(raw);
            if (Array.isArray(tab5Blocks)) {
                tab5Blocks.forEach(block => {
                    block.blockType = block.blockType || ["Quest"];
                    // Ensure blockType is always an array
                    if (!Array.isArray(block.blockType)) {
                        block.blockType = [block.blockType];
                    }
                });
                const existing = JSON.parse(localStorage.getItem("userBlocks_tab3") || "[]");
                const merged = existing.concat(tab5Blocks);
                localStorage.setItem("userBlocks_tab3", JSON.stringify(merged));
                localStorage.removeItem("userBlocks_tab5");
                console.log(`✅ Migrated ${tab5Blocks.length} blocks from tab5 to tab3 with type "Quest"`);
            }
        } catch (e) {
            console.error("❌ Failed to migrate tab5 blocks:", e);
        }
    }

    localStorage.setItem("migration_tab5_to_tab3_done", "true");
    console.log("✅ Tab5→Tab3 migration complete.");
}

/* ===================================================================*/
/* ============= BLOCK TYPE FILTER BUTTONS (from config) =============*/
/* ===================================================================*/

function migrateTab3Schema() {
    if (localStorage.getItem("migration_tab3_schema_done")) return;

    console.log("🔄 Running tab3 schema migration...");

    const raw = localStorage.getItem("userBlocks_tab3");
    if (raw) {
        try {
            const blocks = JSON.parse(raw);
            if (Array.isArray(blocks)) {
                blocks.forEach(block => {
                    // 1. Normalize blockType to array
                    if (!Array.isArray(block.blockType)) {
                        block.blockType = block.blockType ? [block.blockType] : [];
                    }

                    // 2. Rename "Other" → "Notes"
                    block.blockType = block.blockType.map(t => t === "Other" ? "Notes" : t);

                    // 3. Add location field on every tab3 block (null = no location)
                    if (!('location' in block)) {
                        block.location = null;
                    }

                    // 4. Quest-specific fields
                    if (block.blockType.includes("Quest")) {
                        if (!('status' in block)) {
                            block.status = "active";
                        }
                        if (!('objectives' in block)) {
                            const parsed = parseObjectivesFromText(block.text);
                            block.objectives   = parsed.objectives;
                            block.text         = parsed.remainingText;
                        }
                    }
                });

                localStorage.setItem("userBlocks_tab3", JSON.stringify(blocks));
                console.log(`✅ Migrated ${blocks.length} tab3 blocks (rename, location, quest fields)`);
            }
        } catch (e) {
            console.error("❌ Failed to migrate tab3 schema:", e);
        }
    }

    localStorage.setItem("migration_tab3_schema_done", "true");
    console.log("✅ Tab3 schema migration complete.");
}

function parseObjectivesFromText(text) {
    if (!text || typeof text !== "string") {
        return { objectives: [], remainingText: text || "" };
    }

    const tmp = document.createElement("div");
    tmp.innerHTML = text;

    const objectives = [];
    tmp.querySelectorAll("ul, ol").forEach(list => {
        list.querySelectorAll("li").forEach(li => {
            const itemText = (li.textContent || "").trim();
            if (itemText) objectives.push({ text: itemText, done: false });
        });
        list.remove();
    });

    return {
        objectives,
        remainingText: tmp.innerHTML.trim()
    };
}

// Populate the block-type-tags filter divs in each tab's filter panel
// and wire up their click handlers — driven entirely by blockTypeConfig.
function initBlockTypeFilterButtons() {
    Object.entries(blockTypeConfig).forEach(([tabId, config]) => {
        const tabNum = tabId.replace("tab", "");
        const container = document.getElementById(`character_type_tags_${tabNum}`);
        if (!container) return;
        container.innerHTML = config.types.map(type =>
            `<button class="tag-button tag-button--compact ${config.className} text-body" data-tag="${type}">${type}</button>`
        ).join("");
        // filterManager.handleTagClick handles all interaction including shift+click
    });
}

/* ===================================================================*/
/* ========================= DOM CONTENT LOADED ======================*/
/* ===================================================================*/

document.addEventListener("DOMContentLoaded", () => {

    const CHAR_TABS  = new Set(['tab4', 'tab8']);
    const charPanel  = document.getElementById('char-sheet-panel');
    const tabsContent = document.getElementById('right-panel');

    // Restore filter section visibility for each tab
    [4, 6, 7, 8, 9].forEach(num => {
        const tabId = `tab${num}`;
        const saved = localStorage.getItem(`filterVisible_${tabId}`);
        if (saved === "false") {
            const tab = document.getElementById(tabId);
            if (!tab) return;
            const wrapper = tab.querySelector('.filter-section-wrapper');
            if (!wrapper) return;
            wrapper.classList.add('filter-panel-closed');
        }
    });

    // Init UCH sliders (green glow behind active tab)
    document.querySelectorAll('.uch-tab-group').forEach(group => initUchSlider(group));

    const tabButtons = document.querySelectorAll(".tab-button");
    const tabContents = document.querySelectorAll(".tab-content");

    const storedActiveTab = localStorage.getItem("activeTab");
    const validTabs = ["tab3", "tab4", "tab6", "tab7", "tab8", "tab9"];
    const defaultActiveTab = tabContents.length > 0 ? tabContents[0].id : null;
    let activeTabId = (storedActiveTab && validTabs.includes(storedActiveTab))
        ? storedActiveTab
        : defaultActiveTab;

    // Hide all tab contents initially
    tabContents.forEach(content => {
        content.classList.remove("active");
        content.style.display = "none";
    });

    if (activeTabId) {
        const inLandscapeOnLoad = document.body.classList.contains('landscape-mode');

        if (!inLandscapeOnLoad && CHAR_TABS.has(activeTabId)) {
            // Portrait with a char tab stored: show a list tab instead (don't auto-open overlay)
            activeTabId = 'tab9';
            const fallbackContent = document.getElementById(activeTabId);
            if (fallbackContent) {
                fallbackContent.classList.add("active");
                fallbackContent.style.display = "flex";
            }
            if (charPanel)   { charPanel.style.display = 'none'; }
            if (tabsContent) { tabsContent.style.display = 'flex'; }
            localStorage.setItem("activeTab", activeTabId);
        } else {
            const activeContent = document.getElementById(activeTabId);
            if (activeContent) {
                activeContent.classList.add("active");
                activeContent.style.display = "flex";
            }

            // Panel routing — set correct display values before reveal
            if (CHAR_TABS.has(activeTabId)) {
                if (charPanel)   { charPanel.style.display = 'flex'; }
                if (tabsContent) { tabsContent.style.display = 'none'; }
            } else {
                if (charPanel)   { charPanel.style.display = 'none'; }
                if (tabsContent) { tabsContent.style.display = 'flex'; }
            }
        }
    }

    // Set initial active state on UCH buttons
    const inLandscapeInit = document.body.classList.contains('landscape-mode');
    tabButtons.forEach(button => {
        if (inLandscapeInit) {
            const activeCharTab = localStorage.getItem('activeCharTab') || 'tab4';
            const activeListTab = localStorage.getItem('activeTab') || 'tab9';
            if (CHAR_TABS.has(button.dataset.tab)) {
                button.classList.toggle('uch-selected', button.dataset.tab === activeCharTab);
                button.classList.remove('active');
            } else {
                button.classList.toggle('active', button.dataset.tab === activeListTab);
                button.classList.remove('uch-selected');
            }
        } else {
            button.classList.toggle('active', button.dataset.tab === activeTabId);
        }
    });

    // ── UCH tab click handler ──────────────────────────────────────────────
    tabButtons.forEach(button => {
        button.addEventListener("click", (event) => {
            const targetTab     = event.currentTarget.dataset.tab;
            const targetContent = document.getElementById(targetTab);
            if (!targetTab) return;

            const inLandscape = document.body.classList.contains('landscape-mode');
            const isCharTab   = CHAR_TABS.has(targetTab);

            if (inLandscape) {
                if (isCharTab) {
                    document.querySelectorAll('#uch-char-tabs .tab-button').forEach(btn => {
                        btn.classList.remove('active', 'uch-selected');
                    });
                    event.currentTarget.classList.add('uch-selected');
                    activateCharTab(targetTab);
                } else {
                    document.querySelectorAll('#uch-list-tabs .tab-button').forEach(btn => {
                        btn.classList.remove('active');
                    });
                    event.currentTarget.classList.add('active');

                    tabContents.forEach(content => {
                        if (CHAR_TABS.has(content.id)) return;
                        content.classList.remove("active");
                        content.style.display = "none";
                    });
                    if (targetContent) {
                        targetContent.classList.add("active");
                        targetContent.style.display = "flex";
                    }
                    localStorage.setItem("activeTab", targetTab);
                }
            } else {
                // Portrait: list tabs are full screen, char tabs open as overlay
                if (isCharTab) {
                    if (charPanel.classList.contains('cs-overlay-open')) {
                        // Overlay already open
                        const currentCharTab = localStorage.getItem('activeCharTab') || 'tab4';
                        if (currentCharTab === targetTab) {
                            // Same char tab — close overlay
                            closeCharOverlay();
                        } else {
                            // Different char tab — switch within overlay
                            document.querySelectorAll('#uch-char-tabs .tab-button').forEach(btn => {
                                btn.classList.remove('uch-selected');
                            });
                            event.currentTarget.classList.add('uch-selected');
                            activateCharTab(targetTab);
                        }
                    } else {
                        // Open overlay
                        document.querySelectorAll('#uch-char-tabs .tab-button').forEach(btn => {
                            btn.classList.remove('uch-selected');
                        });
                        event.currentTarget.classList.add('uch-selected');
                        openCharOverlay(targetTab);
                    }
                    repositionAllSliders();
                    return;
                }

                // List tab clicked — close overlay if open, switch list content
                closeCharOverlay(false);

                tabButtons.forEach(btn => {
                    if (!CHAR_TABS.has(btn.dataset.tab)) btn.classList.remove("active");
                });
                event.currentTarget.classList.add("active");

                tabContents.forEach(content => {
                    if (CHAR_TABS.has(content.id)) return;
                    content.classList.remove("active");
                    content.style.display = "none";
                });
                if (targetContent) {
                    targetContent.classList.add("active");
                    targetContent.style.display = "flex";
                }

                if (tabsContent) { tabsContent.style.display = 'flex'; }

                localStorage.setItem("activeTab", targetTab);
            }

            appManager.updateTags();
            actionButtonHandlers.attachActionButtonListeners();

            const tabSuffix = targetTab.replace("tab", "");
            filterManager.applyFilters(tabSuffix);
            appManager.updateViewToggleDropdown(tabSuffix);
            if (targetContent) {
                setTimeout(() => {
                    const cs = window.getComputedStyle(targetContent);
                    if (cs.display === "none") targetContent.style.display = "flex";
                }, 100);
            }
        });
    });

    // ── UCH universal search bar ────────────────────────────────────────────
    const uchSearch = document.getElementById('uch-search');
    const uchSearchClear = document.getElementById('uch-search-clear');
    if (uchSearch) {
        uchSearch.addEventListener('input', () => {
            const activeTab = appManager.getActiveTab();
            const tabSuffix = activeTab.replace('tab', '');
            filterManager.applyFilters(tabSuffix);
            applyHighlights(tabSuffix, getSearchQuery());
            uchSearch.classList.toggle('has-value', uchSearch.value.trim().length > 0);
        });
        uchSearch.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                uchSearch.value = '';
                uchSearch.classList.remove('has-value');
                const activeTab = appManager.getActiveTab();
                const tabSuffix = activeTab.replace('tab', '');
                filterManager.applyFilters(tabSuffix);
                applyHighlights(tabSuffix, '');
                uchSearch.blur();
            }
        });
    }
    if (uchSearchClear) {
        uchSearchClear.addEventListener('click', () => {
            uchSearch.value = '';
            uchSearch.classList.remove('has-value');
            const activeTab = appManager.getActiveTab();
            const tabSuffix = activeTab.replace('tab', '');
            filterManager.applyFilters(tabSuffix);
            applyHighlights(tabSuffix, '');
            uchSearch.focus();
        });
    }

    // ── UCH universal add button ─────────────────────────────────────────────
    const uchAddBtn = document.getElementById('uch-add-button');
    if (uchAddBtn) {
        uchAddBtn.addEventListener('click', () => {
            const activeTab = appManager.getActiveTab();
            if (activeTab === 'tab9') {
                appManager.startInlineAdd();
            } else if (activeTab === 'tab3') {
                appManager.startNotesAdd();
            } else if (activeTab === 'tab6') {
                appManager.startInventoryAdd();
            } else if (activeTab === 'tab7') {
                document.getElementById('add_block_button_7')?.click();
            }
        });
    }

    // ── UCH sort button (popover dropdown) ───────────────────────────────────
    const uchSortBtn = document.getElementById('uch-sort-button');
    if (uchSortBtn) {
        const sortPopover = document.createElement('div');
        sortPopover.className = 'uch-dropdown-popover';
        sortPopover.id = 'uch-sort-popover';
        sortPopover.innerHTML = `
            <button class="sort-item text-md" data-sort="newest">Newest</button>
            <button class="sort-item text-md" data-sort="oldest">Oldest</button>
            <button class="sort-item text-md" data-sort="alpha">A–Z</button>
            <button class="sort-item text-md" data-sort="unalpha">Z–A</button>
        `;
        document.body.appendChild(sortPopover);

        const closeSortPopover = () => closePopoverAnimated(sortPopover);

        uchSortBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (sortPopover.classList.contains('open')) {
                closeSortPopover();
            } else {
                closeAllUchPopovers('sort');
                sortPopover.classList.add('open');
                positionPopoverBelow(sortPopover, uchSortBtn);
            }
        });

        sortPopover.addEventListener('click', (e) => {
            const item = e.target.closest('.sort-item');
            if (!item) return;
            e.stopPropagation();
            const mode = item.dataset.sort;
            const activeTab = appManager.getActiveTab();
            localStorage.setItem(`activeSortOrder_${activeTab}`, mode);
            sortPopover.querySelectorAll('.sort-item').forEach(i => i.classList.toggle('selected', i === item));
            closeSortPopover();
            const tabSuffix = activeTab.replace('tab', '');
            filterManager.applyFilters(tabSuffix);
        });

        document.addEventListener('click', () => { if (sortPopover.classList.contains('open')) closeSortPopover(); });
        sortPopover.addEventListener('click', (e) => e.stopPropagation());
        setupPopoverHover(uchSortBtn, sortPopover, closeSortPopover);
    }

    // ── UCH viewstate button (popover dropdown) ──────────────────────────────
    const uchViewBtn = document.getElementById('uch-view-button');
    if (uchViewBtn) {
        const viewPopover = document.createElement('div');
        viewPopover.className = 'uch-dropdown-popover';
        viewPopover.id = 'uch-view-popover';
        viewPopover.innerHTML = `
            <button class="view-toggle-item text-md" data-state="expanded">Expand all</button>
            <button class="view-toggle-item text-md" data-state="condensed">Condense all</button>
            <button class="view-toggle-item text-md" data-state="minimized">Minimize all</button>
        `;
        document.body.appendChild(viewPopover);

        const closeViewPopover = () => closePopoverAnimated(viewPopover);

        uchViewBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (viewPopover.classList.contains('open')) {
                closeViewPopover();
            } else {
                closeAllUchPopovers('view');
                viewPopover.classList.add('open');
                positionPopoverBelow(viewPopover, uchViewBtn);
            }
        });

        viewPopover.addEventListener('click', (e) => {
            const item = e.target.closest('.view-toggle-item');
            if (!item) return;
            e.stopPropagation();
            const state = item.dataset.state;
            appManager.updateBlocksViewState(state);
            closeViewPopover();
        });

        document.addEventListener('click', () => { if (viewPopover.classList.contains('open')) closeViewPopover(); });
        viewPopover.addEventListener('click', (e) => e.stopPropagation());
        setupPopoverHover(uchViewBtn, viewPopover, closeViewPopover);
    }

    // ── UCH pins button (Feats & Magic only) ─────────────────────────────────
    // Toggles pinned blocks between the pinned zone at the top and the normal
    // list. Pins themselves are never changed. The state lives in appManager
    // memory only, so it's always off after a load or refresh.
    localStorage.removeItem('tab9_pinsHidden');   // clear the key used by an earlier version
    const uchPinsBtn = document.getElementById('uch-pins-button');
    if (uchPinsBtn) {
        const pinsTooltip = uchPinsBtn.querySelector('.uch-tooltip');
        const tab9Btn     = document.querySelector('.tab-button[data-tab="tab9"]');

        const syncPinsButton = () => {
            const hidden = appManager.getPinsHidden();
            uchPinsBtn.classList.toggle('pins-hidden', hidden);
            if (pinsTooltip) pinsTooltip.textContent = hidden ? 'Show Pins' : 'Hide Pins';
            // Dims every block's pin icon and makes it unclickable (buttons.css)
            document.getElementById('tab9')?.classList.toggle('pins-hidden-mode', hidden);
            // Only Feats & Magic has pins, so only show the button there.
            // .pins-collapsed animates its width, sliding Sort / View along.
            uchPinsBtn.classList.toggle('pins-collapsed', !tab9Btn?.classList.contains('active'));
        };

        uchPinsBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            appManager.setPinsHidden(!appManager.getPinsHidden());
            syncPinsButton();
            appManager.animateNextBlockMove();   // slide blocks between zones
            filterManager.applyFilters('9');
        });

        // Show / hide the button as the active list tab changes
        if (tab9Btn) new MutationObserver(syncPinsButton).observe(tab9Btn, { attributes: true, attributeFilter: ['class'] });

        // Set the starting state without animating, then turn animation on
        syncPinsButton();
        requestAnimationFrame(() => requestAnimationFrame(() => uchPinsBtn.classList.add('pins-animate')));
    }

    appManager.renderBlocks(activeTabId);
});

// 📌 Make character sheet editable fields more user friendly
document.querySelectorAll("#tab4 .editable, #tab8 .editable").forEach(field => {
    field.addEventListener("focus", function () {
        if (this.dataset.rawExpression !== undefined) {
            this.textContent = this.dataset.rawExpression;
            this.dataset.initialValue = this.dataset.rawExpression;
        } else {
            this.dataset.initialValue = this.textContent;
        }
        const range = document.createRange();
        range.selectNodeContents(this);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        this.style.opacity = "1";
    });

    field.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
            e.preventDefault();
            this.blur();
            window.getSelection().removeAllRanges();
        } else if (e.key === "Escape") {
            e.preventDefault();
            if (this.dataset.initialValue !== undefined) {
                this.textContent = this.dataset.initialValue;
            }
            this.blur();
            window.getSelection().removeAllRanges();
        }
    });
});
    
// Clear filters and reset results for the specific tab
const clearFilters = (event) => {
    const tabNumber = event.currentTarget.id.split("_").pop();
    // Also clear block-type button selections (these live only in the DOM)
    document.getElementById(`character_type_tags_${tabNumber}`)
        ?.querySelectorAll('.tag-button.selected')
        .forEach(b => b.classList.remove('selected'));
    const searchInput = document.getElementById(`search_input_${tabNumber}`);
    if (searchInput) searchInput.value = '';
    filterManager.clearSelectedTags(`tab${tabNumber}`);
    filterManager.applyFilters(tabNumber);
};

document.querySelectorAll(".clear_filters_button").forEach(button => {
    button.addEventListener("click", clearFilters);
});

// Toggle group open/closed.
// On collapse: read selected tags from the body and build chips dynamically.
// On expand: remove any existing chips.
document.addEventListener("click", (e) => {
    // Only toggle when clicking the header row (filter) or pill (overlay)
    const trigger = e.target.closest(".tag-accordion-header, .tag-accordion-pill");
    if (!trigger) return;
    if (e.target.closest(".tag-button")) return;

    const group = trigger.closest(".tag-accordion-group");
    if (!group) return;

    const wasOpen = group.classList.contains("open");
    group.classList.toggle("open");

    // Edit-form groups have no .tag-accordion-chips container, so their chips
    // sit directly inside the group. Clear them on every open/close so they
    // don't pile up (collapse rebuilds them below).
    if (!group.querySelector(".tag-accordion-chips")) {
        group.querySelectorAll(":scope > .tag-button").forEach(c => c.remove());
    }

    const container = group.closest('[id^="dynamic_tags_section"]')
        || group.closest('[id^="split-tags"]');
    if (container) {
        let tabId = null;
        if (container.id.startsWith('dynamic_tags_section_')) {
            tabId = `tab${container.id.replace('dynamic_tags_section_', '')}`;
        } else if (container.id.startsWith('split-tags-')) {
            const parts = container.id.split('-');
            tabId = `tab${parts[parts.length - 1]}`;
        }
        if (tabId) {
            const openCats = [...container.querySelectorAll('.tag-accordion-group.open')]
                .map(g => g.dataset.category);
            localStorage.setItem(`accordionOpen_${tabId}`, JSON.stringify(openCats));
        }
    }

    if (wasOpen) {
        // Just collapsed — clear stale chips and rebuild for current selected state
        const chipsContainer = group.querySelector(".tag-accordion-chips");
        if (chipsContainer) chipsContainer.innerHTML = "";

        const body = group.querySelector(".tag-accordion-body");
        if (!body) return;
        const tagClass = [...group.classList]
            .find(c => c !== "tag-accordion-group" && c !== "open") || "";
        const target = chipsContainer || group;
        body.querySelectorAll(".tag-button.selected, .tag-button.selected-or").forEach(btn => {
            const chip = document.createElement("button");
            chip.classList.add("tag-button", "tag-button--compact", "selected");
            if (tagClass) chip.classList.add(tagClass);
            if (btn.classList.contains("selected-or")) { chip.classList.remove("selected"); chip.classList.add("selected-or"); }
            chip.dataset.tag = btn.dataset.tag;
            chip.textContent = btn.dataset.tag;
            target.appendChild(chip);
            const naturalWidth = chip.offsetWidth;
            chip.style.maxWidth = '0px';
            chip.style.overflow = 'hidden';
            chip.style.opacity = '0';
            chip.style.padding = '2px 0';
            void chip.offsetHeight;
            chip.style.transition = 'max-width 0.2s ease, opacity 0.18s ease 0.04s, padding 0.2s ease';
            chip.style.maxWidth = naturalWidth + 'px';
            chip.style.opacity = '1';
            chip.style.padding = '';
            setTimeout(() => chip.removeAttribute('style'), 250);
        });
    }
    // When opening: chips stay in DOM, CSS hides them via visibility:hidden
});

// Chip click — deselect the tag without opening the group.
// Runs in capture phase so it intercepts before any tag-button handler fires.
document.addEventListener("click", (e) => {
    const chip = e.target.closest(".tag-accordion-chips .tag-button, .tag-accordion-group > .tag-button");
    if (!chip) return;
    e.stopPropagation();
    const group = chip.closest(".tag-accordion-group");
    if (!group) return;
    const tag = chip.dataset.tag;
    const bodyBtn = group.querySelector(`.tag-accordion-body .tag-button[data-tag="${tag}"]`);
    if (bodyBtn) {
        chip.style.opacity = '0';
        chip.style.pointerEvents = 'none';
        bodyBtn.click(); // triggers applyFilters → _applySelectionClasses which rebuilds chips
        // Edit-form chips aren't rebuilt by the filter, so remove this one directly
        if (!chip.closest(".tag-accordion-chips")) chip.remove();
    }
}, true);

/* ==================================================================*/
/* ======================= KEYBOARD SHORTCUTS =======================*/
/* ==================================================================*/
const keyboardShortcutsHandler = (() => {
    const handleKeyboardShortcuts = () => {
        document.addEventListener("keydown", (event) => {
            const spellSlotEditOverlay   = document.querySelector(".spell-slot-edit-overlay");
            const saveSpellSlotButton    = document.getElementById("save_spell_slot_changes");
            const cancelSpellSlotButton  = document.getElementById("close_spell_slot_edit");
            const removeBlockOverlay     = document.querySelector(".remove-block-overlay");
            const cancelRemoveButton     = document.getElementById("cancel_remove_button");
            const confirmRemoveButton    = document.getElementById("confirm_remove_button");
            const menuOverlay            = document.getElementById("menu_overlay");
            const menuButton             = document.getElementById("Menu_button");

            if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;

            const clearDataConfirm = document.getElementById('clear-data-confirm');
            if (clearDataConfirm && event.key === "Escape") {
                clearDataConfirm.classList.remove('visible');
                setTimeout(() => clearDataConfirm.remove(), 200);
                return;
            }

            if (spellSlotEditOverlay?.classList.contains("show")) {
                if (event.key === "Enter" && saveSpellSlotButton) {
                    saveSpellSlotButton.click();
                } else if (event.key === "Escape" && cancelSpellSlotButton) {
                    cancelSpellSlotButton.click();
                }
            }

            if (removeBlockOverlay?.classList.contains("show")) {
                if (event.key === "Enter" && confirmRemoveButton) {
                    event.preventDefault();
                    confirmRemoveButton.click();
                } else if (event.key === "Escape" && cancelRemoveButton) {
                    cancelRemoveButton.click();
                }
            }

            if (event.key === "Escape" && menuOverlay?.classList.contains("active")) {
                menuOverlay.classList.remove("active");
                menuButton?.classList.remove("menu-button-open");
            }

            if (event.key === "Escape" && document.getElementById('char-sheet-panel')?.classList.contains('cs-overlay-open')) {
                closeCharOverlay();
            }            
        });

        console.log("Keyboard shortcuts attached.");
    };

    return { handleKeyboardShortcuts };
})();

/* ==================================================================*/
/* ============================== FIN ================================*/
/* ===================================================================*/


window.onload = async () => {
    console.log("🔄 Window Loaded - Initializing App");

    initLayoutMode();

    initDragToScroll();

    // Run migrations before anything else
    migrateToTab9();
    migrateTab5ToTab3();
    migrateTab3Schema();

    initOverlayCancelButtons();

    attachEventListeners();
    blockActionsHandler.attachBlockActions();

    initBlockTypeFilterButtons();

    filterManager.registerRenderer(
        (tab, blocks, skipTagUpdate) => appManager.renderBlocks(tab, blocks, skipTagUpdate),
        ()            => appManager.updateTags(),
        (tab)         => appManager.getBlocks(tab)
    );
    filterManager.applyFilters(appManager.getActiveTab().replace('tab', ''));
    actionButtonHandlers.attachActionButtonListeners();

// ── Stat Breakdown Popover System ─────────────────────────────────────
    function initStatBreakdownPopovers() {
        const breakdownKeys = new Set([
            'tab4_ac', 'tab4_initiative', 'tab4_prof', 'tab4_speed',
            'tab4_spell_save', 'tab4_spell_attack',
            'tab4_str_score', 'tab4_dex_score', 'tab4_con_score',
            'tab4_int_score', 'tab4_wis_score', 'tab4_cha_score',
            'tab8_ac', 'tab8_initiative', 'tab8_prof', 'tab8_speed',
            'tab8_spell_save', 'tab8_spell_attack',
            'tab8_str_score', 'tab8_dex_score', 'tab8_con_score',
            'tab8_int_score', 'tab8_wis_score', 'tab8_cha_score'
        ]);

        const signPrefixKeys = new Set([
            'tab4_initiative', 'tab4_prof', 'tab4_spell_attack',
            'tab8_initiative', 'tab8_prof', 'tab8_spell_attack'
        ]);

        const xSvg = '<svg viewBox="0 0 24 24" style="width:100%;height:100%" stroke="currentColor" fill="none" stroke-width="2"><path d="M6 6l12 12M6 18L18 6"/></svg>';
        const plusSvg = '<svg viewBox="0 0 24 24" style="width:10px;height:10px" stroke="currentColor" fill="none" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';

        // Create the single shared popover element
        const popover = document.createElement('div');
        popover.className = 'stat-breakdown-popover frosted-glass';
        popover.id = 'stat-breakdown-popover';
        popover.innerHTML = `
            <div class="sb-rows"></div>
            <div class="sb-add text-body-sm">${plusSvg} Add</div>
        `;
        document.body.appendChild(popover);

        const sbRows = popover.querySelector('.sb-rows');
        const sbAdd = popover.querySelector('.sb-add');

        let activeKey = null;
        let activeEl = null;

        function getBreakdownData(key) {
            try {
                return JSON.parse(localStorage.getItem(key + '_breakdown')) || [];
            } catch { return []; }
        }

        function saveBreakdownData(key, rows) {
            localStorage.setItem(key + '_breakdown', JSON.stringify(rows));
        }

        function computeSum(rows) {
            return rows.reduce((sum, r) => {
                const n = parseFloat(r.val);
                return sum + (isNaN(n) ? 0 : n);
            }, 0);
        }

        function collectCurrentRows() {
            const rows = [];
            sbRows.querySelectorAll('.sb-row').forEach(row => {
                rows.push({
                    val: row.querySelector('.sb-row-val').value,
                    desc: row.querySelector('.sb-row-desc').value
                });
            });
            return rows;
        }

        function updateStatDisplay() {
            if (!activeEl || !activeKey) return;
            const rows = collectCurrentRows();
            const hasValues = rows.some(r => r.val.trim() !== '');
            if (!hasValues) return;

            const sum = computeSum(rows);
            const rawValue = String(sum);

            localStorage.setItem(activeKey, rawValue);

            if (signPrefixKeys.has(activeKey) && sum >= 0) {
                activeEl.textContent = '+' + rawValue;
            } else {
                activeEl.textContent = rawValue;
            }

            activeEl.style.opacity = '1';
            triggerStatRecalculation(activeKey);
            // Lets exhaustion re-apply its reduced speed after a breakdown edit
            document.dispatchEvent(new CustomEvent('statDisplayUpdated', { detail: { key: activeKey } }));
        }

        function applyRowColor(valInput) {
            const n = parseFloat(valInput.value);
            valInput.classList.remove('positive', 'negative');
            if (!isNaN(n)) {
                valInput.classList.add(n < 0 ? 'negative' : 'positive');
            }
        }

        function createRow(val = '', desc = '') {
            const row = document.createElement('div');
            row.className = 'sb-row';

            const valInput = document.createElement('input');
            valInput.className = 'sb-row-val text-body';
            valInput.value = val;
            valInput.placeholder = '±0';
            valInput.inputMode = 'numeric';

            const descInput = document.createElement('input');
            descInput.className = 'sb-row-desc text-body-sm';
            descInput.value = desc;
            descInput.placeholder = 'Source...';

            const del = document.createElement('span');
            del.className = 'sb-row-del';
            del.innerHTML = xSvg;

            row.appendChild(valInput);
            row.appendChild(descInput);
            row.appendChild(del);

            applyRowColor(valInput);

            del.addEventListener('click', (e) => {
                e.stopPropagation();
                row.remove();
                saveAndUpdate();
            });

            valInput.addEventListener('input', () => {
                applyRowColor(valInput);
                saveAndUpdate();
            });
            descInput.addEventListener('input', saveAndUpdate);

            return row;
        }

        function saveAndUpdate() {
            if (!activeKey) return;
            const rows = collectCurrentRows();
            const nonEmpty = rows.filter(r => r.val.trim() !== '' || r.desc.trim() !== '');
            if (nonEmpty.length > 0) {
                saveBreakdownData(activeKey, rows);
            } else {
                localStorage.removeItem(activeKey + '_breakdown');
            }
            updateStatDisplay();
        }

        function openPopover(el, key) {
            closeAllUchPopovers('breakdown');

            activeKey = key;
            activeEl = el;

            const data = getBreakdownData(key);
            sbRows.innerHTML = '';
            if (data.length === 0) {
                sbRows.appendChild(createRow());
            } else {
                data.forEach(r => sbRows.appendChild(createRow(r.val, r.desc)));
            }

            popover.classList.add('open');
            positionPopoverBelow(popover, el);
        }

        function closeBreakdownPopover() {
            if (!popover.classList.contains('open')) return;
            if (activeKey) {
                const rows = collectCurrentRows();
                const nonEmpty = rows.filter(r => r.val.trim() !== '' || r.desc.trim() !== '');
                if (nonEmpty.length > 0) {
                    saveBreakdownData(activeKey, nonEmpty);
                    updateStatDisplay();
                } else {
                    localStorage.removeItem(activeKey + '_breakdown');
                }
            }
            closePopoverAnimated(popover);
            activeKey = null;
            activeEl = null;
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && popover.classList.contains('open')) closeBreakdownPopover();
        });

        sbAdd.addEventListener('click', (e) => {
            e.stopPropagation();
            const newRow = createRow();
            sbRows.appendChild(newRow);
            newRow.querySelector('.sb-row-val').focus();
        });

        popover.addEventListener('click', (e) => e.stopPropagation());

        document.addEventListener('click', () => {
            if (popover.classList.contains('open')) closeBreakdownPopover();
        });

        // Setup each breakdown-enabled stat element
        document.querySelectorAll('#tab4 .editable, #tab8 .editable').forEach(el => {
            const key = el.getAttribute('data-storage-key');
            if (!key || !breakdownKeys.has(key)) return;

            el.removeAttribute('contenteditable');
            el.style.cursor = 'pointer';

            el.addEventListener('mousedown', (e) => e.preventDefault());

            el.addEventListener('click', (e) => {
                e.stopPropagation();
                if (popover.classList.contains('open') && activeKey === key) {
                    closeBreakdownPopover();
                } else {
                    openPopover(el, key);
                }
            });

            // If breakdown data exists, override display with computed sum
            const data = getBreakdownData(key);
            if (data.length > 0) {
                const sum = computeSum(data);
                localStorage.setItem(key, String(sum));
                if (signPrefixKeys.has(key) && sum >= 0) {
                    el.textContent = '+' + String(sum);
                } else {
                    el.textContent = String(sum);
                }
                el.style.opacity = '1';
            }
        });
    }

    function initializeEditableFields(tabId) {
        const container = document.getElementById(tabId);
        if (!container) return;

        const signPrefixKeys = new Set([
            'tab4_initiative', 'tab4_prof', 'tab4_spell_attack'
        ]);

        function applySignPrefix(el, key, defaultValue) {
            if (!signPrefixKeys.has(key)) return;
            const text = el.textContent.trim();
            if (text === defaultValue) return;
            const num = parseFloat(text);
            if (!isNaN(num) && num >= 0 && !text.startsWith('+')) {
                el.textContent = '+' + text;
            }
        }

        container.querySelectorAll('.editable').forEach(el => {
            const key = el.getAttribute('data-storage-key');
            if (key) {
                const defaultValue = el.closest('.descriptor-grid') ? "XX" : "00";
                let savedValue = localStorage.getItem(key);
                if (savedValue !== null && savedValue !== "") {
                    el.dataset.rawExpression = savedValue;
                    const evaluated = evaluateStatExpression(savedValue);
                    el.textContent = evaluated !== null ? String(evaluated) : savedValue;
                    applySignPrefix(el, key, defaultValue);
                    el.style.opacity = (savedValue === defaultValue) ? "0.5" : "1";
                } else {
                    el.textContent = defaultValue;
                    el.dataset.rawExpression = defaultValue;
                    el.style.opacity = "0.5";
                    localStorage.setItem(key, defaultValue);
                }
                el.addEventListener('blur', () => {
                    let newValue = el.textContent.trim();
                    if (newValue === "") {
                        newValue = defaultValue;
                        el.textContent = newValue;
                        el.style.opacity = "0.5";
                        el.dataset.rawExpression = newValue;
                    } else {
                        el.dataset.rawExpression = newValue;
                        const evaluated = evaluateStatExpression(newValue);
                        if (evaluated !== null) el.textContent = String(evaluated);
                        applySignPrefix(el, key, defaultValue);
                        el.style.opacity = (newValue === defaultValue) ? "0.5" : "1";
                    }
                    localStorage.setItem(key, newValue);
                });
            }
        });
    }

    function initializeToggleCircles(tabId) {
        const container = document.getElementById(tabId);
        if (!container) return;
        
        container.querySelectorAll('.toggle-circle').forEach((circle, index) => {
            const key = circle.getAttribute('data-storage-key') || `${tabId}_toggle_${index}`;
            if (localStorage.getItem(key) === null) {
                localStorage.setItem(key, 'false');
            }
            const isFilled = localStorage.getItem(key) === 'true';
            circle.classList.add(isFilled ? 'filled' : 'unfilled');
            circle.classList.remove(isFilled ? 'unfilled' : 'filled');
        });
    }
                          
    [3, 4, 6, 7, 8, 9].forEach(tabId => {
        initializeEditableFields(`tab${tabId}`);
        initializeToggleCircles(`tab${tabId}`);
    });

    initStatBreakdownPopovers();

    initSplitView();
// Lift the loading gate and trigger the reveal sequence
    document.body.classList.remove('app-loading');
    void document.body.offsetHeight; // force reflow between class changes
    document.body.classList.add('app-ready');    repositionAllSliders();

    // Clear the reveal animation after it finishes so the residual transform
    // on #app-row doesn't create a containing block for position:fixed descendants
    const appRowEl = document.getElementById('app-row');
    appRowEl?.addEventListener('animationend', () => {
        appRowEl.style.opacity = '1';
        appRowEl.style.animation = 'none';
    }, { once: true });

    // ── Swipe to toggle filter panel on tab 9 ────────────────────────
    const swipeTarget9   = document.getElementById('results_section_9');
    const filterWrapper9 = document.querySelector('#tab9 .filter-section-wrapper');

    const isEditing = () => !!document.querySelector('.inline-editing') || !!document.activeElement?.closest('[contenteditable="true"]');

    if (swipeTarget9 && filterWrapper9) {
        registerSwipe(swipeTarget9, {
            threshold: 50,
            deadZone:  8,
            canSwipeLeft:  () => !isEditing() && filterWrapper9.classList.contains('filter-panel-closed'),
            canSwipeRight: () => !isEditing() && !filterWrapper9.classList.contains('filter-panel-closed'),
            onPreviewLeft:  (active) => filterWrapper9.classList.toggle('filter-panel-preview', active),
            onPreviewRight: (active) => filterWrapper9.classList.toggle('filter-panel-preview', active),
            onSwipeLeft: () => {
                filterWrapper9.classList.remove('filter-panel-closed');
                localStorage.setItem('filterVisible_tab9', 'true');
            },
            onSwipeRight: () => {
                filterWrapper9.classList.add('filter-panel-closed');
                localStorage.setItem('filterVisible_tab9', 'false');
            },
        });

        // Swipe right on the filter panel itself also closes it
        registerSwipe(filterWrapper9, {
            threshold: 50,
            deadZone: 8,
            canSwipeLeft:   () => false,
            canSwipeRight:  () => !isEditing() && !filterWrapper9.classList.contains('filter-panel-closed'),
            onPreviewRight: (active) => filterWrapper9.classList.toggle('filter-panel-preview', active),
            onSwipeRight: () => {
                filterWrapper9.classList.add('filter-panel-closed');
                localStorage.setItem('filterVisible_tab9', 'false');
            },
        });
    }

    // ── Session log list swipe (tab 7) ──────────────────────────────────
    const sessionViewer  = document.getElementById('session_log_viewer');
    const sessionListCol = document.querySelector('.session-log-list-column');

    if (sessionViewer && sessionListCol) {
        registerSwipe(sessionViewer, {
            threshold: 50,
            deadZone:  8,
            canSwipeLeft:  () => !isEditing() && sessionListCol.classList.contains('session-log-list-collapsed'),
            canSwipeRight: () => !isEditing() && !sessionListCol.classList.contains('session-log-list-collapsed'),
            onSwipeLeft:   () => appManager.setSessionListCollapsed(false),
            onSwipeRight:  () => appManager.setSessionListCollapsed(true),
        });

        registerSwipe(sessionListCol, {
            threshold: 50,
            deadZone:  8,
            canSwipeLeft:  () => false,
            canSwipeRight: () => !isEditing() && !sessionListCol.classList.contains('session-log-list-collapsed'),
            onSwipeRight:  () => appManager.setSessionListCollapsed(true),
        });

        console.log('✅ Swipe gesture registered on tab 7 results section.');
    }

};
