# Gloam against Dark Reader: results

Measured 26 to 28 December 2026 on an Apple silicon Mac (macOS 27.2.1, Safari 27.2), with `bench/run.sh`. It runs in a separate test window that uses Safari's engine, not in Safari itself.

**Compared**

- Dark Reader 4.9.124: the older build already in this repository.
- Dark Reader 4.9.138: the current open-source version, which Gloam's engine is based on.
- Gloam 1.0.0.
- Turn Off the Lights 4.4.1 for Safari, from its public code of March 2024. The store now has a newer version, so treat its figures as a guide only.

Paid extensions were not measured, so nothing here says how Gloam compares with them. That includes Noir, Nitefall, Night Eye and the paid "Dark Reader for Safari", which is a different product from the open-source one.

## In short

- **Clear gain:** less of the page left light. Against the newer Dark Reader, most of that is one site, GOV.UK, whose strict style policy blocks Dark Reader.
- **Small gain:** slightly less hard-to-read text. Most sites tie.
- **Clear gain:** a shorter white flash on most sites. YouTube is the main exception.
- **Small gain:** about 3% less processor time than Dark Reader 4.9.138. Memory is level.
- **Loss:** on already-dark sites, the newer Dark Reader changed slightly less than Gloam did.

## Looks: 19 real sites

Averages. Lower is better.

| | No extension | DR 4.9.124 | DR 4.9.138 | Gloam |
|---|---|---|---|---|
| Hard-to-read text, % | 13.9 | 5.0 | 5.1 | **4.4** |
| Page left light, % | 36.0 | 7.9 | 4.9 | **1.1** |

Text counts as hard to read below 4.5:1 contrast, or 3:1 for large text.

GOV.UK alone accounts for most of Gloam's lead over 4.9.138 in the second row. Without it, the light share is 4.9 for 4.9.124, 1.7 for 4.9.138 and 1.2 for Gloam.

The Gloam column is from 26 December. The final build was run again on 28 December: 4.4% hard to read and 1.7% left light. The second figure rose mostly because Apple had changed its home page and MDN showed a white advert. The next section has all three current extensions run on the same day.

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

## Turn Off the Lights

The same 19 sites, all three run together on 28 December. Its dark mode was switched on for every page.

| | DR 4.9.138 | Turn Off the Lights | Gloam |
|---|---|---|---|
| Hard-to-read text, % | 5.1 | 13.4 | **4.4** |
| Page left light, % | 5.5 | 18.1 | **1.4** |
| Processor time per page, seconds | 1.63 | 1.74 | **1.57** |
| Peak memory, MB | 434 | 433 | **427** |
| White flash, middle site, ms | 56 | 118 | **22** |
| Sites that stay light | 4 | 8 | **2** |

It left Wikipedia and Wikimedia Commons mostly light with unreadable text, and GOV.UK and PyPI mostly light. It did better than Gloam on hard-to-read text at Our World in Data (0.4% against 8.0%), Google Sheets (5.9 against 20.0), Douban (0.6 against 5.4) and the Tax Office (1.6 against 3.2). It also darkened more of Apple's home page.

The looks figures here come from a Gloam build a few fixes before the final one.

## Looks: 12 test pages

These were built to trigger known faults, including faults found while fixing Gloam. They show that the fixes work. **They are not a fair contest**, so they are kept apart from the real sites.

| | No extension | DR 4.9.124 | DR 4.9.138 | Gloam |
|---|---|---|---|---|
| Hard-to-read text, % | 0.0 | 0.0 | 0.8 | 0.0 |
| Page left light, % | 71.5 | 31.1 | 23.6 | 0.1 |

There are now 16 test pages. On all of them the final build scored 0.0% hard to read and 0.2% left light.

## On a Mac set to light

The tables above had the Mac in dark appearance. The pages were run again on a Mac set to light, with Gloam's default setting ("Always"). Dark Reader was not run in this mode, so this is Gloam against no extension.

| Light Mac, all pages | None | Gloam |
|---|---|---|
| Page left light | 65.8% | 0.8% |
| Hard-to-read text, as a share of all text | 9.1% | 2.1% |

The Gloam column is the final build on 35 pages. The other column is from two days earlier, on 32.

No page stayed white. An earlier build left some YouTube video pages white, because it took the large black player for a dark page. That is fixed and has its own test page. The weakest were MDN (13% of text just under the readability line, mostly code colours), Our World in Data (8%) and Douban (11% left light).

## Speed

Gloam against Dark Reader 4.9.138: 19 real sites, three loads each, in four separate runs on 28 December. The Mac was in dark appearance. The last run was the final build. The other three were the same speed work before the last review fixes.

| Average of four runs | DR 4.9.138 | Gloam |
|---|---|---|
| Processor time per page, seconds | 1.60 | **1.56** |
| Peak memory, MB | 431 | **428** |
| Load time, middle site, ms | 1084 | **1007** |
| White flash, middle site, ms | 39 | **20** |
| White flash, average, ms | **85** | 92 |
| Sites that stay light | 4 | 2 |

**Processor time:** Gloam was 2 to 4% under Dark Reader in every run. Over the four runs it was more than 5% quicker on 7 sites, more than 5% slower on 2, and level on 10.

**Memory:** level. The gap is smaller than the change from one run to the next.

**The aim was 10% less than Dark Reader. It was not reached.** With no extension at all, the same pages took 1.22 seconds and 387 MB (three of the runs). A 10% cut in memory would mean using almost nothing beyond the page itself.

| Site | Measure | DR 4.9.138 | Gloam |
|---|---|---|---|
| PyPI | processor, s | 0.90 | 0.60 |
| GOV.UK | processor, s | 0.37 | 0.25 |
| OpenStreetMap | processor, s | 0.44 | 0.33 |
| YouTube | processor, s | 3.90 | 3.67 |
| Google Sheets | processor, s | 1.98 | 1.90 |
| Excalidraw | processor, s | 0.41 | 0.44 |
| Hacker News | processor, s | 0.15 | 0.18 |
| Amazon | memory, MB | 984 | 1064 |

Before this work, Gloam used about 11% more processor time and 8% more memory than Dark Reader in the same runs. The largest single change was Google Sheets, which took 3.75 seconds. Sheets and Docs are now darkened by inverting the page, as Dark Reader does, with pictures turned back to their real colours.

Only the page's own process is counted. Safari's shared drawing and network processes are not.

**Flashes that remain**

- **YouTube:** 136 to 601 ms for Gloam against 17 to 70 for Dark Reader across the four runs. The site shows its own white loading screen first.
- **Excalidraw:** about 725 ms, until its drawing area is darkened. Dark Reader never darkens it.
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

Runs used: `20261226-005021` (all four), `20261226-010640` (Gloam), `20261226-013427` (icon fix), `20261226-213201` (light Mac, no extension), `20261228-165406` and `20261228-170119` (with Turn Off the Lights), `20261228-174345` (final looks, both appearances), and for timing `20261228-144831`, `20261228-154310`, `20261228-170119` and `20261228-175009` (final build). Raw results stay out of the repository.
