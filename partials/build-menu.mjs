/*
 * Inlines the canonical sidebar (partials/sidebar.html) into every page so the menu
 * lives in one place. Output is plain static HTML — no server or client runtime — so
 * it works on the component-test webserver and on a static host like GitHub Pages.
 *
 * The rendered menu reproduces what each page had before centralization, so existing
 * selectors keep working:
 *   - hrefs are emitted as the SHORTEST page-relative path (e.g. "general.html",
 *     "../iframes/x.html", "pages/widgets.html" at the root) via path.relative, which
 *     is also what keeps a GitHub Pages project site (served under /<repo>/) working;
 *   - the link matching the current page gets "active" and its enclosing group(s) get
 *     "menu-open" + "active", so the current section is expanded just like before.
 *
 * In partials/sidebar.html every internal link/asset is written as {{base}}<root path>
 * (e.g. {{base}}pages/forms/general.html). {{base}} is a placeholder for the per-page
 * relative prefix and is the stable id used to locate the active link before rewriting.
 *
 * Run from anywhere:  node ye-test-site/partials/build-menu.mjs
 * It is idempotent: first run swaps each <aside class="main-sidebar">...</aside> for
 * marker comments; later runs refresh the content between the markers.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PARTIALS_DIR = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.dirname(PARTIALS_DIR);
const PARTIAL_FILE = path.join(PARTIALS_DIR, 'sidebar.html');

const MENU_START = '<!-- menu:start -->';
const MENU_END = '<!-- menu:end -->';
const ASIDE_START = '<aside class="main-sidebar';
const ASIDE_END = '</aside>';
const TREEVIEW_UL = '<ul class="nav nav-treeview">';

const partial = fs.readFileSync(PARTIAL_FILE, 'utf8').replace(/\n+$/, '');

/** Collects every .html file under the site, skipping the partials directory. */
const collectHtmlFiles = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);

        if (entry.isDirectory()) {
            return full === PARTIALS_DIR ? [] : collectHtmlFiles(full);
        }

        return entry.isFile() && entry.name.endsWith('.html') ? [full] : [];
    });

/** Site-root-relative POSIX path of a page, e.g. "index.html" or "pages/forms/x.html". */
const rootRelOf = (file) => path.relative(SITE_DIR, file).split(path.sep).join('/');

/** Shortest relative href from a page's directory to a root-relative target. */
const toRelativeHref = (pageDir, rootRel) =>
    path.posix.relative(`/${pageDir}`, `/${rootRel}`);

/** Strips the canonical (index.html) baked-in active/open state to a neutral menu. */
const neutralize = (html) =>
    html
        .replaceAll('nav-item menu-open', 'nav-item')
        .replaceAll('nav-link active', 'nav-link');

/** Appends a class word inside the single tag that starts at tagStart. */
const addClassInTag = (html, tagStart, word) => {
    const tagEnd = html.indexOf('>', tagStart);
    const tag = html.slice(tagStart, tagEnd);
    const updated = tag.replace(/class="([^"]*)"/, (match, cls) =>
        cls.split(/\s+/).includes(word) ? match : `class="${cls} ${word}"`
    );
    return html.slice(0, tagStart) + updated + html.slice(tagEnd);
};

/** Index of the <ul> tag that directly encloses idx, via backward tag balancing. */
const enclosingUlOpen = (html, idx) => {
    let depth = 0;
    let i = idx;
    for (;;) {
        const openUl = html.lastIndexOf('<ul', i);
        const closeUl = html.lastIndexOf('</ul>', i);
        if (openUl === -1) {
            return -1;
        }
        if (closeUl > openUl) {
            depth += 1;
            i = closeUl - 1;
        } else if (depth === 0) {
            return openUl;
        } else {
            depth -= 1;
            i = openUl - 1;
        }
    }
};

/**
 * Marks the link to the current page "active" and expands every enclosing treeview
 * group ("menu-open" on the group <li>, "active" on its toggle <a>). Returns the html
 * unchanged when the page has no link in the menu.
 */
