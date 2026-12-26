# Gloam against Dark Reader: results

Measured 26 December 2026 on this Mac (macOS 27.2.1, Safari 27.2), with `bench/run.sh`. It runs in a separate test window that uses Safari's engine, not in Safari itself.

**Compared**

- Dark Reader 4.9.124: the older build already in this repository.
- Dark Reader 4.9.138: the current open-source version, which Gloam's engine is based on.
- Gloam 1.0.0.

The paid extensions in [REVIEW.md](REVIEW.md) were not bought, so they are **not** measured here. That includes the paid "Dark Reader for Safari", which is a different product.

## In short

- **Clear gain:** less of the page left light. Against the newer Dark Reader, most of that is one site, GOV.UK, whose strict style policy blocks Dark Reader.
- **Small gain:** slightly less hard-to-read text. Most sites tie.
- **Loss:** on already-dark sites, the newer Dark Reader changed slightly less than Gloam did.

## Looks: 19 real sites

Averages. Lower is better.

| | No extension | DR 4.9.124 | DR 4.9.138 | Gloam |
|---|---|---|---|---|
| Hard-to-read text, % | 13.9 | 5.0 | 5.1 | **4.4** |
| Page left light, % | 36.0 | 7.9 | 4.9 | **1.1** |

Text counts as hard to read below 4.5:1 contrast, or 3:1 for large text.

GOV.UK alone accounts for most of Gloam's lead over 4.9.138 in the second row. Without it, the light share is 4.9 for 4.9.124, 1.7 for 4.9.138 and 1.2 for Gloam.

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

The tables above had the Mac in dark appearance. Clinton's Mac is always light, so all 32 pages were run again that way, with Gloam's default setting ("Always"). Dark Reader was not run in this mode, so this is Gloam against no extension.

| Light Mac, 32 pages | None | Gloam |
|---|---|---|
| Page left light | 65.8% | 0.8% |
| Hard-to-read text | 9.1% | 2.1% |

No page stayed white. The weakest were MDN (13% of text just under the readability line, mostly code colours), Our World in Data (8%) and Douban (11% left light).

## Speed

Being measured again on the final build.

## Limits of these numbers

- "Page left light" skips pictures, video and drawing areas. That is why it misses Excalidraw.
- Pages change between loads: adverts, banners and news.
- Gloam's looks figures come from a run a few minutes after the Dark Reader ones. The icon fix came after that. It was checked on Hacker News and its own test page, not by repeating the whole set.
- Two four-way runs were set aside because the Mac was overloaded by other work. In one, Dark Reader stalled on most sites. The other was stopped early. The runner now waits for a quieter Mac.
- If an engine has not darkened a page, the page is loaded again, up to three times. The rule is the same for every extension.
- The 4.9.138 build tested here is not the one packaged for Safari.
- One Mac and one Safari version. Logged-in pages were not tested.

## Repeat it

```sh
bench/run.sh none dr124 dr138 gloam --looks
bench/run.sh none dr124 dr138 gloam --timing
```

Runs used: `20261226-005021` (all four), `20261226-010640` (Gloam) and `20261226-013427` (icon fix). Raw results stay out of the repository.
