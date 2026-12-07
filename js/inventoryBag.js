/* ==================================================================*/
/* ==================== INVENTORY BAG MODE =========================*/
/* ==================================================================*/

import { applySketchSetup, updateSketchScale, updateDrawCursor, eraseFromPaths, wireSketchKeyboard, wireAltClone } from './fabricSketch.js';
import { buildRechargeFieldHTML, wireRechargeField, readRechargeField, rechargeFieldIsValid } from './restRecharge.js';

export const inventoryBag = (() => {

  let engine, matterLoaded = false, animFrameId = null;
  let wallBodies = [], itemBodies = [], itemElements = [];
  let containerW = 0, containerH = 0, currentUnit = 38;
  let activeFilter = 'all', resizeObs = null;
  let currentItems = [], tipEl = null, popOpenId = null;

  const PAD = 0, PACK = 0.42, MIN_U = 14, MAX_U = 50;

  const CAT = {
    'Consumables':         { c:'7,243,113',   ic:'M12 10L12 5L20 5L20 10M10 10L10 30C10 34 22 34 22 30L22 10ZM10 18L22 18', gw:1, gh:1 },
    'Weapons':             { c:'255,70,50',    ic:'M16 4L16 28M12 6L16 4L20 6M10 28L22 28M12 28L12 32M20 28L20 32M10 32L22 32', gw:1, gh:4 },
    'Armor & clothing':    { c:'6,173,228',    ic:'M8 8C8 4 24 4 24 8L24 26C24 28 8 28 8 26ZM14 8L14 14L18 14L18 8', gw:2, gh:3 },
    'Magic & curiosities': { c:'191,94,255',   ic:'M16 4L16 28M10 10L16 6L22 10M10 22L16 26L22 22M6 16L26 16', gw:2, gh:2 },
    'Tools':               { c:'244,162,97',   ic:'M6 26L22 6M22 6L28 12M6 26L12 32M20 10L26 16', gw:2, gh:1 },
    'Scrap & parts':       { c:'150,160,140',  ic:'M16 6A10 10 0 1 1 16 26A10 10 0 1 1 16 6M16 10L16 16L20 16', gw:1, gh:1 },
    'Keys':                { c:'255,169,39',   ic:'M10 10A6 6 0 1 1 10 22A6 6 0 1 1 10 10M16 16L28 28M24 28L28 28L28 24', gw:1, gh:1 },
    'Documents':           { c:'180,180,180',  ic:'M6 4L26 4L26 28L6 28ZM6 10L26 10M10 16L22 16M10 20L18 20', gw:2, gh:3 },
  };
  const DEF = { c:'150,150,150', ic:'M8 8L24 8L24 24L8 24Z', gw:1, gh:1 };

  const FI = {
    all:     '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>',
    equip:   '<path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2z"/><path d="M8 12l3 3 5-5" stroke-width="2.5"/>',
    attune:  '<path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/>',
  };

  function injectCSS() {}

  // ── Matter loader ────────────────────────────────────────────────
  function loadMatter() {
    return new Promise((res, rej) => {
      if (window.Matter) { matterLoaded = true; res(); return; }
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/matter-js/0.19.0/matter.min.js';
      s.onload = () => { matterLoaded = true; res(); };
      s.onerror = () => rej(new Error('Failed to load Matter.js'));
      document.head.appendChild(s);
    });
  }

  // ── Fabric.js loader ─────────────────────────────────────────────
  let fabricLoaded = false;
  function loadFabric() {
    return new Promise((res, rej) => {
      if (window.fabric) { fabricLoaded = true; res(); return; }
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/fabric.js/5.3.0/fabric.min.js';
      s.onload = () => { fabricLoaded = true; res(); };
      s.onerror = () => rej(new Error('Failed to load Fabric.js'));
      document.head.appendChild(s);
    });
  }

  // ── Helpers ──────────────────────────────────────────────────────
  function getCfg(b) { const t = Array.isArray(b.blockType) ? b.blockType[0] : b.blockType; return CAT[t] || DEF; }
  function catClr(b, a) { return 'rgba(' + getCfg(b).c + ',' + a + ')'; }
  function stClr(b, a) {
    return catClr(b, a);
  }

  function processBlocks(blocks) {
    return blocks.map(b => {
      const cfg = getCfg(b), gw = b.bagGW || cfg.gw, gh = b.bagGH || cfg.gh;
      let cells;
      if (b.bagCells && b.bagCells.length) {
        cells = b.bagCells;
      } else {
        cells = [];
        for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) cells.push({ r, c });
      }
      return { block: b, gw, gh, cells, bb: { r1:0, c1:0, r2:gh-1, c2:gw-1, gw, gh }, cfg };
    });
  }

  function calcU(items) {
    let t = 0; items.forEach(i => t += i.cells.length);
    if (!t) return MAX_U;
    return Math.floor(Math.max(MIN_U, Math.min(MAX_U, Math.sqrt(containerW * containerH * PACK / t))));
  }

  function decompose(cells, bb) {
    const g = [];
    for (let r = 0; r < bb.gh; r++) { g[r] = []; for (let c = 0; c < bb.gw; c++) g[r][c] = false; }
    cells.forEach(cl => g[cl.r - bb.r1][cl.c - bb.c1] = true);
    const runs = [];
    for (let r = 0; r < bb.gh; r++) { const rr = []; let c = 0; while (c < bb.gw) { if (g[r][c]) { const s = c; while (c < bb.gw && g[r][c]) c++; rr.push({c1:s,c2:c-1}); } else c++; } runs.push(rr); }
    const eq = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i].c1 !== b[i].c1 || a[i].c2 !== b[i].c2) return false; return true; };
    const rects = []; let r = 0;
    while (r < bb.gh) { if (!runs[r].length) { r++; continue; } const sr = r; while (r+1 < bb.gh && eq(runs[r], runs[r+1])) r++; runs[sr].forEach(run => rects.push({r1:sr,r2:r,c1:run.c1,c2:run.c2})); r++; }
    return rects;
  }

  function makeBody(item, x, y, u) {
    const B = Matter.Bodies, Bo = Matter.Body;
    const rects = decompose(item.cells, item.bb);
    const opts = { restitution:.02, friction:.9, frictionStatic:.7, frictionAir:.05, sleepThreshold:20, chamfer:{radius:1.5} };
    if (rects.length === 1) { const r = rects[0]; const b = B.rectangle(x,y,(r.c2-r.c1+1)*u-0,(r.r2-r.r1+1)*u-0,opts); b._ox=0;b._oy=0; return b; }
    const cx0 = item.bb.gw*u/2, cy0 = item.bb.gh*u/2;
    const parts = rects.map(r => B.rectangle((r.c1+r.c2+1)/2*u-cx0,(r.r1+r.r2+1)/2*u-cy0,(r.c2-r.c1+1)*u-0,(r.r2-r.r1+1)*u-0));
    const b = Bo.create(Object.assign({parts},opts));
    b._ox = b.position.x; b._oy = b.position.y;
    Bo.setPosition(b,{x,y}); return b;
  }

  function buildWalls() {
    wallBodies.forEach(w => Matter.Composite.remove(engine.world, w));
    const bt = PAD, bb = containerH - PAD, bl = PAD, br = containerW - PAD;
    const wallH = bb - bt + 20;
    const o = {isStatic:true, friction:.8, restitution:.02};
    wallBodies = [
      Matter.Bodies.rectangle(containerW/2, bb+8, br-bl+20, 16, o),
      Matter.Bodies.rectangle(bl-8, (bt+bb)/2, 16, wallH, o),
      Matter.Bodies.rectangle(br+8, (bt+bb)/2, 16, wallH, o)
    ];
    Matter.Composite.add(engine.world, wallBodies);
  }

  function drawBag(ctx) {
    ctx.clearRect(0,0,containerW,containerH);
    const bt=PAD, bb=containerH-PAD, bl=PAD, br=containerW-PAD, r=8;
    ctx.beginPath();
    ctx.moveTo(bl+r,bt);ctx.lineTo(br-r,bt);ctx.arcTo(br,bt,br,bt+r,r);
    ctx.lineTo(br,bb-r);ctx.arcTo(br,bb,br-r,bb,r);
    ctx.lineTo(bl+r,bb);ctx.arcTo(bl,bb,bl,bb-r,r);
    ctx.lineTo(bl,bt+r);ctx.arcTo(bl,bt,bl+r,bt,r);
    ctx.closePath();
    ctx.fillStyle='rgba(30,22,12,.08)';ctx.fill();
    ctx.strokeStyle='rgba(110,85,45,.25)';ctx.lineWidth=1.5;ctx.lineJoin='round';ctx.stroke();
  }

  const _cleanedImageCache = new Map();
  function cleanCellImage(src, callback) {
      if (_cleanedImageCache.has(src)) {
        callback(_cleanedImageCache.get(src));
        return;
      }
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height);
        for (let i = 0; i < d.data.length; i += 4) {
          if (d.data[i] < 35 && d.data[i+1] < 35 && d.data[i+2] < 35) {
            d.data[i+3] = 0;
          }
        }
        ctx.putImageData(d, 0, 0);
        const cleanSrc = c.toDataURL('image/png');
        _cleanedImageCache.set(src, cleanSrc);
        callback(cleanSrc);
      };
      img.src = src;
    }

  function mkEl(item, u) {
    const pw = item.bb.gw*u, ph = item.bb.gh*u;
    const w = document.createElement('div'); w.className = 'bi'; w.style.width=pw+'px'; w.style.height=ph+'px';
    w._baseUnit = u;
    w.style.pointerEvents = 'none'; // empty cells in the bounding box won't intercept events
    const bdrClr = stClr(item.block, 0.25);
    const bg = stClr(item.block,.06), dc = stClr(item.block,.55);
    const vw = item.gw<=2?item.gw*32:item.gw*28, vh = item.gh<=2?item.gh*32:item.gh*28;
    const cellSet = new Set(item.cells.map(c => c.r+','+c.c));
    item.cells.forEach(c => {
      const d = document.createElement('div'); d.className='bc';
      d.style.left=((c.c-item.bb.c1)*u)+'px'; d.style.top=((c.r-item.bb.r1)*u)+'px';
      d.style.width=u+'px'; d.style.height=u+'px'; d.style.background=bg;
      d.style.pointerEvents = 'auto'; // only occupied cells catch pointer events
      const bT = !cellSet.has((c.r-1)+','+c.c) ? '1px solid '+bdrClr : 'none';
      const bR = !cellSet.has(c.r+','+(c.c+1)) ? '1px solid '+bdrClr : 'none';
      const bB = !cellSet.has((c.r+1)+','+c.c) ? '1px solid '+bdrClr : 'none';
      const bL = !cellSet.has(c.r+','+(c.c-1)) ? '1px solid '+bdrClr : 'none';
      d.style.borderTop=bT; d.style.borderRight=bR; d.style.borderBottom=bB; d.style.borderLeft=bL;

      const cellKey = c.r+','+c.c;

      if (item.block.bagCellImgs && item.block.bagCellImgs[cellKey]) {
        const img = document.createElement('img');
        img.style.cssText='width:100%;height:100%;display:block;pointer-events:none;position:relative;z-index:1';
        cleanCellImage(item.block.bagCellImgs[cellKey], (cleanSrc) => { img.src = cleanSrc; });
        d.appendChild(img);
      } else {
        d.innerHTML='<svg viewBox="'+((c.c-item.bb.c1)*32)+' '+((c.r-item.bb.r1)*32)+' 32 32"><path d="'+item.cfg.ic+'" fill="none" stroke="'+dc+'" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      }

      d.addEventListener('mouseenter', () => {
        if (tipEl && tipEl._forId === item.block.id) return;
        showTip(item, w);
      });
      d.addEventListener('mouseleave', (e) => {
        // Moving to another cell of the same item: keep the tooltip alive
        if (e.relatedTarget && w.contains(e.relatedTarget)) return;
        hideTip();
      });
      d.addEventListener('click', (e) => {
        e.stopPropagation();
        showPop(item, w);
      });

      w.appendChild(d);
    });
    return w;
  }

  function showTip(item, el) {
    hideTip();
    if (popOpenId === item.block.id) return;
    tipEl = document.createElement('div');
    tipEl._forId = item.block.id; // used by per-cell mouseenter guard
    tipEl.classList.add('text-tooltip');
    tipEl.textContent = item.block.title;
    tipEl.style.padding = '8px 12px';
    tipEl.style.opacity = '0';
    tipEl.style.transition = 'opacity 0.15s ease';
    document.body.appendChild(tipEl);
    const r = el.getBoundingClientRect();
    tipEl.style.left = (r.left + r.width / 2 - tipEl.offsetWidth / 2) + 'px';
    tipEl.style.top = (r.top - tipEl.offsetHeight - 6) + 'px';
    tipEl.offsetHeight;
    tipEl.style.opacity = '1';
  }
  function hideTip() {
    if (tipEl) {
      const el = tipEl;
      tipEl = null;
      el.style.opacity = '0';
      el.addEventListener('transitionend', () => el.remove(), { once: true });
      setTimeout(() => el.remove(), 200);
    }
  }

  function showPop(item, srcEl) {
    const L = document.getElementById('bag-pl'); if (!L) return; L.innerHTML='';
    popOpenId = item.block.id;
    hideTip();
    const b = item.block, cc = item.cfg.c, bt = Array.isArray(b.blockType)?b.blockType[0]:(b.blockType||'Item');
    let st = '';
    if (b.equipped) st+='<span style="color:#ff8c00;background:rgba(255,140,0,.1);border:1px solid rgba(255,140,0,.2)">Equipped</span>';
    if (b.attuned) st+='<span style="color:#06ade4;background:rgba(6,173,228,.1);border:1px solid rgba(6,173,228,.2)">Attuned</span>';
    let tg = b.tags&&b.tags.length ? '<div class="block-preview-tags">'+b.tags.map(t=>'<span>'+t+'</span>').join('')+'</div>' : '';
    let usesHTML = (b.uses && b.uses.length > 0)
        ? '<div class="block-uses" style="margin:8px 0">' + b.uses.map((state, idx) =>
            `<span class="circle ${state ? 'unfilled' : ''}" onclick="toggleBlockUse('${b.id}', ${idx}, event, this)"></span>`
          ).join('') + '</div>'
        : '';
    const p = document.createElement('div'); p.className='block-preview';
    const cn = document.getElementById('bag-cn');
    p._srcEl = srcEl;
    p._cn = cn;
    p.innerHTML=`
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
        <div class="block-preview-name text-md">${b.title}</div>
        <div class="block-actions" style="position:static;flex-shrink:0">
          <div class="block-actions-menu">
            <div class="block-actions-reveal">
              <button class="action-button remove-button red-button" data-id="${b.id}" title="Remove"><span class="svg-icon icon-x" style="width:16px;height:16px"></span></button>
              <button class="action-button duplicate-button blue-button" data-id="${b.id}" title="Copy"><span class="svg-icon icon-duplicate" style="width:80%;height:80%"></span></button>
              <button class="action-button edit-button orange-button" data-id="${b.id}" title="Edit"><span class="svg-icon icon-pencil" style="width:78%;height:78%"></span></button>
            </div>
            <button class="actions-trigger" title="Actions"><span class="svg-icon icon-ellipsis" style="width:75%;height:75%"></span></button>
          </div>
        </div>
      </div>
      <span class="block-preview-type" style="background:rgba(${cc},.12);color:rgba(${cc},.7)">${bt}</span>
      ${st?'<div class="block-preview-subtitle text-body">'+st+'</div>':''}
      ${usesHTML}
      <div class="block-preview-body scroll-fade text-body" style="--mask-fade-size:20px">${b.text||'<em style="color:var(--gray-500)">No description</em>'}</div>
      ${tg}`;

    const menu = p.querySelector('.block-actions-menu');
    const trigger = p.querySelector('.actions-trigger');
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      menu.classList.toggle('menu-open');
    });

    p.querySelector('.remove-button').addEventListener('click', async (e) => {
      e.stopPropagation();
      const { appManager } = await import('./appManager.js');
      const { blockActionsHandler } = await import('./blockActionsHandler.js');
      blockActionsHandler.showDeletePopup(b.id, e, (deletedId) => {
        const deletedBlock = appManager.removeBlock(deletedId);
        blockActionsHandler.recordLastDeleted(appManager.getActiveTab(), deletedBlock);
        const idx = currentItems.findIndex(ci => ci.block.id === deletedId);
        if (idx !== -1) {
          Matter.Composite.remove(engine.world, itemBodies[idx]);
          itemElements[idx].remove();
          currentItems.splice(idx, 1);
          itemBodies.splice(idx, 1);
          itemElements.splice(idx, 1);
          itemBodies.forEach(bd => Matter.Sleeping.set(bd, false));
        }
        L.innerHTML = '';
        const allBlocks = JSON.parse(localStorage.getItem('userBlocks_tab6') || '[]');
        const fb = document.querySelector('.bag-filter-bar');
        if (fb) { fb.outerHTML = buildFilterHTML(allBlocks); wireFilterBar(); }
      });
    });

    p.querySelector('.duplicate-button').addEventListener('click', async (e) => {
      e.stopPropagation();
      const { appManager } = await import('./appManager.js');
      const extras = {
        requiresAttunement: b.requiresAttunement === true,
        equipable: b.equipable === true,
        attuned: b.attuned === true,
        equipped: b.equipped === true,
        ...(b.recharge ? { recharge: { ...b.recharge } } : {}),
        ...(b.bagGW ? { bagGW: b.bagGW, bagGH: b.bagGH, bagCells: b.bagCells, bagCellImgs: b.bagCellImgs } : {})
      };
      const newId = appManager.saveBlock('tab6', b.title, b.text, [...(b.tags||[])], [...(b.uses||[])], [], b.blockType, null, null, extras);
      L.innerHTML = ''; popOpenId = null;
      const newBlocks = JSON.parse(localStorage.getItem('userBlocks_tab6') || '[]');
      const newBlock = newBlocks.find(nb => nb.id === newId);
      if (newBlock && engine) {
        const items = processBlocks([newBlock]);
        const itm = items[0];
        currentItems.push(itm);
        const oldU = currentUnit;
        currentUnit = calcU(currentItems);
        if (oldU !== currentUnit) {
          buildWalls();
          rescaleIP(containerW, containerH, oldU, containerW, containerH, currentUnit);
        }
        const pw = itm.bb.gw * currentUnit;
        const tl = PAD + 10, tr = containerW - PAD - 10;
        const x = tl + pw/2 + Math.random() * (tr - tl - pw);
        const y = -itm.bb.gh * currentUnit - 20;
        const bd = makeBody(itm, x, y, currentUnit);
        Matter.Body.setAngle(bd, Math.random() * 0.2 - 0.1);
        bd._item = itm;
        itemBodies.push(bd);
        Matter.Composite.add(engine.world, bd);
        const el = mkEl(itm, currentUnit);
        document.getElementById('bag-il').appendChild(el);
        itemElements.push(el);
        const allBlocks = JSON.parse(localStorage.getItem('userBlocks_tab6') || '[]');
        const fb = document.querySelector('.bag-filter-bar');
        if (fb) { fb.outerHTML = buildFilterHTML(allBlocks); wireFilterBar(); }
      }
    });

    p.querySelector('.edit-button').addEventListener('click', (e) => {
      e.stopPropagation();
      L.innerHTML = ''; popOpenId = null;
      showEditOverlay(item);
    });

    p.style.visibility = 'hidden';
    L.appendChild(p);

    // Wire scroll-fade mask on body copy
    const bodyEl = p.querySelector('.block-preview-body');
    if (bodyEl) {
      const fadeSize = 20;
      const checkMask = () => {
        const scrollable = bodyEl.scrollHeight - bodyEl.clientHeight;
        if (scrollable <= 5) {
          bodyEl.style.setProperty('--mask-top', '0px');
          bodyEl.style.setProperty('--mask-bottom', '0px');
          return;
        }
        const distFromBottom = bodyEl.scrollHeight - bodyEl.scrollTop - bodyEl.clientHeight;
        bodyEl.style.setProperty('--mask-top', Math.min(bodyEl.scrollTop, fadeSize) + 'px');
        bodyEl.style.setProperty('--mask-bottom', Math.min(distFromBottom, fadeSize) + 'px');
      };
      bodyEl.addEventListener('scroll', checkMask);
      checkMask();
    }

    const srcE = p._srcEl, cnE = p._cn || document.getElementById('bag-cn');
    if (srcE && cnE) {
      const cr = cnE.getBoundingClientRect();
      const ir = srcE.getBoundingClientRect();
      const popW = p.offsetWidth, popH = p.offsetHeight;
      let px = (ir.left - cr.left) + ir.width/2 - popW/2;
      let py = (ir.top - cr.top) - 6 - popH;
      if (py < 4) py = (ir.bottom - cr.top) + 6;
      px = Math.max(4, Math.min(px, cr.width - popW - 4));
      py = Math.max(4, Math.min(py, cr.height - popH - 4));
      p.style.left = px + 'px';
      p.style.top = py + 'px';
    } else {
      p.style.left = '50%'; p.style.top = '50%'; p.style.transform = 'translate(-50%,-50%)';
    }
    p.style.visibility = '';
    p._srcEl = null; p._cn = null;
  }

  function wireFilterBar() {
    document.querySelectorAll('.bag-filter[data-f]').forEach(btn => btn.addEventListener('click', () => { activeFilter = btn.dataset.f; render(null); }));
    const ddTrigger = document.querySelector('.bag-filter-dropdown-trigger');
    const ddMenu = document.querySelector('.bag-filter-dropdown-menu');
    if (ddTrigger && ddMenu) {
      ddTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = ddMenu.style.display !== 'none';
        ddMenu.style.display = open ? 'none' : 'flex';
        ddTrigger.querySelector('.bag-filter-dropdown-chevron').style.transform = open ? '' : 'rotate(180deg)';
      });
      ddMenu.querySelectorAll('.bag-filter-dropdown-item').forEach(item => {
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          activeFilter = (activeFilter === item.dataset.f) ? 'all' : item.dataset.f;
          render(null);
        });
      });
      document.addEventListener('click', function closeDD(e) {
        if (!e.target.closest('.bag-filter-dropdown')) { ddMenu.style.display = 'none'; ddTrigger.querySelector('.bag-filter-dropdown-chevron').style.transform = ''; }
      });
    }
    const ab = document.getElementById('bag-add-btn'); if (ab) ab.addEventListener('click', () => showAddOverlay());
  }

  function filterBlks(all) {
    if (activeFilter==='all') return all;
    if (activeFilter==='equipped') return all.filter(b=>b.equipped);
    if (activeFilter==='attuned') return all.filter(b=>b.attuned);
    return all.filter(b=>{ const t=Array.isArray(b.blockType)?b.blockType[0]:b.blockType; return t===activeFilter; });
  }

  function buildFilterHTML(all) {
    const ac = all.filter(b=>b.attuned).length, am = parseInt(localStorage.getItem('tab6_attunement_max')||'3');
    const cSvg = '<path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/>';
    const cnt = k => { if(k==='all')return all.length; if(k==='equipped')return all.filter(b=>b.equipped).length; if(k==='attuned')return all.filter(b=>b.attuned).length; return all.filter(b=>{const t=Array.isArray(b.blockType)?b.blockType[0]:b.blockType;return t===k;}).length; };
    let h = '<div class="bag-filter-bar">';
    const FL = { all:'All', equipped:'Equipped', attuned:'Attuned' };
    ['all','equipped','attuned'].forEach(k=>{
      h+=`<button class="bag-filter${activeFilter===k?' on':''}" data-f="${k}">${FL[k]}<span class="bag-filter-count text-body-sm">${cnt(k)}</span></button>`;
    });
    h+='<span class="bag-filter-divider"></span>';
    const catKeys = Object.keys(CAT);
    const isCatFilter = catKeys.includes(activeFilter);
    const ddLabel = isCatFilter ? (activeFilter.length > 12 ? activeFilter.split(' ')[0] : activeFilter) : 'Type';
    h+=`<div class="bag-filter-dropdown"><button class="bag-filter bag-filter-dropdown-trigger${isCatFilter?' on':''} text-body">`;
    h+=ddLabel;
    if(isCatFilter) h+=`<span class="bag-filter-count text-body-sm">${cnt(activeFilter)}</span>`;
    h+=`<svg class="bag-filter-dropdown-chevron" viewBox="0 0 12 12"><path d="M3 4.5L6 7.5L9 4.5"/></svg></button>`;
    h+=`<div class="bag-filter-dropdown-menu" style="display:none">`;
    catKeys.forEach(k=>{
      const label = k.length > 12 ? k.split(' ')[0] : k;
      h+=`<button class="text-body bag-filter-dropdown-item${activeFilter===k?' on':''}" data-f="${k}">${label}<span class="bag-filter-dropdown-count text-body-sm">${cnt(k)}</span></button>`;
    });
    h+=`</div></div>`;
    h+=`<span class="attunement-count text-body-sm"><svg viewBox="0 0 24 24">${cSvg}</svg>${ac}/${am}</span>`;
    h+=`<button class="bag-filter bag-add-btn text-body" id="bag-add-btn" title="Add item"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>`;
    h+='</div>';
    return h;
  }

  function rescaleIP(oW,oH,oU,nW,nH,nU) {
    const pos = itemBodies.map(b=>({x:b.position.x/oW*nW,y:b.position.y/oH*nH,a:b.angle}));
    itemBodies.forEach(b=>Matter.Composite.remove(engine.world,b)); itemBodies=[];
    itemElements.forEach(el=>el.remove()); itemElements=[];
    const il = document.getElementById('bag-il');
    currentItems.forEach((item,i)=>{
      const pw=item.bb.gw*nU, ph=item.bb.gh*nU;
      const px=pos[i]?Math.max(PAD+pw/2,Math.min(nW-PAD-pw/2,pos[i].x)):nW/2;
      const py=pos[i]?Math.min(nH-PAD-ph/2,pos[i].y):nH/2;
      const angle=pos[i]?pos[i].a:0;
      const b=makeBody(item,px,py,nU);
      Matter.Body.setAngle(b,angle);
      Matter.Body.setVelocity(b,{x:0,y:0}); Matter.Body.setAngularVelocity(b,0);
      b._item=item; itemBodies.push(b); Matter.Composite.add(engine.world,b);
      const el=mkEl(item,nU);
      const ox=b._ox||0, oy=b._oy||0;
      const cos=Math.cos(angle), sin=Math.sin(angle);
      el.style.left=(px-(ox*cos-oy*sin)-pw/2)+'px';
      el.style.top=(py-(ox*sin+oy*cos)-ph/2)+'px';
      el.style.transform='rotate('+angle+'rad)';
      il.appendChild(el); itemElements.push(el);
    });
  }

  function destroy() {
    if (animFrameId) { cancelAnimationFrame(animFrameId); animFrameId = null; }
    if (resizeObs) { resizeObs.disconnect(); resizeObs = null; }
    if (engine) { Matter.Engine.clear(engine); engine = null; }
    wallBodies=[]; itemBodies=[]; itemElements=[]; currentItems=[];
  }

  // ── Main render ──────────────────────────────────────────────────
  let _suppressRender = false;
  const render = async (filteredBlocks = null) => {
    if (_suppressRender) return;
    injectCSS();
    const all = JSON.parse(localStorage.getItem('userBlocks_tab6') || '[]');
    const display = filteredBlocks || all;
    const layout = document.querySelector('#tab6 .inventory-layout');
    const rs = document.getElementById('results_section_6');
    if (!layout || !rs) return;
    layout.classList.add('inventory-bag-mode');

    if (display.length === 0) {
      destroy();
      rs.innerHTML = buildFilterHTML(all) + '<div class="bag-empty-message text-body">No items in inventory</div>';
      wireFilterBar();
      return;
    }

    rs.innerHTML = buildFilterHTML(all) + `<div class="bcn" id="bag-cn"><canvas id="bag-cv"></canvas><div class="bil" id="bag-il"></div><div class="bpl" id="bag-pl"></div></div>`;
    wireFilterBar();
    document.getElementById('bag-cn').addEventListener('click',e=>{if(!e.target.closest('.bi')&&!e.target.closest('.block-preview')){document.getElementById('bag-pl').innerHTML='';popOpenId=null;}});

    const cn = document.getElementById('bag-cn');
    containerW = cn.offsetWidth||400; containerH = cn.offsetHeight||300;
    if (containerH < 200) { cn.style.minHeight='300px'; containerH=300; }
    const cv = document.getElementById('bag-cv');
    cv.width=containerW;cv.height=containerH;cv.style.width=containerW+'px';cv.style.height=containerH+'px';

    const visible = filterBlks(display);
    currentItems = processBlocks(visible);
    currentUnit = calcU(currentItems);

    if (!matterLoaded) { try { await loadMatter(); } catch(e) { rs.innerHTML+='<div style="color:var(--color-red);text-align:center;padding:10px;font-size:12px">Failed to load physics</div>'; return; } }
    if (engine) Matter.Engine.clear(engine);

    engine = Matter.Engine.create({gravity:{x:0,y:2},enableSleeping:true,positionIterations:14,velocityIterations:10});
    buildWalls();

    itemBodies=[]; itemElements=[];
    const tl=PAD+10, tr=containerW-PAD-10;
    const il = document.getElementById('bag-il');

    currentItems.forEach((item,i)=>{
      const pw=item.bb.gw*currentUnit;
      const x=tl+pw/2+Math.random()*(tr-tl-pw);
      const y=-item.bb.gh*currentUnit-i*42-20;
      const b=makeBody(item,x,y,currentUnit);
      Matter.Body.setAngle(b,Math.random()*.2-.1);
      b._item=item; itemBodies.push(b); Matter.Composite.add(engine.world,b);
      const el=mkEl(item,currentUnit); il.appendChild(el); itemElements.push(el);
    });

    const mouse=Matter.Mouse.create(cn);
    const mc=Matter.MouseConstraint.create(engine,{mouse,constraint:{stiffness:.08,damping:.02}});
    mouse.element.removeEventListener('mousewheel',mouse.mousewheel);
    mouse.element.removeEventListener('DOMMouseScroll',mouse.mousewheel);
    Matter.Composite.add(engine.world,mc);

    let _dragBody = null, _prevMx = null;
    Matter.Events.on(mc, 'startdrag', (e) => {
      _dragBody = e.body;
      _prevMx = mouse.position.x;
      _dragBody._savedFrictionAir = _dragBody.frictionAir;
      _dragBody.frictionAir = 0.03;
    });
    Matter.Events.on(mc, 'enddrag', () => {
      if (_dragBody) {
        _dragBody.frictionAir = _dragBody._savedFrictionAir || 0.05;
        _dragBody = null;
      }
      _prevMx = null;
    });
    Matter.Events.on(engine, 'beforeUpdate', () => {
      if (!_dragBody) return;
      const mx = mouse.position.x;

      const accel = (_prevMx !== null) ? mx - _prevMx : 0;
      _prevMx = mx;
      const swayTorque = accel * 0.0008;

      const dx = _dragBody.position.x - mx;
      const hangTorque = (Math.abs(dx) > 2) ? dx * 0.00008 : 0;

      let newAngVel = _dragBody.angularVelocity * 0.85 + swayTorque + hangTorque;
      newAngVel = Math.max(-0.08, Math.min(0.08, newAngVel));
      Matter.Body.setAngularVelocity(_dragBody, newAngVel);
    });

    const ctx=cv.getContext('2d');
    if (animFrameId) cancelAnimationFrame(animFrameId);
    let _pendingResize = null;
    let resizeTimer = null;
    function upd() {
      if (_pendingResize) {
        const { nW, nH } = _pendingResize;
        containerW = nW; containerH = nH;

        // Update bag canvas to new size
        cv.width = containerW; cv.height = containerH;
        cv.style.width = containerW + 'px';
        cv.style.height = containerH + 'px';

        // Recalculate unit and rebuild walls
        currentUnit = calcU(currentItems);
        buildWalls();

        // Rebuild physics bodies at new unit size, preserving physics state
        const oldBodies = itemBodies.slice();
        itemBodies.forEach(b=>Matter.Composite.remove(engine.world,b)); itemBodies=[];
        currentItems.forEach((item,i)=>{
          const ob = oldBodies[i];
          const pw=item.bb.gw*currentUnit, ph=item.bb.gh*currentUnit;
          // Clamp to new bounds (don't proportionally reposition — preserves physics resolution)
          const px = ob ? Math.max(PAD+pw/2, Math.min(containerW-PAD-pw/2, ob.position.x)) : containerW/2;
          const py = ob ? Math.min(containerH-PAD-ph/2, ob.position.y) : containerH/2;
          const angle = ob ? ob.angle : 0;
          const b=makeBody(item,px,py,currentUnit);
          Matter.Body.setAngle(b,angle);
          // Preserve velocity so physics momentum carries through
          if (ob) Matter.Body.setVelocity(b, { x: ob.velocity.x, y: ob.velocity.y });
          b._item=item; itemBodies.push(b); Matter.Composite.add(engine.world,b);
        });

        // Update CSS scale on existing DOM elements
        itemElements.forEach(el => {
          if (el._baseUnit && el._baseUnit !== currentUnit) {
            el._sizeRatio = currentUnit / el._baseUnit;
          } else {
            el._sizeRatio = 1;
          }
        });

        // Debounce expensive DOM element rebuild
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          // Rebuild elements at correct size (images are cached, so instant)
          itemElements.forEach(el=>el.remove()); itemElements=[];
          const il = document.getElementById('bag-il');
          currentItems.forEach((item,i)=>{
            const el=mkEl(item,currentUnit);
            il.appendChild(el); itemElements[i]=el;
          });
        }, 150);

        _pendingResize = null;
      }

      Matter.Engine.update(engine,1000/60); drawBag(ctx);
      itemBodies.forEach((b,i)=>{
        const it=b._item,el=itemElements[i]; if(!it||!el) return;
        // Position using the element's base unit (CSS width), not currentUnit
        const baseU = el._baseUnit || currentUnit;
        const pw=it.bb.gw*baseU, ph=it.bb.gh*baseU;
        const ox=b._ox||0,oy=b._oy||0,cos=Math.cos(b.angle),sin=Math.sin(b.angle);
        el.style.left=(b.position.x-(ox*cos-oy*sin)-pw/2)+'px';
        el.style.top=(b.position.y-(ox*sin+oy*cos)-ph/2)+'px';
        const sr = el._sizeRatio || 1;
        el.style.transform='rotate('+b.angle+'rad)'+(sr!==1?' scale('+sr+')':'');
      });
      animFrameId=requestAnimationFrame(upd);
    }
    upd();

    if (resizeObs) resizeObs.disconnect();
    resizeObs = new ResizeObserver(()=>{
      const nW=cn.offsetWidth, nH=cn.offsetHeight;
      if(nW===containerW&&nH===containerH) return; if(nW<10||nH<10) return;
      _pendingResize = { nW, nH };
    });
    resizeObs.observe(cn);
  };

  const isEnabled = () => localStorage.getItem('inventoryBagMode') === 'true';

  // ── Add-item overlay ─────────────────────────────────────────────
  // ── Drawing overlay (shared Fabric.js logic) ─────────────────────
  const GRID = 5, GCELL = 42;
  let ovCat = 'Consumables';
  let activeFc = null;

  function setupFabricCanvas(canvasId, goId, catColor) {
    const S = GCELL * GRID;
    const rightCol = document.getElementById(canvasId).closest('.bag-overview-right');
    const cardEl = document.getElementById(canvasId).closest('.bag-overview-card');
    const cardInner = cardEl ? cardEl.clientWidth - 40 : S;
    const colInner = rightCol ? rightCol.clientWidth - 10 : cardInner;
    let available = Math.min(cardInner, colInner);
    let displayS = Math.max(S, Math.min(available, 600));

    const fc = new fabric.Canvas(canvasId, {
      isDrawingMode: true,
      width: S, height: S,
      selection: true,
    });
    fc.skipOffscreen = false;
    fc._displayScale = displayS / S;

    // Apply DPI scaling, display sizing, cursor, and brush smoothing via shared utility
    applySketchSetup(fc, { logicalW: S, logicalH: S, displayW: displayS, displayH: displayS });

    // Resize the parent .bag-overview-draw-area wrapper to match
    const daEl = fc.wrapperEl.parentElement;
    if (daEl && daEl.classList.contains('bag-overview-draw-area')) {
      daEl.style.width = displayS + 'px';
      daEl.style.height = displayS + 'px';
    }

    // Style the wrapper
    const wrapper = fc.wrapperEl;
    wrapper.style.background = 'rgba(20,20,20,0.8)';
    wrapper.style.border = '2px solid rgba(' + catColor + ',.25)';
    wrapper.style.borderRadius = '5px';
    wrapper.style.overflow = 'hidden';


    // Set default brush
    fc.freeDrawingBrush = new fabric.PencilBrush(fc);
    fc.freeDrawingBrush.color = 'rgba(' + catColor + ',.65)';
    fc.freeDrawingBrush.width = 1.8;

    // Customise selection handles and stroke behaviour
    fabric.Object.prototype.set({
      cornerColor: 'rgba(' + catColor + ',0.8)',
      cornerStyle: 'circle',
      cornerSize: 8,
      borderColor: 'rgba(' + catColor + ',0.4)',
      transparentCorners: false,
      borderScaleFactor: 1.5,
      padding: 4,
      strokeUniform: true,
    });

    // Keyboard: delete, copy, paste, and tool shortcuts
    const keyHandler = wireSketchKeyboard(fc, {
      // No guard — the overlay is always the active canvas when open.
      onDelete:            () => detectFabricCells(fc, goId, CAT[ovCat]?.c || DEF.c),
      onPaste:             () => detectFabricCells(fc, goId, CAT[ovCat]?.c || DEF.c),
      getPasteStrokeColor: () => 'rgba(' + (CAT[ovCat]?.c || DEF.c) + ',.65)',
      // Delegate to fc._toolShortcut which is set by wireToolButtons (where
      // the prefix is available). setupFabricCanvas has no prefix parameter,
      // so we can't reference it directly here.
      onToolShortcut: (key) => fc._toolShortcut?.(key),
    });
    fc._bagKeyHandler = keyHandler;

    // Alt+drag to duplicate selected objects
    wireAltClone(fc, { onClone: () => detectFabricCells(fc, goId, CAT[ovCat]?.c || DEF.c) });

    // Build cell highlight overlay at display size
    const displayCell = displayS / GRID;
    const goEl = document.getElementById(goId);
    if (goEl) {
      goEl.innerHTML = '';
      goEl.style.width = displayS + 'px';
      goEl.style.height = displayS + 'px';
      for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++) {
        const d = document.createElement('div');
        d.className = 'bag-overview-grid-cell'; d.dataset.r = r; d.dataset.c = c;
        d.style.cssText = 'left:' + (c * displayCell) + 'px;top:' + (r * displayCell) + 'px;width:' + displayCell + 'px;height:' + displayCell + 'px';
        goEl.appendChild(d);
      }
    }
    updateDrawCursor(fc);
    activeFc = fc;

    // Dynamically resize the canvas when the overlay card resizes
    const _ovResizeObs = new ResizeObserver(() => {
      const newCardInner = cardEl ? cardEl.clientWidth - 40 : S;
      const newColInner = rightCol ? rightCol.clientWidth - 10 : newCardInner;
      const newAvailable = Math.min(newCardInner, newColInner);
      const newDisplayS = Math.max(S, Math.min(newAvailable, 600));
      if (newDisplayS === displayS) return;
      displayS = newDisplayS;

      // Update DPI scaling + CSS sizes via shared utility
      updateSketchScale(fc, S, S, displayS, displayS);
      if (daEl) { daEl.style.width = displayS + 'px'; daEl.style.height = displayS + 'px'; }

      // Update grid overlay cell positions
      const newCell = displayS / GRID;
      const goEl = document.getElementById(goId);
      if (goEl) {
        goEl.style.width = displayS + 'px';
        goEl.style.height = displayS + 'px';
        goEl.querySelectorAll('.bag-overview-grid-cell').forEach(d => {
          const r = +d.dataset.r, c = +d.dataset.c;
          d.style.left = (c * newCell) + 'px';
          d.style.top = (r * newCell) + 'px';
          d.style.width = newCell + 'px';
          d.style.height = newCell + 'px';
        });
      }

      fc.renderAll();
      updateDrawCursor(fc);
    });
    if (cardEl) _ovResizeObs.observe(cardEl);
    fc._ovResizeObs = _ovResizeObs;

    return fc;
  }

  function detectFabricCells(fc, goId, catColor) {
    const S = GCELL * GRID;
    const tmp = document.createElement('canvas');
    tmp.width = S; tmp.height = S;
    const tCtx = tmp.getContext('2d', { willReadFrequently: true });
    fc.getObjects().forEach(obj => {
      tCtx.save();
      if (obj._isEraser) tCtx.globalCompositeOperation = 'destination-out';
      obj.render(tCtx);
      tCtx.restore();
    });
    const oc = [];

    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const imgData = tCtx.getImageData(c * GCELL, r * GCELL, GCELL, GCELL).data;
        let found = false;
        for (let i = 3; i < imgData.length && !found; i += 16) {
          if (imgData[i] > 20) found = true;
        }
        if (found) oc.push({ r, c });
      }
    }

    const occSet = new Set(oc.map(o => o.r + ',' + o.c));
    const exterior = new Set();
    const queue = [];
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        if ((r === 0 || r === GRID-1 || c === 0 || c === GRID-1) && !occSet.has(r+','+c)) {
          exterior.add(r+','+c);
          queue.push({r, c});
        }
      }
    }
    while (queue.length) {
      const {r, c} = queue.shift();
      [[r-1,c],[r+1,c],[r,c-1],[r,c+1]].forEach(([nr, nc]) => {
        const key = nr+','+nc;
        if (nr >= 0 && nr < GRID && nc >= 0 && nc < GRID && !occSet.has(key) && !exterior.has(key)) {
          exterior.add(key);
          queue.push({r: nr, c: nc});
        }
      });
    }
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const key = r+','+c;
        if (!occSet.has(key) && !exterior.has(key)) {
          oc.push({r, c});
        }
      }
    }

    let connected = true;
    if (oc.length > 1) {
      const ocSet = new Set(oc.map(o => o.r + ',' + o.c));
      const visited = new Set();
      const q = [oc[0]];
      visited.add(oc[0].r + ',' + oc[0].c);
      while (q.length) {
        const { r, c } = q.shift();
        [[r-1,c],[r+1,c],[r,c-1],[r,c+1]].forEach(([nr, nc]) => {
          const key = nr + ',' + nc;
          if (ocSet.has(key) && !visited.has(key)) {
            visited.add(key);
            q.push({ r: nr, c: nc });
          }
        });
      }
      connected = visited.size === oc.length;
    }

    const cc = catColor;
    document.querySelectorAll('#' + goId + ' .bag-overview-grid-cell').forEach(el => {
      const r = +el.dataset.r, c = +el.dataset.c;
      const h = oc.some(o => o.r === r && o.c === c);
      el.style.background = h ? 'rgba(' + cc + ',.12)' : 'transparent';
      el.style.borderColor = h ? 'rgba(' + cc + ',.15)' : 'rgba(255,255,255,.03)';
    });

    const detId = goId.replace('-go', '-det');
    const di = document.getElementById(detId);
    if (di) {
      if (!oc.length) { di.textContent = 'Draw to set shape'; di.className = 'bag-overview-detail em'; di.style.color = ''; }
      else if (!connected) { di.innerHTML = '<b>' + oc.length + '</b> cells — must be connected'; di.className = 'bag-overview-detail'; di.style.color = '#ff6b6b'; }
      else { di.innerHTML = '<b>' + oc.length + '</b> cells'; di.className = 'bag-overview-detail'; di.style.color = ''; }
    }

    oc._connected = connected;
    return oc;
  }

  function exportFabricCells(fc, cells, r1, c1) {
    const S = GCELL * GRID;
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = S; exportCanvas.height = S;
    const expCtx = exportCanvas.getContext('2d', { willReadFrequently: true });
    fc.getObjects().forEach(obj => {
      expCtx.save();
      if (obj._isEraser) expCtx.globalCompositeOperation = 'destination-out';
      obj.render(expCtx);
      expCtx.restore();
    });

    const cellImgs = {};
    cells.forEach(o => {
      const t = document.createElement('canvas');
      t.width = GCELL; t.height = GCELL;
      t.getContext('2d').drawImage(exportCanvas, o.c * GCELL, o.r * GCELL, GCELL, GCELL, 0, 0, GCELL, GCELL);
      cellImgs[(o.r - r1) + ',' + (o.c - c1)] = t.toDataURL('image/png');
    });
    return cellImgs;
  }


  function wireToolButtons(fc, prefix, goId, catColorGetter) {
    function clearToolHighlight() {
      document.querySelectorAll('#' + prefix + '-tools .bag-overview-tool-btn').forEach(t => t.classList.remove('on'));
    }
    let undoStack = [];

    // Full-canvas snapshot — used before destructive ops (erase, Backspace-delete)
    const pushFlatten = () => {
      undoStack.push({ _flatten: true, _state: JSON.stringify(fc.toJSON(['_isEraser'])) });
    };
    fc._pushFlatten = pushFlatten; // expose so keyHandler can call it

    // Capture a full canvas snapshot before any move/scale/rotate begins
    let _preTransformState = null;
    fc.on('before:transform', () => {
      _preTransformState = JSON.stringify(fc.toJSON(['_isEraser']));
    });

    fc.on('path:created', (e) => {
      if (fc._isEraserActive) {
        // Remove the eraser stroke from the canvas before snapshotting so the
        // snapshot doesn't include it — otherwise undo restores the visible stroke.
        // eraseFromPaths only needs the path object for its pixel coverage map,
        // not for it to be present on the canvas.
        fc.remove(e.path);
        const preState = JSON.stringify(fc.toJSON(['_isEraser']));
        const newFragments = eraseFromPaths(fc, GCELL * GRID, GCELL * GRID, e.path, fc._eraserTargets || null);
        // Originals are removed and replaced by fragments — fold the new
        // fragments into _eraserTargets so the selection follows them.
        if (fc._eraserTargets?.length) {
          fc._eraserTargets = [...fc._eraserTargets, ...newFragments];
        }
        fc._applyEraserSelection?.();
        undoStack.push({ _flatten: true, _state: preState });
        detectFabricCells(fc, goId, catColorGetter());
        return;
      }
      e.path.set({ strokeUniform: true });
      // Push the pre-draw snapshot captured in mouse:down
      if (fc._prePathState !== undefined) {
        undoStack.push({ _flatten: true, _state: fc._prePathState });
        fc._prePathState = undefined;
      }
      fc.renderAll();
    });

    fc.on('object:modified', () => {
      // Skip transform entry when wireAltClone already pushed a flatten
      if (!fc._suppressNextTransform && _preTransformState) {
        undoStack.push({ _flatten: true, _state: _preTransformState });
      }
      fc._suppressNextTransform = false;
      _preTransformState = null;
    });

    document.getElementById(prefix + '-t1').onclick = () => {
      fc.isDrawingMode = false;
      fc._isEraserActive = false;
      fc._eraserTargets  = null;
      clearToolHighlight();
      document.getElementById(prefix + '-t1').classList.add('on');
    };
    document.getElementById(prefix + '-t2').onclick = () => {
      fc.isDrawingMode = true;
      fc._isEraserActive = false;
      fc._eraserTargets  = null;
      fc.freeDrawingBrush = new fabric.PencilBrush(fc);
      fc.freeDrawingBrush.color = 'rgba(' + catColorGetter() + ',.65)';
      fc.freeDrawingBrush.width = 1.8;
      clearToolHighlight();
      document.getElementById(prefix + '-t2').classList.add('on');
      updateDrawCursor(fc);
    };
    document.getElementById(prefix + '-t3').onclick = () => {
      fc.isDrawingMode = true;
      fc._isEraserActive = false;
      fc._eraserTargets  = null;
      fc.freeDrawingBrush = new fabric.PencilBrush(fc);
      fc.freeDrawingBrush.color = 'rgba(' + catColorGetter() + ',.65)';
      fc.freeDrawingBrush.width = 3;
      clearToolHighlight();
      document.getElementById(prefix + '-t3').classList.add('on');
      updateDrawCursor(fc);
    };
    document.getElementById(prefix + '-t4').onclick = () => {
      // Capture selection before entering drawing mode (Fabric calls
      // discardActiveObject when isDrawingMode is set to true).
      fc._eraserTargets = fc.getActiveObjects()
        .filter(o => o.type === 'path' && !o._isEraser);
      fc.isDrawingMode = true;
      fc._isEraserActive = true;
      fc.freeDrawingBrush = new fabric.PencilBrush(fc);
      fc.freeDrawingBrush.color = 'rgba(255,255,255,0.25)';
      fc.freeDrawingBrush.width = 18;
      clearToolHighlight();
      document.getElementById(prefix + '-t4').classList.add('on');
      updateDrawCursor(fc);
      // Re-apply selection so the highlight stays visible in eraser mode.
      fc._applyEraserSelection?.();
    };
    // Tool shortcut handler — called by the fc._toolShortcut delegate that
    // wireSketchKeyboard sets up.  Prefix is in scope here, unlike in setupFabricCanvas.
    fc._toolShortcut = (key) => {
      // t1=select  t2=small brush  t3=big brush  t4=eraser
      if (key === 'v') {
        document.getElementById(prefix + '-t1')?.click();
      } else if (key === 'e') {
        document.getElementById(prefix + '-t4')?.click();
      } else if (key === 'b') {
        // Cycle: small brush active → switch to big brush; otherwise → small brush
        const isSmall = document.getElementById(prefix + '-t2')?.classList.contains('on');
        document.getElementById(prefix + (isSmall ? '-t3' : '-t2'))?.click();
      }
    };

    fc._bagUndo = () => {
      const last = undoStack.pop();
      if (!last) return;
      // All entries are full JSON snapshots — just restore and leave the
      // rest of the stack intact so earlier history is never lost.
      fc.loadFromJSON(last._state, () => {
        fc.backgroundColor = '';
        fc.getObjects().forEach(obj => {
          obj.set({ strokeUniform: true });
          if (obj._isEraser) obj.set({ selectable: false, evented: false });
        });
        fc.renderAll();
        detectFabricCells(fc, goId, catColorGetter());
      });
    };
    document.getElementById(prefix + '-t5').onclick = fc._bagUndo;
    document.getElementById(prefix + '-t6').onclick = () => {
      fc.clear();
      fc.renderAll();
      undoStack = [];
      detectFabricCells(fc, goId, catColorGetter());
    };
  }

  function destroyFabricCanvas(fc) {
    if (fc._bagKeyHandler) {
      document.removeEventListener('keydown', fc._bagKeyHandler);
    }
    if (fc._ovResizeObs) {
      fc._ovResizeObs.disconnect();
    }
    fc.dispose();
    activeFc = null;
  }

  function toolButtonsHTML(prefix) {
    return `<div class="bag-overview-tools" id="${prefix}-tools">
      <button class="bag-overview-tool-btn" id="${prefix}-t1" title="Select / Move"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51z"/><path d="M13 13l6 6"/></svg></button>
      <button class="bag-overview-tool-btn on" id="${prefix}-t2" title="Fine pen"><div class="bag-overview-pen-dot" style="width:2px;height:2px"></div></button>
      <button class="bag-overview-tool-btn" id="${prefix}-t3" title="Pen"><div class="bag-overview-pen-dot" style="width:4px;height:4px"></div></button>      <button class="bag-overview-tool-btn" id="${prefix}-t4" title="Eraser"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(12,10) rotate(-15)"><rect x="-4" y="-9" width="8" height="18" rx="1"/><line x1="-4" y1="3" x2="4" y2="3"/></g><line x1="3" y1="21" x2="9" y2="21" opacity="0.35" stroke-dasharray="2 2"/><line x1="15" y1="21" x2="21" y2="21"/></svg>
      <button class="bag-overview-tool-btn" id="${prefix}-t5" title="Undo"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10h10a5 5 0 0 1 0 10H9"/><path d="M3 10l4-4M3 10l4 4"/></svg></button>
      <button class="bag-overview-tool-btn" id="${prefix}-t6" title="Clear all"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2M5 6v14a1 1 0 001 1h12a1 1 0 001-1V6"/></svg></button>
    </div>`;
  }

  // ── Inventory-style toggle SVGs ──────────────────────────────────
  const chainSVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 1 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 1 0 7.07 7.07l1.5-1.5"/></svg>';
  const handSVG  = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1.5c-.83 0-1.5.67-1.5 1.5v6H10V4c0-.83-.67-1.5-1.5-1.5S7 3.17 7 4v8.5l-1.8-1.9c-.6-.6-1.55-.6-2.15 0-.6.6-.6 1.55 0 2.15l4.2 4.3c1.3 1.35 3.1 2.2 5.1 2.2h1.4c3.87 0 7-3.13 7-7V7c0-.83-.67-1.5-1.5-1.5S18 6.17 18 7v3.5h-.5V5c0-.83-.67-1.5-1.5-1.5S14.5 4.17 14.5 5v4.5h-.5V3c0-.83-.67-1.5-1.5-1.5z"/></svg>';

  function bagTogglesHTML(prefix, reqAtt, equipable, attuned, equipped) {
    return `<div class="inventory-edit-toggles">
      <div class="inventory-toggle-pair">
        <label class="inventory-toggle inventory-toggle--sm inventory-toggle-attune text-body-sm">
          <input type="checkbox" id="${prefix}-attune"${reqAtt ? ' checked' : ''} />
          <span class="inventory-track"><span class="inventory-thumb"></span></span>
          <span>Requires attunement</span>
        </label>
        <button type="button" class="inventory-state-btn inventory-state-chain text-body-sm" id="${prefix}-attuned-btn" data-on="${attuned}" title="Attune">
          ${chainSVG}<span>Attuned to</span>
        </button>
      </div>
      <div class="inventory-toggle-pair">
        <label class="inventory-toggle inventory-toggle--sm inventory-toggle-equip text-body-sm">
          <input type="checkbox" id="${prefix}-equip"${equipable ? ' checked' : ''} />
          <span class="inventory-track"><span class="inventory-thumb"></span></span>
          <span>Equipable</span>
        </label>
        <button type="button" class="inventory-state-btn inventory-state-hand text-body-sm" id="${prefix}-equipped-btn" data-on="${equipped}" title="Equip">
          ${handSVG}<span>Equipped</span>
        </button>
      </div>
    </div>`;
  }

  function wireBagToggles(prefix) {
    const requiresEl  = document.getElementById(prefix + '-attune');
    const equipableEl = document.getElementById(prefix + '-equip');
    const attunedBtn  = document.getElementById(prefix + '-attuned-btn');
    const equippedBtn = document.getElementById(prefix + '-equipped-btn');

    const sync = () => {
      if (attunedBtn)  attunedBtn.classList.toggle('inventory-state-on',  attunedBtn.dataset.on === 'true');
      if (equippedBtn) equippedBtn.classList.toggle('inventory-state-on', equippedBtn.dataset.on === 'true');
    };
    sync();

    if (requiresEl) {
      requiresEl.addEventListener('change', () => {
        if (!requiresEl.checked && attunedBtn) attunedBtn.dataset.on = 'false';
        sync();
      });
    }
    if (equipableEl) {
      equipableEl.addEventListener('change', () => {
        if (!equipableEl.checked && equippedBtn) equippedBtn.dataset.on = 'false';
        sync();
      });
    }
    if (attunedBtn) {
      attunedBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const turningOn = attunedBtn.dataset.on !== 'true';
        attunedBtn.dataset.on = turningOn ? 'true' : 'false';
        if (turningOn && requiresEl && !requiresEl.checked) {
          requiresEl.checked = true;
          requiresEl.dispatchEvent(new Event('change'));
        }
        sync();
      });
    }
    if (equippedBtn) {
      equippedBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const turningOn = equippedBtn.dataset.on !== 'true';
        equippedBtn.dataset.on = turningOn ? 'true' : 'false';
        if (turningOn && equipableEl && !equipableEl.checked) {
          equipableEl.checked = true;
          equipableEl.dispatchEvent(new Event('change'));
        }
        sync();
      });
    }
  }

  function serializeDescHTML(descEl) {
    if (!descEl) return '';
    return descEl.innerHTML
        .replace(/<div><br\s*\/?><\/div>/gi, '<br>')
        .replace(/<\/div><div>/gi, '<br>')
        .replace(/<div>/gi, '<br>').replace(/<\/div>/gi, '')
        .replace(/<p><br\s*\/?><\/p>/gi, '<br>')
        .replace(/<\/p><p>/gi, '<br>')
        .replace(/<p>/gi, '<br>').replace(/<\/p>/gi, '')
        .trim().replace(/^<br\s*\/?>/, '');
  }

  function wireDescLinkEditor(ov, prefix) {
    const descEditor = ov.querySelector(`#${prefix}-desc`);
    const linkBtn    = ov.querySelector(`#${prefix}-link-btn`);
    const linkMini   = ov.querySelector(`#${prefix}-link-mini`);
    const linkUrl    = ov.querySelector(`#${prefix}-link-url`);
    const cancelBtn  = ov.querySelector(`#${prefix}-link-cancel-mini`);
    const confirmBtn = ov.querySelector(`#${prefix}-link-confirm`);
    if (!descEditor || !linkBtn || !linkMini || !linkUrl) return () => {};

    try { document.execCommand('defaultParagraphSeparator', false, 'br'); } catch(e) {}

    let savedRange = null;
    let linkTipEl  = null;

    function showLinkBtnTip(text) {
        hideLinkBtnTip();
        linkTipEl = document.createElement('div');
        linkTipEl.className = 'text-tooltip';
        linkTipEl.textContent = text;
        linkTipEl.style.opacity = '0';
        linkTipEl.style.transition = 'opacity 0.15s ease';
        document.body.appendChild(linkTipEl);
        const r = linkBtn.getBoundingClientRect();
        linkTipEl.style.left = (r.left + r.width / 2 - linkTipEl.offsetWidth / 2) + 'px';
        linkTipEl.style.top  = (r.top - linkTipEl.offsetHeight - 6) + 'px';
        linkTipEl.offsetHeight;
        linkTipEl.style.opacity = '1';
    }

    function hideLinkBtnTip() {
        if (linkTipEl) {
            const el = linkTipEl; linkTipEl = null;
            el.style.opacity = '0';
            el.addEventListener('transitionend', () => el.remove(), { once: true });
            setTimeout(() => el.remove(), 200);
        }
    }

    function findLinkInRange(range) {
        let node = range.startContainer;
        while (node && node !== descEditor) { if (node.nodeName === 'A') return node; node = node.parentNode; }
        node = range.endContainer;
        while (node && node !== descEditor) { if (node.nodeName === 'A') return node; node = node.parentNode; }
        for (const a of descEditor.querySelectorAll('a')) {
            if (range.intersectsNode(a)) return a;
        }
        return null;
    }

    function getEditorRange() {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
        const range = sel.getRangeAt(0);
        if (!descEditor.contains(range.commonAncestorContainer)) return null;
        return range;
    }

    function updateLinkBtn() {
        const range = getEditorRange();
        linkBtn.classList.toggle('bag-link-btn-inactive', !range);
    }
    document.addEventListener('selectionchange', updateLinkBtn);

    linkBtn.addEventListener('mouseenter', () => {
        const range = getEditorRange();
        let tip;
        if (!range)                      tip = 'Highlight text and use this button to add a link to it';
        else if (findLinkInRange(range)) tip = 'Edit text link';
        else                             tip = 'Add a link to the highlighted text';
        showLinkBtnTip(tip);
    });
    linkBtn.addEventListener('mouseleave', hideLinkBtnTip);

    linkBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const range = getEditorRange();
        savedRange = range ? range.cloneRange() : null;
    });

    linkBtn.addEventListener('click', () => {
        if (!savedRange) return;
        const existingLink = findLinkInRange(savedRange);
        linkUrl.value = existingLink ? existingLink.href : '';
        linkMini.classList.remove('bag-link-mini-hidden');
        linkUrl.focus();
        linkUrl.select();
    });

    cancelBtn?.addEventListener('click', () => {
        linkMini.classList.add('bag-link-mini-hidden');
    });

    confirmBtn?.addEventListener('click', () => {
        const url = linkUrl.value.trim();
        if (!url) { linkUrl.style.borderColor = 'rgba(255,107,107,.5)'; return; }
        linkUrl.style.borderColor = '';
        if (!savedRange) { linkMini.classList.add('bag-link-mini-hidden'); return; }

        const selectedText = savedRange.toString() || url;
        const existingLink = findLinkInRange(savedRange);
        const newA = document.createElement('a');
        newA.href = url; newA.target = '_blank'; newA.rel = 'noopener';
        newA.textContent = selectedText;

        const selectionWithinLink = existingLink
            && existingLink.contains(savedRange.startContainer)
            && existingLink.contains(savedRange.endContainer);

        if (selectionWithinLink) {
            const linkText = existingLink.textContent;
            const measureRange = document.createRange();
            measureRange.selectNodeContents(existingLink);
            measureRange.setEnd(savedRange.startContainer, savedRange.startOffset);
            const beforeLen = measureRange.toString().length;
            const afterLen  = linkText.length - beforeLen - selectedText.length;

            const frag = document.createDocumentFragment();
            if (beforeLen > 0) frag.appendChild(document.createTextNode(linkText.substring(0, beforeLen)));
            frag.appendChild(newA);
            if (afterLen  > 0) frag.appendChild(document.createTextNode(linkText.substring(beforeLen + selectedText.length)));
            existingLink.parentNode.replaceChild(frag, existingLink);
        } else {
            savedRange.deleteContents();
            savedRange.insertNode(newA);
        }

        const sel = window.getSelection();
        const after = document.createRange();
        after.setStartAfter(newA); after.collapse(true);
        sel.removeAllRanges(); sel.addRange(after);
        descEditor.focus();

        linkMini.classList.add('bag-link-mini-hidden');
        savedRange = null;
        updateLinkBtn();
    });

    linkUrl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') confirmBtn?.click();
        if (e.key === 'Escape') linkMini.classList.add('bag-link-mini-hidden');
    });

    return () => {
        document.removeEventListener('selectionchange', updateLinkBtn);
        hideLinkBtnTip();
    };
  }

  function showAddOverlay() {
    let ovEl = document.getElementById('bag-add-ov');
    if (ovEl) { ovEl._linkCleanup?.(); ovEl.remove(); if (activeFc) destroyFabricCanvas(activeFc); return; }

    ovCat = 'Consumables';
    const S = GCELL * GRID;

    const catBtns = Object.keys(CAT).map(k => {
      const c = CAT[k].c;
      const sel = k === ovCat;
      return `<button class="text-label bag-overview-category${sel ? ' on' : ''}" data-cat="${k}" style="${sel ? 'background:rgba(' + c + ',.12);border-color:rgba(' + c + ',.3);color:rgba(' + c + ',.8)' : ''}">` +
        (k.length > 12 ? k.split(' ')[0] : k) + '</button>';
    }).join('');

    const ov = document.createElement('div');
    ov.className = 'bag-overview'; ov.id = 'bag-add-ov';
    ov.innerHTML = `<div class="bag-overview-card bag-overview-wide">
      <div class="bag-overview-title text-md">Add Item</div>
      <div class="bag-overview-layout">
        <div class="bag-overview-left">
          <div><div class="bag-overview-label text-label">Name</div><input class="bag-overview-input text-body" id="bag-overview-name" placeholder="Item name..."></div>
          <div><div class="bag-overview-label text-label">Type</div><div class="bag-overview-categories" id="bag-overview-cats">${catBtns}</div></div>
          ${bagTogglesHTML('bag-overview', false, false, false, false)}
          <div><div class="bag-overview-label text-label">Uses</div><div class="uses-field" id="bag-overview-uses"></div></div>
          <div id="bag-overview-recharge">${buildRechargeFieldHTML(null)}</div>
          <div>
            <div class="bag-overview-label-row">
              <div class="bag-overview-label text-label">Description (optional)</div>
              <button class="bag-overview-link-btn bag-link-btn-inactive text-body-sm" id="bag-overview-link-btn" type="button">⎘ link</button>
            </div>
            <div class="bag-overview-link-mini bag-link-mini-hidden" id="bag-overview-link-mini">
              <input class="bag-overview-input text-body" id="bag-overview-link-url" placeholder="https://...">
              <div class="bag-overview-link-mini-btns">
                <button class="bag-overview-link-cancel-mini text-body-sm" id="bag-overview-link-cancel-mini" type="button">Cancel</button>
                <button class="bag-overview-link-confirm text-body-sm" id="bag-overview-link-confirm" type="button">Insert</button>
              </div>
            </div>
            <div class="bag-overview-textarea bag-overview-desc-editor text-body" id="bag-overview-desc" contenteditable="true" spellcheck="false"></div>
          </div>
          <div class="bag-overview-btns">
            <button class="bag-overview-btn bag-overview-cancel text-body" id="bag-overview-cancel">Cancel</button>
            <button class="bag-overview-btn bag-overview-save text-body" id="bag-overview-save">Add to bag</button>
          </div>
        </div>
        <div class="bag-overview-right">
          <div class="bag-overview-label text-label">Draw your item</div>
          <div class="bag-overview-canvas-wrap">
            <div class="bag-overview-draw-area" style="width:${S}px;height:${S}px">
              <canvas id="bag-overview-cv" width="${S}" height="${S}"></canvas>
              <div class="bag-overview-grid-wrap" id="bag-overview-go"></div>
            </div>
            ${toolButtonsHTML('bag-overview')}
            <div class="bag-overview-detail em text-body-sm" id="bag-overview-det">Draw to set shape</div>
          </div>
        </div>
      </div>
    </div>`;
    document.body.appendChild(ov);

    ov._linkCleanup = wireDescLinkEditor(ov, 'bag-overview');

    const bovUsesKey = 'bag_add_uses_temp';
    localStorage.setItem(bovUsesKey, '[]');
    import('./appManager.js').then(({ initUsesField }) => {
        initUsesField(document.getElementById('bag-overview-uses'), bovUsesKey);
    });
    wireRechargeField(document.getElementById('bag-overview-recharge'), document.getElementById('bag-overview-uses'));

    loadFabric().then(() => {
      const cc = CAT[ovCat]?.c || DEF.c;
      const fc = setupFabricCanvas('bag-overview-cv', 'bag-overview-go', cc);

      fc.on('path:created', () => { if (!fc._isEraserActive) detectFabricCells(fc, 'bag-overview-go', CAT[ovCat]?.c || DEF.c); });
      fc.on('object:modified', () => detectFabricCells(fc, 'bag-overview-go', CAT[ovCat]?.c || DEF.c));

      wireToolButtons(fc, 'bag-overview', 'bag-overview-go', () => CAT[ovCat]?.c || DEF.c);
      wireBagToggles('bag-overview');

      ov.querySelectorAll('.bag-overview-category').forEach(b => b.addEventListener('click', () => {
        ovCat = b.dataset.cat;
        ov.querySelectorAll('.bag-overview-category').forEach(x => { x.classList.remove('on'); x.style.background = ''; x.style.borderColor = ''; x.style.color = ''; });
        b.classList.add('on');
        const nc = CAT[ovCat]?.c || DEF.c;
        b.style.background = 'rgba(' + nc + ',.12)'; b.style.borderColor = 'rgba(' + nc + ',.3)'; b.style.color = 'rgba(' + nc + ',.8)';
        if (fc.isDrawingMode && fc.freeDrawingBrush) {
          fc.freeDrawingBrush.color = 'rgba(' + nc + ',.65)';
        }
        fc.getObjects().forEach(obj => {
          if (!obj._isEraser) obj.set({ stroke: 'rgba(' + nc + ',.65)' });
        });
        fc.wrapperEl.style.border = '2px solid rgba(' + nc + ',.25)';
        detectFabricCells(fc, 'bag-overview-go', nc);
        updateDrawCursor(fc);
        fabric.Object.prototype.set({
          cornerColor: 'rgba(' + nc + ',0.8)',
          borderColor: 'rgba(' + nc + ',0.4)',
        });
        fc.getObjects().forEach(obj => obj.set({
          cornerColor: 'rgba(' + nc + ',0.8)',
          borderColor: 'rgba(' + nc + ',0.4)',
        }));
        const sel = fc.getActiveObject();
        if (sel) { fc.discardActiveObject(); fc.setActiveObject(sel); }
        fc.renderAll();
      }));

      document.getElementById('bag-overview-cancel').onclick = () => { ov._linkCleanup?.(); destroyFabricCanvas(fc); localStorage.removeItem(bovUsesKey); ov.remove(); };

      document.getElementById('bag-overview-save').onclick = async () => {
        const name = document.getElementById('bag-overview-name').value.trim();
        if (!name) { document.getElementById('bag-overview-name').style.borderColor = 'rgba(255,107,107,.5)'; return; }
        if (!rechargeFieldIsValid(document.getElementById('bag-overview-recharge'))) return;
        const oc = detectFabricCells(fc, 'bag-overview-go', CAT[ovCat]?.c || DEF.c);
        if (!oc.length) { document.getElementById('bag-overview-det').textContent = 'Please draw something'; document.getElementById('bag-overview-det').style.color = '#ff6b6b'; return; }
        if (!oc._connected) { return; }

        let r1 = GRID, r2 = -1, c1 = GRID, c2 = -1;
        oc.forEach(o => { if (o.r < r1) r1 = o.r; if (o.r > r2) r2 = o.r; if (o.c < c1) c1 = o.c; if (o.c > c2) c2 = o.c; });
        const gw = c2 - c1 + 1, gh = r2 - r1 + 1;
        const cellImgs = exportFabricCells(fc, oc, r1, c1);
        const fabricData = JSON.stringify(fc.toJSON());
        const cells = oc.map(o => ({ r: o.r - r1, c: o.c - c1 }));
        const descEl = document.getElementById('bag-overview-desc');
        const desc = serializeDescHTML(descEl);
        const reqAttune = document.getElementById('bag-overview-attune').checked;
        const equipable = document.getElementById('bag-overview-equip').checked;
        const attuned = reqAttune && document.getElementById('bag-overview-attuned-btn')?.dataset.on === 'true';
        const equipped = equipable && document.getElementById('bag-overview-equipped-btn')?.dataset.on === 'true';

        const { appManager } = await import('./appManager.js');
        const uses = JSON.parse(localStorage.getItem(bovUsesKey) || '[]');
        localStorage.removeItem(bovUsesKey);
        _suppressRender = true;
        try {
          const newId = appManager.saveBlock('tab6', name, desc, [], uses, [], ovCat, null, null, {
            requiresAttunement: reqAttune, equipable, attuned, equipped,
            bagGW: gw, bagGH: gh, bagCells: cells, bagCellImgs: cellImgs, bagFabricData: fabricData,
            recharge: readRechargeField(document.getElementById('bag-overview-recharge')),
          });

          ov._linkCleanup?.(); destroyFabricCanvas(fc); ov.remove();

          const newBlocks = JSON.parse(localStorage.getItem('userBlocks_tab6') || '[]');
          const newBlock = newBlocks.find(nb => nb.id === newId);
          if (newBlock && engine) {
            const items = processBlocks([newBlock]);
            const itm = items[0];
            currentItems.push(itm);
            const pw = itm.bb.gw * currentUnit;
            const tl = PAD + 10, tr = containerW - PAD - 10;
            const x = tl + pw / 2 + Math.random() * (tr - tl - pw);
            const y = -itm.bb.gh * currentUnit - 20;
            const bd = makeBody(itm, x, y, currentUnit);
            Matter.Body.setAngle(bd, Math.random() * 0.2 - 0.1);
            bd._item = itm; itemBodies.push(bd); Matter.Composite.add(engine.world, bd);
            const el = mkEl(itm, currentUnit);
            document.getElementById('bag-il').appendChild(el); itemElements.push(el);
            const allBlocks = JSON.parse(localStorage.getItem('userBlocks_tab6') || '[]');
            const fb = document.querySelector('.bag-filter-bar');
            if (fb) { fb.outerHTML = buildFilterHTML(allBlocks); wireFilterBar(); }
          }
        } finally {
          // Keep render suppressed through the current event loop + microtasks,
          // catching any async re-render triggers caused by saveBlock — but
          // always reset it, even if something above threw.
          requestAnimationFrame(() => { _suppressRender = false; });
        }
      };
    });
  }

  function showEditOverlay(item) {
    let ovEl = document.getElementById('bag-edit-ov');
    if (ovEl) { ovEl.remove(); if (activeFc) destroyFabricCanvas(activeFc); }

    const b = item.block;
    const currentType = Array.isArray(b.blockType) ? b.blockType[0] : (b.blockType || '');
    ovCat = currentType || 'Consumables';
    const S = GCELL * GRID;

    const catBtns = Object.keys(CAT).map(k => {
      const c = CAT[k].c;
      const sel = k === currentType;
      return `<button class="text-label bag-overview-category${sel ? ' on' : ''}" data-cat="${k}" style="${sel ? 'background:rgba(' + c + ',.12);border-color:rgba(' + c + ',.3);color:rgba(' + c + ',.8)' : ''}">` +
        (k.length > 12 ? k.split(' ')[0] : k) + '</button>';
    }).join('');

    const ov = document.createElement('div');
    ov.className = 'bag-overview'; ov.id = 'bag-edit-ov';
    ov.innerHTML = `<div class="bag-overview-card bag-overview-wide">
      <div class="bag-overview-title text-md">Edit Item</div>
      <div class="bag-overview-layout">
        <div class="bag-overview-left">
          <div><div class="bag-overview-label text-label">Name</div><input class="bag-overview-input text-body" id="bag-edit-name" value="${b.title.replace(/"/g, '&quot;')}"></div>
          <div><div class="bag-overview-label text-label">Type</div><div class="bag-overview-categories" id="bag-edit-cats">${catBtns}</div></div>
          ${bagTogglesHTML('bag-edit', b.requiresAttunement, b.equipable, b.attuned, b.equipped)}
          <div><div class="bag-overview-label text-label">Uses</div><div class="uses-field" id="bag-edit-uses"></div></div>
          <div id="bag-edit-recharge">${buildRechargeFieldHTML(b.recharge)}</div>
          <div>
            <div class="bag-overview-label-row">
              <div class="bag-overview-label text-label">Description</div>
              <button class="bag-overview-link-btn bag-link-btn-inactive text-body-sm" id="bag-edit-link-btn" type="button">⎘ link</button>
            </div>
            <div class="bag-overview-link-mini bag-link-mini-hidden" id="bag-edit-link-mini">
              <input class="bag-overview-input text-body" id="bag-edit-link-url" placeholder="https://...">
              <div class="bag-overview-link-mini-btns">
                <button class="bag-overview-link-cancel-mini text-body-sm" id="bag-edit-link-cancel-mini" type="button">Cancel</button>
                <button class="bag-overview-link-confirm text-body-sm" id="bag-edit-link-confirm" type="button">Insert</button>
              </div>
            </div>
            <div class="bag-overview-textarea bag-overview-desc-editor text-body" id="bag-edit-desc" contenteditable="true" spellcheck="false"></div>
          </div>
          <div class="bag-overview-btns">
            <button class="bag-overview-btn bag-overview-cancel text-body" id="bag-edit-cancel">Cancel</button>
            <button class="bag-overview-btn bag-overview-save text-body" id="bag-edit-save">Save changes</button>
          </div>
        </div>
        <div class="bag-overview-right">
          <div class="bag-overview-label text-label">Redraw item (leave blank to keep current)</div>
          <div class="bag-overview-canvas-wrap">
            <div class="bag-overview-draw-area" style="width:${S}px;height:${S}px">
              <canvas id="bag-edit-cv" width="${S}" height="${S}"></canvas>
              <div class="bag-overview-grid-wrap" id="bag-edit-go"></div>
            </div>
            ${toolButtonsHTML('bag-edit')}
            <div class="bag-overview-detail em text-body-sm" id="bag-edit-det">Draw to change shape</div>
          </div>
        </div>
      </div>
    </div>`;
    document.body.appendChild(ov);

    // ── Description editor — set initial content & link button ────────
    const bevDescEditor = document.getElementById('bag-edit-desc');
    bevDescEditor.innerHTML = b.text || '';
    ov._linkCleanup = wireDescLinkEditor(ov, 'bag-edit');

    const bevUsesKey = 'bag_edit_uses_temp';
    localStorage.setItem(bevUsesKey, JSON.stringify(b.uses || []));
    import('./appManager.js').then(({ initUsesField }) => {
        initUsesField(document.getElementById('bag-edit-uses'), bevUsesKey);
    });
    wireRechargeField(document.getElementById('bag-edit-recharge'), document.getElementById('bag-edit-uses'));

    loadFabric().then(() => {
      const cc = CAT[ovCat]?.c || DEF.c;
      const fc = setupFabricCanvas('bag-edit-cv', 'bag-edit-go', cc);

      if (b.bagFabricData) {
        fc.loadFromJSON(b.bagFabricData, () => {
          fc.backgroundColor = '';
          fc.getObjects().forEach(obj => obj.set({ strokeUniform: true }));
          fc.renderAll();
          detectFabricCells(fc, 'bag-edit-go', cc);
        });
      } else if (b.bagCellImgs && b.bagCells && b.bagCells.length) {
        let loaded = 0;
        const total = b.bagCells.length;
        b.bagCells.forEach(c => {
          const key = c.r + ',' + c.c;
          const src = b.bagCellImgs[key];
          if (!src) { loaded++; return; }
          fabric.Image.fromURL(src, (img) => {
            img.set({ left: c.c * GCELL, top: c.r * GCELL, scaleX: 1, scaleY: 1 });
            fc.add(img);
            loaded++;
            if (loaded >= total) {
              fc.renderAll();
              detectFabricCells(fc, 'bag-edit-go', cc);
            }
          });
        });
      }

      fc.on('path:created', () => { if (!fc._isEraserActive) detectFabricCells(fc, 'bag-edit-go', CAT[ovCat]?.c || DEF.c); });
      fc.on('object:modified', () => detectFabricCells(fc, 'bag-edit-go', CAT[ovCat]?.c || DEF.c));

      wireToolButtons(fc, 'bag-edit', 'bag-edit-go', () => CAT[ovCat]?.c || DEF.c);
      wireBagToggles('bag-edit');

      ov.querySelectorAll('.bag-overview-category').forEach(btn => btn.addEventListener('click', () => {
        ovCat = btn.dataset.cat;
        ov.querySelectorAll('.bag-overview-category').forEach(x => { x.classList.remove('on'); x.style.background = ''; x.style.borderColor = ''; x.style.color = ''; });
        btn.classList.add('on');
        const nc = CAT[ovCat]?.c || DEF.c;
        btn.style.background = 'rgba(' + nc + ',.12)'; btn.style.borderColor = 'rgba(' + nc + ',.3)'; btn.style.color = 'rgba(' + nc + ',.8)';
        if (fc.isDrawingMode && fc.freeDrawingBrush) fc.freeDrawingBrush.color = 'rgba(' + nc + ',.65)';
        fc.getObjects().forEach(obj => {
          if (!obj._isEraser) obj.set({ stroke: 'rgba(' + nc + ',.65)' });
        });
        fc.wrapperEl.style.border = '2px solid rgba(' + nc + ',.25)';
        detectFabricCells(fc, 'bag-edit-go', nc);
        updateDrawCursor(fc);
        fabric.Object.prototype.set({
          cornerColor: 'rgba(' + nc + ',0.8)',
          borderColor: 'rgba(' + nc + ',0.4)',
        });
        fc.getObjects().forEach(obj => obj.set({
          cornerColor: 'rgba(' + nc + ',0.8)',
          borderColor: 'rgba(' + nc + ',0.4)',
        }));
        const sel = fc.getActiveObject();
        if (sel) { fc.discardActiveObject(); fc.setActiveObject(sel); }
        fc.renderAll();
      }));

      document.getElementById('bag-edit-cancel').onclick = () => { ov._linkCleanup?.(); destroyFabricCanvas(fc); localStorage.removeItem(bevUsesKey); ov.remove(); };

      document.getElementById('bag-edit-save').onclick = async () => {
        const name = document.getElementById('bag-edit-name').value.trim();
        if (!name) { document.getElementById('bag-edit-name').style.borderColor = 'rgba(255,107,107,.5)'; return; }
        if (!rechargeFieldIsValid(document.getElementById('bag-edit-recharge'))) return;
        const descEl = document.getElementById('bag-edit-desc');
        const desc = serializeDescHTML(descEl);
        const reqAttune = document.getElementById('bag-edit-attune').checked;
        const equipable = document.getElementById('bag-edit-equip').checked;
        const attuned = reqAttune && document.getElementById('bag-edit-attuned-btn')?.dataset.on === 'true';
        const equipped = equipable && document.getElementById('bag-edit-equipped-btn')?.dataset.on === 'true';

        const oc = detectFabricCells(fc, 'bag-edit-go', CAT[ovCat]?.c || DEF.c);
        if (oc.length > 0 && !oc._connected) { return; }
        let extras = {
          requiresAttunement: reqAttune, equipable, attuned, equipped,
          recharge: readRechargeField(document.getElementById('bag-edit-recharge')),
        };

        if (oc.length > 0) {
          let r1 = GRID, r2 = -1, c1 = GRID, c2 = -1;
          oc.forEach(o => { if (o.r < r1) r1 = o.r; if (o.r > r2) r2 = o.r; if (o.c < c1) c1 = o.c; if (o.c > c2) c2 = o.c; });
          extras.bagGW = c2 - c1 + 1; extras.bagGH = r2 - r1 + 1;
          extras.bagCellImgs = exportFabricCells(fc, oc, r1, c1);
          extras.bagCells = oc.map(o => ({ r: o.r - r1, c: o.c - c1 }));
          extras.bagFabricData = JSON.stringify(fc.toJSON());
        } else {
          if (b.bagGW) extras.bagGW = b.bagGW;
          if (b.bagGH) extras.bagGH = b.bagGH;
          if (b.bagCells) extras.bagCells = b.bagCells;
          if (b.bagCellImgs) extras.bagCellImgs = b.bagCellImgs;
        }

        const { appManager } = await import('./appManager.js');
        const uses = JSON.parse(localStorage.getItem(bevUsesKey) || '[]');
        localStorage.removeItem(bevUsesKey);
        appManager.saveBlock('tab6', name, desc, b.tags || [], uses, [], ovCat, b.id, b.timestamp, extras);
        ov._linkCleanup?.(); destroyFabricCanvas(fc); ov.remove();

        const idx = currentItems.findIndex(ci => ci.block.id === b.id);
        const updatedBlocks = JSON.parse(localStorage.getItem('userBlocks_tab6') || '[]');
        const updatedBlock = updatedBlocks.find(nb => nb.id === b.id);
        if (idx !== -1 && updatedBlock) {
          const newItems = processBlocks([updatedBlock]);
          currentItems[idx] = newItems[0];
          const oldEl = itemElements[idx];
          const newEl = mkEl(currentItems[idx], currentUnit);
          newEl.style.left = oldEl.style.left; newEl.style.top = oldEl.style.top; newEl.style.transform = oldEl.style.transform;
          oldEl.replaceWith(newEl); itemElements[idx] = newEl;
          if (oc.length > 0) {
            const oldBody = itemBodies[idx];
            const pos = { x: oldBody.position.x, y: oldBody.position.y };
            const angle = oldBody.angle;
            Matter.Composite.remove(engine.world, oldBody);
            const newBody = makeBody(currentItems[idx], pos.x, pos.y, currentUnit);
            Matter.Body.setAngle(newBody, angle); newBody._item = currentItems[idx];
            itemBodies[idx] = newBody; Matter.Composite.add(engine.world, newBody);
            itemBodies.forEach(bd => Matter.Sleeping.set(bd, false));
          } else { itemBodies[idx]._item = currentItems[idx]; }
          const fb = document.querySelector('.bag-filter-bar');
          if (fb) { fb.outerHTML = buildFilterHTML(updatedBlocks); wireFilterBar(); }
        }
      };
    });
  }

  function editItemById(blockId) {
    const all = JSON.parse(localStorage.getItem('userBlocks_tab6') || '[]');
    const block = all.find(b => b.id === blockId);
    if (!block) return;
    showEditOverlay({ block });
  }

  // Refresh use circles from storage without re-rendering the bag
  // (so items don't drop back in after a rest recharges them).
  const syncUses = () => {
    let stored = [];
    try { stored = JSON.parse(localStorage.getItem('userBlocks_tab6') || '[]'); } catch { return; }
    const byId = new Map(stored.map(b => [b.id, b]));
    currentItems.forEach(item => {
      const fresh = byId.get(item.block.id);
      if (fresh) item.block.uses = Array.isArray(fresh.uses) ? [...fresh.uses] : [];
    });
    // Update the open preview card, if any
    if (popOpenId) {
      const uses = byId.get(popOpenId)?.uses || [];
      document.querySelectorAll('#bag-pl .block-uses .circle').forEach((c, i) => {
        c.classList.toggle('unfilled', uses[i] === true);
      });
    }
  };

  // Clicking a use circle saves to storage — mirror it into the bag's in-memory
  // copy so the popup shows the right state when reopened
  document.addEventListener('blockUsesChanged', e => {
    if (e.detail?.tab !== 'tab6') return;
    const item = currentItems.find(ci => ci.block.id === e.detail.blockId);
    if (item) item.block.uses = [...e.detail.uses];
  });

  return { render, isEnabled, showAddOverlay, editItemById, syncUses };
})();
