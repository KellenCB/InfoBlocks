// searchQuery.js — shared rules for the universal search bar (#uch-search)
//
//   "sword"    → anything containing "sword" (longsword, swords…)
//   "sword "   → trailing space: must END at a word boundary   (sword, longsword)
//   " sword"   → leading space: must START at a word boundary  (sword, swords)
//   " sword "  → both: the whole word "sword" only
//   Multi-word searches treat the phrase as one unit; any spacing between words matches.

// Raw search value, untrimmed so leading/trailing spaces are kept.
// Returns '' when the box is empty or only contains spaces.
export function getSearchQuery() {
    const raw = document.getElementById('uch-search')?.value || '';
    return raw.trim() ? raw : '';
}

const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Regex source (no flags) for a raw query, or '' if the query is empty.
// A "word character" is any letter or number in any language.
export function buildSearchPattern(raw) {
    const core = (raw || '').trim().replace(/\s+/g, ' ');
    if (!core) return '';
    const body = escapeRegex(core).replace(/ /g, '\\s+');
    const start = /^\s/.test(raw) ? '(?<![\\p{L}\\p{N}])' : '';
    const end   = /\s$/.test(raw) ? '(?![\\p{L}\\p{N}])'  : '';
    return start + body + end;
}

// RegExp for highlighting (global) or testing. Always case-insensitive + unicode.
// Returns null for an empty query.
export function buildSearchRegex(raw, global = false) {
    const pattern = buildSearchPattern(raw);
    return pattern ? new RegExp(`(${pattern})`, global ? 'giu' : 'iu') : null;
}

// Returns a function (text) => boolean. Empty query matches everything.
export function createSearchMatcher(raw) {
    const re = buildSearchRegex(raw);
    if (!re) return () => true;
    return text => re.test(text || '');
}
