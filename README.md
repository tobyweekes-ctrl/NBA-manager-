# Courtside GM — NBA General Manager sim

A browser game where you run a real NBA franchise for the 2026-27 season and beyond.
No install or build step: open `index.html` in Chrome/Edge/Firefox/Safari (or serve the folder with
`python3 -m http.server`). Progress autosaves to the browser, and you can export/import saves from Settings.

## What's in it
- **Real league data**: all 30 teams and all 529 players on current NBA rosters (stars, two-ways and deep-bench guys),
  with real contracts, injuries, and 2025-26 + 2026-27 stats. Ratings (0–99, 15 attributes) come from those real stats.
- **Trades (CBA-accurate)**: salary matching follows the 2023 CBA tiers. Over-the-cap teams take back about 125% of outgoing salary,
  1st-apron teams 110%, and 2nd-apron teams can't take back more salary or aggregate contracts. Offseason signings can't be traded until
  mid-December, and traded players can't be re-traded for 20 days. AI teams value age curves, contract surplus, injuries and projected pick slots.
  They also consider their strategy (contending, middle or rebuilding) and discount piles of small assets (consolidation).
  - **Trade tools**: a trade machine with "What would make this work?", "What would you give me?" and "Find me a package".
    A trading block can shop players to all 29 teams, incoming AI offers land in the inbox, and a league-wide trade-target finder is included.
  - **AI-to-AI deals**: contenders buy from rebuilders, with a spike before the deadline. Every move is kept in a trade log.
- **Draft & scouting**: a sortable and filterable prospect board showing age, height, wingspan, weight, archetype, strengths and weaknesses,
  college/club stats, a mock draft rank and a pro comparison. There's a watchlist and a personal big board that drives auto-picks.
  Scouting ranges narrow as you scout, and the Draft Combine releases measurements at the start of the playoffs.
- **Franchise systems**:
  - Player morale is driven by playing time vs. expected role, winning and contract. Players can be talked to: praise them, challenge them, or promise minutes (and break the promise).
  - Unhappy players ask for more, refuse to re-sign, or request trades.
  - Owner goals and confidence, with a season-end review.
  - In-season development with training focus, ratings history, and contract extensions.
- **League pages**: inbox, power rankings, team stats (pace, offensive/defensive rating), injury report, and All-Star selections.
  Awards include MVP/DPOY/ROY/6MOY/MIP and three All-NBA teams. There's also a player comparison tool and a payroll gauge with apron lines.
- **Also**: re-signing (Bird rights), free agency, releases, multi-season progression and retirements.
- **Coaching**: starters, minute targets for every player, auto/assistant rotation, plus pace, offensive focus, defensive scheme and double-teams.
- **Season**: a full 82-game schedule on a calendar. Sim a day, a week, a month, to the All-Star break, the trade deadline or the playoffs,
  or click any date or game and sim to it. Multi-day sims show a progress bar, can be stopped, and pause automatically when a trade offer or player complaint arrives. The play-in, a 16-team bracket, awards and history are included.
- **Live matches**: a 2D animated court with commentary and live box scores. Speeds are 1×/2×/4×, Highlights-only or Timelapse.
  You get team talks before the game and at every break, can talk to individual players, change tactics, make subs and call 7 timeouts.
  Touchline prompts appear for opponent runs, cold shooters, hot stars, foul trouble and blowouts.
- **3 clutch moments per game**: pick a shooter and shot type, then release inside the green window.
  The window gets smaller for harder shots (rim → mid → three), later in the game and in closer games, and bigger for better shooters.

## Simulation depth (v3)
- **Tactics depend on personnel**: spacing (non-shooters clog the lane), size/strength mismatches, zone vs. shooting/passing, press vs. athleticism and ball-handling, pace vs. athleticism, and doubles that open up shooters. The rotation page has an assistant's game plan for each opponent. The live Tactics panel reads the current matchup.
- **Rest & fatigue**: back-to-backs and travel cost teams (they win ~43% against rested opponents). Heavy minutes carry fatigue into the next games and raise injury risk. AI teams rest old stars on back-to-backs.
- **Consequences**: team chemistry and player mood slightly affect performance. Ownership can fire you after repeated failure and other clubs offer you a job (sandbox toggle in Settings).
- **Post-game analysis**: the four factors converted into points, plus notes on schemes, transition, the paint, bench and rest.
- **Calibrated over decades**: top scorers land around 30–34 ppg, AI stars play ~34–36 mpg, and league talent (mean OVR, the 90+ club) stays stable across 10+ seasons.
- **Saves**: IndexedDB save slots with automatic backups at each phase of the season (falls back to localStorage).

## Rebuilding the data
`tools/build_data.py` regenerates `js/data.js` from ESPN roster JSON and Basketball-Reference stats/contract pages
(see the docstring for the input files).
