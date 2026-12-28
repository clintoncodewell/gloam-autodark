# Gloam against Dark Reader: results

Measured 26 to 28 December 2026 on an Apple silicon Mac (macOS 27.2.1, Safari 27.2), with `bench/run.sh`. It runs in a separate test window that uses Safari's engine, not in Safari itself.

**Compared**

- Dark Reader 4.9.124: the older build already in this repository.
- Dark Reader 4.9.138: the current open-source version, which Gloam's engine is based on.
- Gloam 1.0.0.

Paid extensions were not measured. That includes the paid "Dark Reader for Safari", which is a different product.

## In short

- **Clear gain:** less of the page left light. Against the newer Dark Reader, most of that is one site, GOV.UK, whose strict style policy blocks Dark Reader.
- **Small gain:** slightly less hard-to-read text. Most sites tie.
- **Clear gain:** a shorter white flash on most sites. YouTube is the main exception.
- **Loss:** Gloam uses about 10% more processor time and 6% more memory. Google Sheets loads about 0.7 seconds later.
- **Loss:** on already-dark sites, the newer Dark Reader changed slightly less than Gloam did.

## Looks: 19 real sites

Averages. Lower is better.

| | No extension | DR 4.9.124 | DR 4.9.138 | Gloam |
|---|---|---|---|---|
| Hard-to-read text, % | 13.9 | 5.0 | 5.1 | **4.4** |
| Page left light, % | 36.0 | 7.9 | 4.9 | **1.1** |

Text counts as hard to read below 4.5:1 contrast, or 3:1 for large text.

GOV.UK alone accounts for most of Gloam's lead over 4.9.138 in the second row. Without it, the light share is 4.9 for 4.9.124, 1.7 for 4.9.138 and 1.2 for Gloam.

The Gloam column is from 26 December. The final build was run again on 28 December: 4.5% hard to read and 1.8% left light. The second figure rose because Apple had changed its home page and MDN showed a white advert. Dark Reader was not run again that day, so the table keeps the runs made close together.

### Where Gloam did better

| Site | Measure | DR 4.9.124 | DR 4.9.138 | Gloam |
|---|---|---|---|---|
| GOV.UK | left light, % | 61.9 | 61.9 | 0.1 |
| Hacker News | hard-to-read text, % | 4.2 | 4.2 | 0.6 |
| Tax Office (ATO) | hard-to-read text, % | 7.9 | 7.9 | 3.2 |
| PyPI | hard-to-read text, % | 0.0 | 3.7 | 0.0 |
| PyPI | left light, % | 59.8 | 0.3 | 0.3 |

Seen by eye, and missed by the numbers:

- **Excalidraw:** Dark Reader leaves the drawing area white with almost invisible text. Gloam darkens all of it.
- **Apple:** Dark Reader makes the main headline almost invisible. Gloam keeps it readable. That section stays light in both.

- **Hacker News:** Dark Reader makes the vote arrows disappear. Gloam keeps them. The cause also hides dark icons on any site that only allows its own image files, so there is now a test page for it.

### Where it was level

Douban (5.5% hard to read, about 11% light), Google Sheets (20.0%), OpenStreetMap (46.4%, the same with no extension) and Our World in Data (8.8% against 8.0%).

### Where Gloam did worse or has a known limit

- **Already-dark sites:** average pixel change was 4.8 for Gloam, 3.5 for 4.9.138 and 10.3 for 4.9.124. Two loads with no extension can differ by up to 36.5 because of adverts, so this gap is weak evidence either way. This row comes from the Gloam build just before the last fix.
- **MDN:** Gloam darkens the demo box inside a page that is already dark.
- **GOV.UK:** the thin divider in the blue header stays dark and is hard to see.
- **Wikipedia:** a small logo in the donation banner is hard to see.
- **Redirected style files** from another address are not read, so those parts can stay light.
- **Icons on strict sites:** dark vector icons on a site that only allows its own image files keep their original colour, so they can be hard to see on dark.
- **Policy reports:** on a site with a strict style or image policy, Safari sends that site one or a few reports per darkened page. It includes the page address. See Privacy in the [README](../README.md).

![No extension, Dark Reader 4.9.138 and Gloam on GOV.UK, Excalidraw, Apple and Hacker News](img/side-by-side.jpg)

## Looks: 12 test pages

These were built to trigger known faults, including faults found while fixing Gloam. They show that the fixes work. **They are not a fair contest**, so they are kept apart from the real sites.

| | No extension | DR 4.9.124 | DR 4.9.138 | Gloam |
|---|---|---|---|---|
| Hard-to-read text, % | 0.0 | 0.0 | 0.8 | 0.0 |
| Page left light, % | 71.5 | 31.1 | 23.6 | 0.1 |

