# Gloam: free dark mode for Safari on Mac

**Gloam is a free, open-source Safari extension that turns websites dark automatically on your Mac.** It darkens light pages, leaves already-dark sites alone, and keeps your browsing on your Mac. No account, no subscription, no ads, no analytics.

Made by [@clintoncodewell](https://github.com/clintoncodewell). MIT licence. For Apple silicon Macs on macOS 15.4 or later.

![Side-by-side screenshots of GOV.UK, Excalidraw, Apple and Hacker News in Safari's engine: with no extension, with Dark Reader, and with Gloam dark mode](docs/img/side-by-side.jpg)

[Install](#how-do-i-install-dark-mode-in-safari-with-gloam) · [Compare with Dark Reader](#how-does-gloam-compare-with-dark-reader) · [Privacy](#is-gloam-private) · [Questions](#questions)

## Why use Gloam?

- **Free, all of it.** No trial, no paid tier, no locked features.
- **Automatic.** Light pages go dark as they load. Sites already showing a dark theme keep it.
- **Light on your Mac.** In our tests it used about 3% less processor time than Dark Reader 4.9.138, with the same memory.
- **Fewer white pages.** It darkens sites that block Dark Reader's styles, such as GOV.UK, and drawing areas such as Excalidraw's.
- **Readable text.** It checks contrast on the page and repairs text that would be hard to read.
- **Private.** Gloam has no server and collects nothing: no page content, no history. [One limit](#is-gloam-private) is explained below.
- **Yours to adjust.** One switch for all of Safari, one for each site. Set brightness, contrast and warmth, or turn a dark site light.

## How does Gloam compare with Dark Reader?

Gloam is built on Dark Reader's open-source engine, then changed for Safari. We ran it on 19 real websites next to two other free, open-source extensions, all on the same day. Lower is better in every row.

| | Gloam 1.0 | Dark Reader 4.9.138 | Turn Off the Lights 4.4.1 |
|---|---|---|---|
| Page left light | **1.4%** | 5.5% | 18.1% |
| Hard-to-read text | **4.4%** | 5.1% | 13.4% |
| Processor time per page | **1.57 s** | 1.63 s | 1.74 s |
| Peak memory | **427 MB** | 434 MB | 433 MB |
| White flash, middle site | **22 ms** | 56 ms | 118 ms |

Read these with some care:

- GOV.UK accounts for most of the lead over Dark Reader in the first row.
- Over four runs, Gloam averaged about 3% less processor time than Dark Reader, and memory was level.
- Dark Reader won two measures. Its average white flash was shorter (85 ms against 92 ms), and it changed already-dark sites slightly less.
- This is the open-source Dark Reader, not the paid "Dark Reader for Safari". Turn Off the Lights was its public 2024 code, and the store has a newer version.
- Paid extensions such as Noir and Night Eye were not measured.
- The looks figures come from a build a few fixes before the final one. The final build left 1.7% light.

Tested on 28 December 2026 in a separate window that uses Safari's engine. The method, the losses and the limits are in [the full results](docs/RESULTS.md).

## How do I install dark mode in Safari with Gloam?

There is no ready-made download yet, so you build it. You need Xcode and Node 20 or later.

```sh
git clone https://github.com/clintoncodewell/gloam-autodark.git
cd gloam-autodark
scripts/install.sh --local
```

1. Open Gloam once.
2. In Safari, open Settings, then Extensions.
3. Turn on Gloam and allow it on every website.
4. Turn off any other dark mode extension, because two will fight over the same page.

The script runs the tests, builds, signs, and replaces `/Applications/Gloam.app`. It does not close Safari. Your Mac account needs to be an administrator. `--build-only` stops before `/Applications`.

**Signing:** the first signing certificate on your Mac is used. To pick another, set `GLOAM_IDENTITY`, or put `GLOAM_IDENTITY="..."` (with the quotes) in `scripts/local.env`. With no certificate, Safari only loads Gloam while "Allow unsigned extensions" is on. It is in Safari's developer settings, and turns off when Safari quits.

**From another machine:** `scripts/install.sh` without `--local` builds on the Mac at ssh host `mac`. Set `GLOAM_HOST` for a different name.

## How do I use it?

Click the Gloam button in Safari's toolbar:

- **All of Safari:** turns Gloam on or off everywhere.
- **This site:** turns it on or off for the site you are on. While it is on, pick **Dark** or **Light** for that site.
- **With my Mac / Always**, brightness, contrast and warmth.

From the keyboard, **Option-Shift-D** switches the current site.

**Always** is the default: pages go dark whatever the Mac is set to. **With my Mac** follows the Mac's light or dark setting.

## Can Gloam make a dark website light?

Yes, one site at a time. Click the Gloam button and choose **Light**. Gloam remembers it for that site, whatever your Mac is set to. It works by inverting the page and turning pictures back, so strong colours can look softer, and a light bar on a dark page turns dark. A site that is already light is normally left alone.

## Is Gloam private?

Yes. Gloam has no server and collects no page content or history. Its only network requests are for styles and pictures the page itself lists. That can include one the page lists but is not showing, such as a background for wider windows. On a few sites a built-in fix also asks that same site for one of its own pictures.

One limit: some sites set a policy for styles or images and ask the browser to report breaches of it. When Gloam darkens such a page, Safari can send one or a few such reports to the address the site chose. They are the site's own reports, and they include the page address. Turn Gloam off for a site to stop this there.

## Questions

### Is there a free dark mode extension for Safari on Mac?

Yes. Gloam is free and open source, and works on websites across Safari. For now you build it yourself with Xcode.

### Is Gloam a Dark Reader alternative for Safari?

Yes. It uses the same open-source engine, with changes for Safari, strict sites, contrast and speed. It is a separate project, not made or endorsed by Dark Reader.

### Can I force dark mode on every website in Safari?

Yes, nearly. Choose Always and Gloam darkens light sites even when your Mac is in light mode. A few parts of some pages can stay light. You can turn it off for any one site.

### Does it change sites that already have a dark mode?

It is built to leave them alone. Gloam checks whether a page is already dark. A site that switches to dark late can be noticed late.

### Will it slow Safari down?

A little, as any extension that recolours pages does. Gloam used about 3% less processor time than Dark Reader 4.9.138 across 19 sites. It was more than 5% slower on two of them and more than 5% quicker on seven.

### Does it work on iPhone, iPad, Intel Macs or Chrome?

No. Gloam is for Safari on Apple silicon Macs with macOS 15.4 or later.

### A page looks wrong. What do I do?

Press Option-Shift-D to turn Gloam off for that site. Then [open an issue](https://github.com/clintoncodewell/gloam-autodark/issues) with the address and what you saw. Leave out anything private from the page.

### How was it made?

With a lot of AI coding time, directed by [@clintoncodewell](https://github.com/clintoncodewell), and checked against real websites after each round.

## For developers

| Folder | What it is |
|---|---|
| `ext/` | The extension |
| `engine/` | Dark Reader 4.9.138 engine (MIT), with changes listed in `engine/PATCHES.md` |
| `app/` | The small Mac app that carries the extension |
| `scripts/` | Build and install |
| `bench/` | Repeatable comparison against Dark Reader |
| `docs/` | Results, and how to make a release |

After a build, `bench/run.sh gloam` measures it in a separate test window, not in Safari. It reaches the Mac over ssh, at host `mac` or `$GLOAM_HOST`. For the same Mac, turn on Remote Login and use `GLOAM_HOST=localhost`. To compare with Dark Reader, first put its built extension folder in `bench/ext/dr138`.

## Licence

MIT, see `LICENSE`. Gloam is made by [@clintoncodewell](https://github.com/clintoncodewell), with AI coding tools. The engine is by the Dark Reader project, also MIT, see `LICENSES.txt`. Gloam is not made or endorsed by the Dark Reader project.
