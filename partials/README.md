# Shared sidebar menu

The left navigation menu lives in **one place** — [`sidebar.html`](sidebar.html) — and is
inlined into every page by [`build-menu.mjs`](build-menu.mjs). The output is plain static
HTML with no server-side or client-side runtime, so it works both on the component-test
webserver and on a pure static host such as GitHub Pages.

## Editing the menu

1. Edit `sidebar.html`. Use the `{{base}}` token in front of every **internal** link/asset
   (e.g. `href="{{base}}index3.html"`, `src="{{base}}dist/img/logo.png"`). Leave `#` anchors
   and absolute `http(s)://` URLs untouched.
2. Regenerate every page:

    ```sh
    cd tests/adopt-tests/component-tests/webserver
    npm run build:menu
    ```

That is the whole workflow — do **not** run Prettier on these pages (see below).

## How it works

- Each page wraps its menu region in `<!-- menu:start -->` / `<!-- menu:end -->` markers.
  The first build converts the original `<aside class="main-sidebar">…</aside>` block into
  these markers; later builds just refresh the content between them (idempotent).
- `{{base}}` is replaced per page with the relative path back to the site root — `""` for
  root pages, `"../../"` for `pages/softnav/…`. Because all links stay **relative**, they
  resolve correctly under any base path (this is what keeps a GitHub Pages project site,
  served under `/<repo>/`, working).
- The partial is stored verbatim from the canonical `index.html` menu (its natural
  4-space indentation), and the build injects it into each page's 12-space menu slot. The
  output is therefore byte-faithful to the canonical menu and consistent with the
  surrounding markup — no formatter required.

## Do not run Prettier here

These `ye-test-site` fixtures are intentionally 4-space-indented and are **not** governed
by the repo's Prettier config (which targets 2 spaces) — every committed page here is
already "dirty" by that config. Running `prettier -w` would rewrite all 4-space indentation
to 2 spaces, producing enormous, unrelated churn. Keep the menu in the existing 4-space
style (which `build:menu` does automatically) and leave formatting alone.

## Known exception

`pages/UI/buttons.html` contains **pre-existing malformed HTML** (an unbalanced
`</section>`) that predates this change. The centralized menu is still injected correctly;
fixing that page's unrelated markup is out of scope.
