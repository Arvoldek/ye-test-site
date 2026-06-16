/*
 * Inlines the canonical sidebar (partials/sidebar.html) into every page so the menu
 * lives in one place. Output is plain static HTML — no server or client runtime — so
 * it works on the component-test webserver and on a static host like GitHub Pages.
 *
 * The partial uses a {{base}} token for every internal link; this script replaces it
 * with the relative prefix from each page back to the site root ("" for root pages,
 * "../../" for pages/softnav/...). Relative links stay correct under any base path,
 * which is what keeps a GitHub Pages project site (served under /<repo>/) working.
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

/** Relative prefix from a page back to the site root: "" at root, "../../" deeper. */
const baseFor = (file) => {
    const rel = path.relative(path.dirname(file), SITE_DIR);
    return rel === '' ? '' : `${rel.split(path.sep).join('/')}/`;
};

/**
 * Wraps the rendered menu in marker comments. The partial is stored verbatim from the
 * canonical index.html menu — first line unindented, children carrying their natural
 * 12/16-space indentation — so prepending pad to the first line drops it cleanly into
 * each page's 12-space menu slot, byte-identical to the canonical menu.
 */
const wrap = (rendered, pad) =>
    `${pad}${MENU_START}\n${pad}${rendered}\n${pad}${MENU_END}`;

const processFile = (file) => {
    const html = fs.readFileSync(file, 'utf8');
    const rendered = partial.replaceAll('{{base}}', baseFor(file));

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
