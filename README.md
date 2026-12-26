# Gloam

Dark mode for Safari on the Mac. It darkens light pages, leaves already-dark sites alone, and never sends page content or history anywhere.

## Privacy

No accounts, analytics or remote lists. Gloam has no server. Its only network requests are for the page's own styles and pictures.

One limit: some sites set a policy for styles or images and ask the browser to report breaches of it. When Gloam darkens such a page, Safari can send one or a few such reports to the address the site chose. They are the site's own reports, and they include the page address. Turn Gloam off for a site to stop this there.

## Build and install

From a machine that can `ssh mac`:

```sh
scripts/install.sh
```

On the Mac itself, with Node and Xcode installed:

```sh
scripts/install.sh --local
```

This runs the tests, builds, signs, and replaces `/Applications/Gloam.app`. It does not close Safari. `--build-only` stops before `/Applications`. `GLOAM_IDENTITY` picks a different signing certificate.

First time only: in Safari, open Settings, then Extensions. Turn on Gloam and allow it on every website. Turn off any other dark mode extension, because two will fight over the same page.

## Use

- Click the Gloam button for the site switch, With my Mac / Always / Never, brightness, contrast and warmth.
- Option-Shift-D switches the current site.
- Always is the default: pages go dark whatever the Mac is set to. "With my Mac" follows the Mac's light or dark setting instead.

## What is in here

| Folder | What it is |
|---|---|
| `ext/` | The extension |
| `engine/` | Dark Reader 4.9.138 engine (MIT), with changes listed in `engine/PATCHES.md` |
| `app/` | The small Mac app that carries the extension |
| `scripts/` | Build and install |
| `bench/` | Repeatable comparison against Dark Reader |
| `docs/` | Review of other extensions, and results |

`DarkReaderSafari*` and `darkreader-src` are the earlier Dark Reader build, kept as the baseline for the comparison.

## Compare

```sh
bench/run.sh dr124 dr138 gloam
```

It runs in its own test window on the Mac, not in Safari.

Licences: `LICENSES.txt`. Gloam is not made or endorsed by the Dark Reader project.