## On a Mac set to light

The tables above had the Mac in dark appearance. The pages were run again on a Mac set to light, with Gloam's default setting ("Always"). Dark Reader was not run in this mode, so this is Gloam against no extension.

| Light Mac, all pages | None | Gloam |
|---|---|---|
| Page left light | 65.8% | 0.8% |
| Hard-to-read text, as a share of all text | 9.1% | 2.2% |

The Gloam column is the final build on 33 pages. The other column is from two days earlier, on 32.

No page stayed white. An earlier build left some YouTube video pages white, because it took the large black player for a dark page. That is fixed and has its own test page. The weakest were MDN (13% of text just under the readability line, mostly code colours), Our World in Data (8%) and Douban (11% left light).

## Speed

Final build against Dark Reader 4.9.138, 19 real sites, three loads each. The Mac was in dark appearance. "Before" is Gloam before the work to make it lighter, timed in the same run.

| | DR 4.9.138 | Gloam before | Gloam |
|---|---|---|---|
| Processor time per page, seconds | **1.58** | 1.78 | 1.74 |
| Peak memory, MB | **421** | 469 | 448 |
| White flash, middle site, ms | 28 | 21 | **21** |
| White flash, average, ms | 131 | **63** | 68 |
| Sites that stay light | 4 | 2 | 2 |

The two flash rows cover the 15 sites that all three darken. In an earlier run, the same pages took 1.21 seconds of processor time with no extension.

**Gloam is still heavier than Dark Reader:** about 10% more processor time and 6% more memory. It was more than 5% slower on 10 of the 19 sites and more than 5% quicker on 4.

**What got lighter:** the average hides an uneven gain. Many sites barely changed. The sites that gained most:

| Site | Measure | Before | Gloam | DR 4.9.138 |
|---|---|---|---|---|
| Wikipedia | processor, s | 1.70 | 1.11 | 1.25 |
| Wikipedia | memory, MB | 391 | 257 | 281 |
| Wikimedia Commons | memory, MB | 407 | 288 | 262 |
| Hacker News | memory, MB | 116 | 88 | 78 |
| Tax Office (ATO) | processor, s | 1.86 | 1.45 | 1.34 |

Two causes were found and fixed. Some text searches used a form that Safari runs about 40 times slower. And after darkening a page, Gloam switched its colours off and on to check that the page was still light, which made Safari draw the whole page again.

**Google Sheets is the worst case:** 3.6 seconds of processor time against 1.9, and it finishes loading about 0.7 seconds later (3.2 against 2.5). Dark Reader only inverts that page. Gloam recolours it properly, which costs more. That is a choice, not a fault.

**Flashes that remain**

- **YouTube:** 377 ms against 16 in this run. It varies a lot: the same page gave about 100 to 420 ms for Gloam and 16 to 40 for Dark Reader across runs. The site shows its own white loading screen first.
- **Yahoo Finance:** 244 ms against 0 in this run, and 0 against 266 in the one before.
- **Excalidraw:** 726 ms, until its drawing area is darkened. Dark Reader never darkens it.
- **Slow style files:** on the test page built for this, 822 ms against 411. This was not timed again on the final build.
- **Apple** and **OpenStreetMap** count as light with both, so neither extension wins there.

The first Gloam build flashed for longer than Dark Reader on many sites (middle site 109 ms). That was fixed before these runs.

## Limits of these numbers

- "Page left light" skips pictures, video and drawing areas. That is why it misses Excalidraw.
- Pages change between loads: adverts, banners and news.
- Flash is measured on one load per site, so a single figure can be off by a few hundred milliseconds.
- Gloam's looks figures come from a run a few minutes after the Dark Reader ones. The icon fix came after that. It was checked on Hacker News and its own test page, not by repeating the whole set.
- Two four-way runs were set aside because the Mac was overloaded by other work. In one, Dark Reader stalled on most sites. The other was stopped early. The runner now waits for a quieter Mac.
- If an engine has not darkened a page, the page is loaded again, up to three times. The rule is the same for every extension.
- The 4.9.138 build tested here is not the one packaged for Safari.
- One Mac and one Safari version. Logged-in pages were not tested.

## Repeat it

```sh
bench/run.sh none dr124 dr138 gloam --looks
bench/run.sh dr138 gloam --timing
bench/run.sh none-light gloam-light --looks
```

Runs used: `20261226-005021` (all four), `20261226-010640` (Gloam), `20261226-013427` (icon fix), `20261226-213201` (light Mac, no extension), `20261228-014447` (final looks, both appearances), `20261226-013823` (first timing run) and `20261228-010528` (final timing). Raw results stay out of the repository.
