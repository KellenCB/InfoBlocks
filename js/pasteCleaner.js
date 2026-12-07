// pasteCleaner.js — one paste cleaner for every editable text box in the app.
//
// Rich text boxes (block bodies, session log body, board notes, bag descriptions)
// keep only the formatting the text toolbar can create:
//   bold, italic, underline, lists, line breaks and links.
// Everything else (CSS, fonts, colours, headings, tables, images, scripts…)
// is reduced to its plain text. All other editable fields (titles, properties,
// board subheaders…) paste as plain text only.

// Editors that allow rich formatting. Any other contenteditable gets plain text.
const RICH_EDITORS = [
    '.inline-edit-body',
    '.notes-edit-body',
    '#session_viewer_body',
    '.board-section-notes',
    '.bag-overview-desc-editor',
].join(', ');

// Tags kept as-is (attributes stripped, except a safe href on links)
const KEEP_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'UL', 'OL', 'LI', 'A']);

// Tags removed completely, including their contents
const DROP_TAGS = new Set([
    'STYLE', 'SCRIPT', 'NOSCRIPT', 'TEMPLATE', 'META', 'LINK', 'TITLE', 'HEAD',
    'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'CANVAS', 'VIDEO', 'AUDIO',
    'IMG', 'PICTURE', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'FORM',
]);

// Block-level tags that are unwrapped but followed by a line break,
// so paragraphs / headings / table rows don't run together
const BLOCK_TAGS = new Set([
    'P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TR', 'BLOCKQUOTE',
    'PRE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'ADDRESS', 'DT', 'DD',
]);

const SAFE_HREF = /^(https?:|mailto:)/i;

const escapeText = s => s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r?\n/g, '<br>');

// Copy `src`'s children into `dest`, keeping only allowed formatting.
function cleanChildren(src, dest, doc) {
    src.childNodes.forEach(node => {
        if (node.nodeType === Node.TEXT_NODE) {
            dest.appendChild(doc.createTextNode(node.nodeValue));
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return; // comments etc.

        const tag = node.tagName.toUpperCase();
        if (DROP_TAGS.has(tag)) return;

        if (KEEP_TAGS.has(tag)) {
            if (tag === 'A') {
                const href = (node.getAttribute('href') || '').trim();
                if (!SAFE_HREF.test(href)) { cleanChildren(node, dest, doc); return; }
                const a = doc.createElement('a');
                a.setAttribute('href', href);
                cleanChildren(node, a, doc);
                dest.appendChild(a);
                return;
            }
            const el = doc.createElement(tag.toLowerCase());
            cleanChildren(node, el, doc);
            dest.appendChild(el);
            return;
        }

        // Anything else: keep its text, drop the element itself
        cleanChildren(node, dest, doc);
        if (BLOCK_TAGS.has(tag) && dest.lastChild?.nodeName !== 'BR') {
            dest.appendChild(doc.createElement('br'));
        } else if (tag === 'TD' || tag === 'TH') {
            dest.appendChild(doc.createTextNode(' ')); // keep table cells apart
        }
    });
}

// Clean clipboard HTML into the app's allowed formatting.
// DOMParser is used so nothing in the pasted HTML runs or loads while cleaning.
export function cleanPastedHTML(html) {
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const out = document.createElement('div');
    cleanChildren(parsed.body, out, document);
    // Drop a trailing line break left by the last paragraph
    while (out.lastChild?.nodeName === 'BR') out.lastChild.remove();
    return out.innerHTML;
}

// Handle a paste event on an editable element. Returns true if handled.
export function handlePaste(e) {
    const target = e.target.closest?.('[contenteditable="true"]');
    if (!target || !e.clipboardData) return false;

    // Files / images only (no text) — block them, nothing to insert
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    e.preventDefault();
    if (!html && !text) return true;

    if (target.closest(RICH_EDITORS)) {
        const cleaned = html ? cleanPastedHTML(html) : escapeText(text);
        if (cleaned) document.execCommand('insertHTML', false, cleaned);
    } else {
        document.execCommand('insertText', false, text);
    }
    return true;
}

// One listener for the whole app. Editors with their own paste handler
// (the text toolbar) call handlePaste themselves; this skips them.
export function initPasteCleaner() {
    document.addEventListener('paste', e => {
        if (e.defaultPrevented) return;
        handlePaste(e);
    });
}
