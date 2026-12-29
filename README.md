# Shoots House

A laser-gun shooting game scored like USPSA. Print numbered A-zone targets, put on Meta glasses, start a
round by voice, and the app calls your hits as they land, scores the run by hit factor, and saves a video
with every hit and miss marked.

This is a game for visible-laser training guns only. It has no 180 rule or other live-fire safety rules.
Never point a laser at anyone's eyes, or at a mirror.

## Range: 15 feet

**Targets are supported out to 15 ft.** The glasses send apps at most 720x1280 video, and past that distance
the mark on a Letter sheet is only a few pixels wide. In simulated glasses video:

| Distance | Facing you | 30 degrees | 45 degrees | 60 degrees | 70 degrees |
|---|---|---|---|---|---|
| 5 ft | 6 of 6 | 6 of 6 | 6 of 6 | 6 of 6 | 6 of 6 |
| 10 ft | 6 of 6 | 6 of 6 | 6 of 6 | 5 of 6 | 2 of 6 |
| 15 ft | 6 of 6 | 5 of 6 | 6 of 6 | 1 of 6 | 2 of 6 |
| 20 ft | 5 of 6 | 4 of 6 | 2 of 6 | 0 | 0 |

So at 15 ft, turn each target to within about 45 degrees of where you shoot from.

Laser hits, also simulated, at 8 to 15 ft: 102 of 114 shots were seen, and 92 of those were called correctly.
Most of the other 10 landed within 0.3 in of the line. **None of this has been measured on real glasses
or a real laser yet.** `tests/` holds the simulations.

## Scoring

- Only the A-zone counts: on or inside the black box is 5 points. Anything else is a miss: it is marked on screen and in the
  video, and said out loud if you switch that on. There is no C or D,
  so major and minor power factor make no difference.
- Each target needs a set number of hits (2 unless you change it). Extra shots cost only time.
- A stray shot only costs time. Each required hit not made, each no-shoot hit and each procedural is -10.
- Hit factor is points divided by time. The best hit factor on a stage earns 100% of its points and
  everyone else gets a share.
- The round ends when the last target has its hits. You can also press Finish or say "stop".
- A wrong call can be fixed on the score sheet.

## Set it up on Android

1. Get the app: on GitHub open **Actions**, the latest **Build**, then download **shoots-house-android**. Unzip
   it and open `app-debug.apk` on the phone.
2. In the Meta AI app, turn on Developer Mode for your glasses.
3. Open Shoots House, tap **Meta glasses**, and approve it in Meta AI when asked. Then tap it again.
4. **Stage**: choose the targets and print them at 100% on matte Letter paper. `targets/` has all 50 as a PDF.
5. In settings, use **Measure the video delay** once. Glasses video arrives late, which makes times read slow.

### Free shoot

Tap **Free shoot**, or say "free shoot", to practice with no timer. The camera keeps running and calls every hit
until you stop. Nothing is timed, scored or saved.

### Starting by voice

- With **Voice start** on, say "ready" or "start". Say "stop" to end the round.
- "Hey Meta, start Shoots House" opens the app and starts a round once it sees a target. For this, register the
  app (`com.shootshouse.app`) in Meta's Wearables Developer Center, ask for Voice Invocations, and set its spoken
  name. Speech is switched on there too.
- Meta calls both features experimental: fine for your own testing, not yet allowed in a public release.

### Getting good hits

**Frame rate matters.** A laser flash lasts under a tenth of a second, so slow video can skip it. In the demo
range, nothing was lost at 10 pictures a second or more. The app warns you below 18. If that shows, close other
apps, use fewer targets, or use a faster phone.

Dim or normal indoor light works best. Direct sun washes the dot out. If shots are missed, raise **Laser
sensitivity**. If it calls shots you didn't fire, lower it.

## Check first on real gear

- The laser shows on a printed target through the glasses, on white and on black.
- Red looks red. If it shows as blue, swap the two color planes in `Glasses.kt`, function `take`.
- The delay measured in settings gives believable times against a real shot timer.

## What's in here

| Folder | What it is |
|---|---|
| `web/` | The app: screens, target finding, laser detection, scoring. Also runs in a browser with any camera. |
| `android/` | The phone app that connects those screens to the glasses. |
| `targets/` | All 50 targets, ready to print. |
| `tests/` | `node tests/unit.js`, plus the simulations (`range_*`, `laser_*`) and `browser.py`. |

To run the browser version: `python3 -m http.server -d web`, then open http://localhost:8000.

The callout voice is the Piper "Ryan" voice, licensed CC BY-NC-SA 4.0: non-commercial only. Replace the files
in `web/audio/` before selling the app.

Not connected with or endorsed by USPSA, PractiScore or Meta.