const applyActiveState = (html, currentRootRel) => {
    const needle = `{{base}}${currentRootRel}"`;
    let from = 0;
    let leafStart = -1;
    for (;;) {
        const hrefIdx = html.indexOf(needle, from);
        if (hrefIdx === -1) {
            break;
        }
        const aStart = html.lastIndexOf('<a', hrefIdx);
        // Skip the brand logo link (class="brand-link"); only nav links get state.
        if (
            aStart !== -1 &&
            html.slice(aStart, html.indexOf('>', hrefIdx)).includes('nav-link')
        ) {
            leafStart = aStart;
            break;
        }
        from = hrefIdx + needle.length;
    }
    if (leafStart === -1) {
        return html;
    }

    html = addClassInTag(html, leafStart, 'active');

    let pos = leafStart;
    for (;;) {
        const ulIdx = enclosingUlOpen(html, pos);
        if (ulIdx === -1 || !html.startsWith(TREEVIEW_UL, ulIdx)) {
            break;
        }
        const groupLi = html.lastIndexOf('<li', ulIdx);
        if (groupLi === -1) {
            break;
        }
        html = addClassInTag(html, groupLi, 'menu-open');
        const groupToggle = html.indexOf('<a', groupLi);
        if (groupToggle !== -1) {
            html = addClassInTag(html, groupToggle, 'active');
        }
        pos = groupLi;
    }
    return html;
};

/** Rewrites every {{base}}<root path> token to the shortest relative href for the page. */
const renderHrefs = (html, pageDir) =>
    html.replace(/{{base}}([^"']*)/g, (_match, rootRel) =>
        toRelativeHref(pageDir, rootRel)
    );

/** Indents every non-empty line of a block by the given padding. */
const indentBlock = (block, pad) =>
    block
        .split('\n')
        .map((line) => (line === '' ? line : pad + line))
        .join('\n');

const wrap = (rendered, pad) =>
    `${pad}${MENU_START}\n${indentBlock(rendered, pad)}\n${pad}${MENU_END}`;

/** Builds the page-specific menu: active state + shortest relative hrefs. */
const renderMenu = (file) => {
    const rootRel = rootRelOf(file);
    const dir = path.posix.dirname(rootRel);
    const pageDir = dir === '.' ? '' : dir;
    const withState = applyActiveState(neutralize(partial), rootRel);
    return renderHrefs(withState, pageDir);
};

const processFile = (file) => {
    const html = fs.readFileSync(file, 'utf8');
    const rendered = renderMenu(file);

    const startIdx = html.indexOf(MENU_START);

    if (startIdx !== -1) {
        const endIdx = html.indexOf(MENU_END, startIdx);

        if (endIdx === -1) {
            throw new Error(`${file}: ${MENU_START} without matching ${MENU_END}`);
        }

        const lineStart = html.lastIndexOf('\n', startIdx) + 1;
        const pad = html.slice(lineStart, startIdx);
        const next =
            html.slice(0, lineStart) +
            wrap(rendered, pad) +
            html.slice(endIdx + MENU_END.length);

        if (next !== html) {
            fs.writeFileSync(file, next);
        }
        return 'refreshed';
    }

    const asideIdx = html.indexOf(ASIDE_START);

    if (asideIdx === -1) {
        return 'skipped';
    }

    const asideEnd = html.indexOf(ASIDE_END, asideIdx) + ASIDE_END.length;
    const lineStart = html.lastIndexOf('\n', asideIdx) + 1;
    const pad = html.slice(lineStart, asideIdx);
    const next = html.slice(0, lineStart) + wrap(rendered, pad) + html.slice(asideEnd);

    fs.writeFileSync(file, next);
    return 'converted';
};

const tally = { converted: 0, refreshed: 0, skipped: 0 };

for (const file of collectHtmlFiles(SITE_DIR)) {
    tally[processFile(file)] += 1;
}

// eslint-disable-next-line no-console
console.log(
    `Menu build: ${tally.converted} converted, ${tally.refreshed} refreshed, ${tally.skipped} skipped (no sidebar).`
);
