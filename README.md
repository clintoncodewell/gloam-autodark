# Gloam

Made by [@clintoncodewell](https://github.com/clintoncodewell).

Automatic dark mode for Safari on the Mac. It darkens light pages and leaves already-dark sites alone. No accounts, no analytics, no subscription.

Needs an Apple silicon Mac with macOS 15.4 or later.

![Four sites with no extension, with Dark Reader and with Gloam](docs/img/side-by-side.jpg)

## Install

There is no ready-made download yet, so you build it. You need Xcode and Node 20 or later.

```sh
git clone https://github.com/clintoncodewell/gloam-autodark.git
cd gloam-autodark
scripts/install.sh --local
```

This runs the tests, builds, signs, and replaces `/Applications/Gloam.app`. It does not close Safari. Your Mac account needs to be an administrator to write there. `--build-only` stops before `/Applications`.

Then open Gloam once. In Safari, open Settings, then Extensions. Turn on Gloam and allow it on every website. Turn off any other dark mode extension, because two will fight over the same page.

**Signing:** the first signing certificate on your Mac is used. To pick another, set `GLOAM_IDENTITY`, or put `GLOAM_IDENTITY="..."` (with the quotes) in `scripts/local.env`. With no certificate, Safari only loads Gloam while "Allow unsigned extensions" is on in its Develop menu.

**From another machine:** `scripts/install.sh` without `--local` builds on the Mac at ssh host `mac`. Set `GLOAM_HOST` for a different name.

## Use

- Click the Gloam button for the site switch, With my Mac / Always / Never, brightness, contrast and warmth.
- Option-Shift-D switches the current site.
- Always is the default: pages go dark whatever the Mac is set to. "With my Mac" follows the Mac's light or dark setting instead.

## Privacy

Gloam has no server and never sends page content or history anywhere. Its only network requests are for styles and pictures the page itself lists. That can include one the page lists but is not showing, such as a background for wider windows. On a few sites a built-in fix also asks that same site for one of its own pictures.

One limit: some sites set a policy for styles or images and ask the browser to report breaches of it. When Gloam darkens such a page, Safari can send one or a few such reports to the address the site chose. They are the site's own reports, and they include the page address. Turn Gloam off for a site to stop this there.

## Known limits

See [docs/RESULTS.md](docs/RESULTS.md) for what was measured, where it falls short, and how it compares with Dark Reader.

Found a page that looks wrong? Open an issue with the address and what you saw. Leave out anything private from the page.

## What is in here

| Folder | What it is |
|---|---|
| `ext/` | The extension |
| `engine/` | Dark Reader 4.9.138 engine (MIT), with changes listed in `engine/PATCHES.md` |
| `app/` | The small Mac app that carries the extension |
| `scripts/` | Build and install |
| `bench/` | Repeatable comparison against Dark Reader |
| `docs/` | Results, and how to make a release |

After a build, `bench/run.sh gloam` measures it in a separate test window, not in Safari. It reaches the Mac over ssh, at host `mac` or `$GLOAM_HOST`. For the same Mac, turn on Remote Login and use `GLOAM_HOST=localhost`.

## Licence

MIT, see `LICENSE`. Gloam is made by [@clintoncodewell](https://github.com/clintoncodewell), with AI coding tools. The engine is by the Dark Reader project, also MIT, see `LICENSES.txt`. Gloam is not made or endorsed by the Dark Reader project.
