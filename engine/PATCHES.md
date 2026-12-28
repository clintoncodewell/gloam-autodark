# Engine source

Dark Reader 4.9.138 `src/` (MIT, see LICENSE). Changes made here:

- `inject/index.ts` removed; `ext/src/content.ts` replaces it.
- `inject/dynamic-theme/index.ts`: the page-world proxy is always started by event, never by an inline script.
- `inject/dynamic-theme/network.ts`: rewritten as a single request and reply.
- `utils/network.ts`: the limit of 16 other sites was shared by every tab, so darkening degraded as you browsed. `ext/src/background.ts` now limits each page instead.
- `inject/dynamic-theme/css-rules.ts`: Safari's search for `border:` or `background:` also matched the end of custom properties such as `--topbar-border:`, which drew a border round every element on Stack Overflow. The fix avoids regular expression lookbehind, because Safari runs those patterns about 40 times slower.
- `stubs/`: paid-version activation removed.
- `inject/dynamic-theme/csp.ts` (new; used in `index.ts`, `style-manager.ts`, `adopted-style-manger.ts`, `stylesheet-proxy.ts`): when a page's `style-src` policy blocks our `<style>` elements, Safari gives them no sheet, so each is backed by an adopted sheet marked by its media text.
- `index.ts` `removeDynamicTheme`: also removes the shadow-root invert style.
- `utils/network.ts`: a cross-origin stylesheet that redirects is not followed, so a redirect cannot lead into a private network. A same-origin one is followed with the page's own credentials instead of being retried without them.
- `inject/dynamic-theme/css-import.ts` (new, used in `style-manager.ts`): `@import` keeps its `layer()`, `supports()` and media conditions, and unsupported ones are not requested.
- `inject/dynamic-theme/modify-css.ts`: arrows drawn from two rotated borders are coloured like text, not like dividing lines.
- `inject/dynamic-theme/csp.ts` `learnPolicy()`: one probe style, before anything else is inserted, finds out whether the page's policy covers inline styles. After that our `<style>` elements are inert (`type="text/plain"`), so a page sends at most about one policy report because of us.
- `inject/dynamic-theme/stylesheet-proxy.ts`: every change to `adoptedStyleSheets` by the page sends an event, so `csp.ts` can put our sheets back.
- `inject/dynamic-theme/index.ts` `watchForHeadSwap()`: a page that swaps in a new `<head>` keeps the static styles.
- `inject/dynamic-theme/stylesheet-proxy.ts`: the record of which page owns which adopted sheet outlives a proxy restart, and sheets the document adopted before the proxy started are recorded too, so later edits to them are still seen.
- `inject/dynamic-theme/style-manager.ts`: imports only for print or speech are not fetched.
- `inject/dynamic-theme/modify-css.ts`, `image.ts`, `stylesheet-proxy.ts`: icons no longer vanish where a page's policy blocks `blob:` and `data:` images; Safari's `filter()` image function recolours the page's own file instead. The policy check now also runs before cached image details are used.
- `inject/dynamic-theme/modify-css.ts`: when an image used by two rules fails to load, the second keeps the original instead of dropping the layer, which made the whole background invalid.
- `config/dynamic-theme-fixes.config`: Hacker News's `.votearrow` inversion removed; the arrow is now a mid grey that reads on dark, and inverting dimmed it.
- `inject/dynamic-theme/modify-colors.ts` `getColorOrigin()`: keeps a note of which page colour each of our colours was made from, so `ext/src` can read the author's colours back from a darkened page without switching our sheets off, which made Safari restyle and redraw the whole page. Two page colours that would come out the same are told apart by a step of at most 3 in blue.
- `inject/dynamic-theme/csp.ts`: the list of adopted sheets grows in place where it can (`adopt()` for sheets with no style element, and `place()` appends), and the `type` of a style element already in the page is not set again. Safari works out every style rule of the page again when the list is replaced or a sheet is taken out, and when that type is set: about 40 MB on GOV.UK each time.
