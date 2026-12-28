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
- `inject/dynamic-theme/csp.ts` `learnPolicy()`: the probe style sits in a closed shadow tree of its own. In the page's own list of sheets, Safari worked out the style of the whole page again when it arrived and again when it left (about 50 ms each on a long Wikipedia article).
- `inject/dynamic-theme/palette.ts`, `index.ts`: a colour's variable (`--darkreader-text-000000`) is written only when something reads it without a fallback: the site fix in use (`useColorVariables()`), or rules that hold the last theme's colours after a slider moved (`declareAllColors()`). Every rule we write already carries its colour as the fallback. Each variable written changed a property the whole page inherits, so Safari restyled every element once per new colour.
- `utils/throttle.ts` `createAsyncTasksQueue()`, `inject/dynamic-theme/stylesheet-modifier.ts`: while more image results are on their way, a rule waiting to be rewritten waits for them, up to 200 ms, so they go in together. Each rewrite changes a sheet in use, and Safari then restyles the whole page; a page with many icons did that for several frames in a row.
- `inject/dynamic-theme/csp.ts` `learnPolicy()`: the wait for the policy event ends with a `toggle` event queued behind it (a `<details>` that is never in the page), with the timer kept as the way out. After a timer Safari had usually painted the page as it stood, and darkening then painted every layer a second time: about 21 MB on Wikimedia Commons, 26 MB on ato.gov.au.
- `inject/dynamic-theme/network.ts`: a request can say `solidIsEnough`. For a JPEG, which has no see-through parts, the background then replies with an empty data URL in place of the picture.
- `inject/dynamic-theme/variables.ts` `collectVarsFromCSSDeclarations()`: a rule whose text has no `--` neither sets nor uses a variable, so its declarations are not read one by one. Text with an empty value (`: ;`) is still read, because that is how Safari prints a shorthand whose `var()` it cannot show.
- `inject/dynamic-theme/csp.ts`: `adopt()` puts a sheet of ours back when the page has set a list without it. On an inverted page, where the engine's own proxy does not run, `ext/src/proxy.ts` reports such a change when asked through `WATCH_ADOPTED_EVENT`.
