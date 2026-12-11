# Lap Timers + SpeedBay 24H race strategy

One app for the 24-hour race:

- **Race strategy** (`http://localhost:3000`): stint planner, planned vs live 24-hour bars, rule checks
  (90-min stints, 22 stops, driver minimums, pit closure, back-to-back drivers), ballast, kart ratings,
  and race-day buttons (Green flag, Pit in, Pit out, Red flag, Chequered flag, Replan rest of race).
- **Live timing** (`http://localhost:3000/timing.html`): logs every lap of every team from a Speedhive
  live timing session and shows a lap-by-lap dashboard.

The two are linked: in **Setup → Live timing**, paste the Speedhive link, press **Track** and enter your
kart number. Race day then shows your position, laps, gap and stint lap times; the stint log gets laps,
average and best per stint; lap estimates use each driver's measured lap; and the app warns you when the kart
is lapping slower than usual (possible bad kart).

**Automatic race control** (on by default, **Setup → Live timing**) runs Race day from the live data: the green flag
(first lap), pit stops (no crossing for over a lap, confirmed by the long lap), red flags and the chequered flag
(Speedhive's flag). It runs in the app on the laptop, so it works with no page open. The driver for each new stint comes from
the plan, or from the **Next driver** choice made in the pits. Pit times are estimated from line crossings
(within about a lap) and are tagged `auto` in the stint log, where you can correct them. If live timing drops out or
the kart is missing, Race day shows **Automatic paused** and the buttons work as before. Automatic control carries on
from whatever you record once the feed is back.

The plan and race log are saved in `data/strategy/state.json` on the laptop running the app. Any phone or
laptop on the same Wi-Fi can open the address printed at start-up and sees live updates. Use
**Setup → Download backup** before race day.

## Run

```
npm install
npx playwright install chromium   # first time only
npm start                          # strategy at http://localhost:3000, lap dashboard at /timing.html
```

Optionally start tracking straight away: `node server.js <speedhive session link>`.

## Live timing dashboard

1. Paste a link like `https://speedhive.mylaps.com/livetiming/<event>/sessions/<session>` and press **Track**.
2. *(Optional)* **Team names**: one line per kart, `536 = Team Rocket`. Karts you don't list keep the Speedhive name. You can change names at any time.
3. Keep the app running for the whole race. Laps are only captured while it runs.

## Pit wall (team manager view)

The live timing page opens on **Pit wall**; **All timing** has the full standings, lap chart and lap grid.
Pick **Our kart** at the top (it defaults to the kart number set in Race strategy → Setup).

- **Rivals**: the teams two places either side of us on net position, plus the leader. For each: the
  pit-adjusted gap, the road gap (and how many more or fewer stops they have made), their pace against ours
  over the last 10 / 30 / 60 minutes (▲ = we are quicker), when one team catches the other at that pace,
  and the gap over the last hour.
- **Pit exit planner**: if we come in at the end of this lap or one of the next five, when we rejoin and who
  we rejoin next to: the nearest kart just behind and just ahead of us at the pit exit, how much space that leaves
  (the best lap is marked *most space*), and whether each one is racing us on the same lap or is lapped traffic.
  Click a row to see that moment on a frozen ring, with our ghost at the pit exit. The pit lane time (entry to
  exit, default **4:02**) can be changed on the card and is remembered. Every kart is projected at its average
  lap, so allow ±1–2 s, and stops other teams make in the meantime can't be known.
- **On track now**: every kart moving round the lap at its average clean lap time from its last crossing,
  animated smoothly, with us at the top. When a real crossing comes in, the dot eases to the corrected spot. The pit lane is drawn crossing the start/finish line (exit after the line), so a pitting kart
  crosses the line in the pit lane and its stop falls in the next lap. Once that lap is 25% overdue the
  kart is taken to be in the pits: it stands still in the pit boxes after the line, with how long it has
  been stopped (counted from its crossing). Below the ring: who is
  in the pits, and who is within 10 s of us on track and whether they are racing us or traffic.
- **Alerts**: rival and own pit stops, our position changes, a rival suddenly slower or quicker, a catch
  coming within 20 minutes, our laps dropping off, lapped traffic just ahead.
- **Gap to us**: each rival's gap over time (1 h / 3 h / 6 h / all), pit-adjusted or raw with pit stops marked.
- **Stints and pit stops**: every team's stints on one timeline, stops, average stint, time lost per stop,
  time since the last stop and when their next stop is due.
- **Our drivers**: per driver median, best, spread, fade over a stint, day and night pace, using the stints
  recorded on the Race strategy page (automatically, or with Pit in / Pit out).
- **Track conditions**: the field's median lap per 10 minutes against ours, so a slow spell for everyone
  (night, rain, yellows) isn't blamed on our driver.

## Pit board (`http://localhost:3000/tv`)

A big-number board for a tablet or screen the manager shows to the driver. Open it with **Pit board ↗** on the pit wall.

- **Overview**: position, race time, gap to the teams just ahead and behind on net (and whether we are gaining),
  last lap, stint time and the latest alert, with a small ring.
- One number filling the screen, under a big banner naming it so the driver knows what they are reading:
  **Position**, **Last lap**, **Pace**, **Gap ahead**, **Gap behind**, **Stint time**, **Race time**.
  Details such as the rival's kart number go on the line under the number.
- **Pit exit**: a countdown that tells the driver when to leave the pits. Tap **1**, **2** or **3** min. The board
  counts down (`1:59`), turns the **whole screen orange** with *Get ready* and the seconds at 10 s, **green** with
  *Go* and the last seconds (3, 2, 1) at 3 s, and **plain white** at zero. The white screen stays until someone taps
  **Reset** (it clears itself after 10 minutes if forgotten). **Cancel** during the countdown needs two taps, so a
  stray tap by the driver can't stop it. Any other pit board open at the time shows the same countdown and switches
  to it by itself, then goes back to the board it was on after Reset. The countdown runs on the tablet, so it keeps going if the
  connection drops (it then says *Only on this tablet*). The screen is kept awake while it runs.
- **Pace** ("vs best pace"): how many seconds a lap our average is off the quickest kart's, both over each kart's last
  5 clean laps (pit and slow laps left out), e.g. `+0.24`, with who is quickest and where we rank. Shows `BEST` in
  green when we are the quickest, with the gap back to the next kart.
- Lap times show seconds and tenths only, truncated like a timing screen: 1:10.855 shows as `10.8`, 1:01.32 as `01.3`.
  Pit and other long laps keep their minutes (`5:45`) so they can't be mistaken for a quick lap. Gaps also show
  tenths (`17.0`, or `1:02` over a minute).
- **Day**, **Night** (dim, warm and low-glare for the dark) or **Auto** (night from 18:00 to 06:00).
- Made for a tablet: **tap the screen** to show or hide the tab bar at the bottom (big buttons, hides itself after
  8 seconds), **swipe left / right** to change board (a short label shows which board and its number), and tap
  **⚙** for our kart, the session, the theme and full screen. No zooming, text selecting or pull-to-refresh by mistake.
  On a laptop: keys **1–9**, **← →**, **Space** shows the bar, **N** day / night, **F** full screen.
- On an iPad, use Share → **Add to Home Screen** and open the board from there: it then fills the whole screen
  (Safari has no full screen button). Set the tablet's Auto-Lock to Never so it stays on. The tablet remembers the
  last board, kart and theme.
- The address bar keeps the choice, so each board can be bookmarked, e.g. `/tv?view=lastlap&kart=12&theme=night`.
  Parameters: `view` (`overview`, `position`, `lastlap`, `pace`, `ahead`, `behind`, `stint`, `race`, `pitexit`), `kart`,
  `session`, `theme` (`day`, `night`, `auto`).

**Pit-adjusted** gaps and the **Net** column charge each extra stop at the field's median time lost per stop
(pit lap minus that team's typical lap), measured from the race so far; 4 minutes until 3 stops have been seen.

## How it works

Speedhive's data API needs a private key, so the app opens the public page in a headless Chromium,
reads the timing table once a second, and records a lap whenever a kart's lap count goes up.
The lap time is the change in that kart's *Total Time* (exact), falling back to *Last Lap*.
If a poll is missed and a kart jumps two laps, the skipped lap is worked out from the totals (shown in italics).

- Data is saved to `data/<session-id>.json` after each update, so a restart keeps the history (resume from the dashboard).
- **Export CSV** downloads every logged lap.
- Pit / slow laps are laps over 125% of that team's median lap. They split a team's laps into stints and can be hidden from the chart.
- If the page stops updating for 90 s mid-race, it is reloaded. After the chequered flag plus 3 quiet minutes, logging stops.

## Deploy on Railway

The repo is ready to deploy as is: `Dockerfile` (Playwright's image, Chromium included) and `railway.json`
(one instance, health check on `/healthz`, restart if it stops).

1. Push this repo to GitHub. In Railway: **New Project → Deploy from GitHub repo** and pick it.
2. **Variables**: add `APP_PASSWORD` (the team password). The app refuses to start on Railway without it.
   Optionally add `TZ`, e.g. `TZ=Asia/Colombo`, so server logs use local time.
3. **Volume**: right-click the service → **Attach volume**, mount path `/data`. Without it, every redeploy
   wipes the laps, the plan and the race log.
4. **Settings → Networking → Generate Domain** to get the `https://….up.railway.app` link.
5. Open the link and sign in with the password. Each device stays signed in for 180 days.
   Changing `APP_PASSWORD` signs everyone out. `/logout` signs out the current device.

Give the service at least 1 GB of memory (Chromium). A redeploy restarts the app; sessions that were
logging resume by themselves. Avoid redeploying mid-race anyway: laps during the restart (about a minute)
are not captured.

Locally nothing changes: with no `APP_PASSWORD` there is no sign-in. Set it to try the sign-in page
(`$env:APP_PASSWORD="test"; npm start` in PowerShell). `DATA_DIR` moves the data folder.
