# moon-drifter

A rotate-and-thrust drifter on the RetroGenie console. Fly a little moon ship, grab 10 glowing gems, and dodge four slow space rocks. You have 3 lives.

## Controls
- **Left / Right**: turn the ship.
- **A**: fire the engine. The ship keeps drifting when you let go.
- **A on the end screen**: play again.

## Running in Dev Mode
Start the web dev server and open `?cart=moon-drifter` (or `?cart=moon-drifter&seed=1`).

## Beyond the Arcade engine
The Arcade engine steers the player in four fixed ways: `platform`, `four_way`, `flap`, and `auto_run`. None of them can turn a ship to any angle and push it along that heading, so the ship keeps its speed and slides on after you let go. Moon Drifter does this in code:
- The ship has a heading and a velocity. Thrust adds speed along the heading, using the console's fixed-point `fxSin` and `fxCos` (256 angle steps per turn). There is no drag, and speed is capped.
- The ship and the rocks wrap around the edges of the sky.
- The ship sprite is drawn at 16 headings, computed at load time from the same trig table, so no art was drawn by hand for the turning.
- Everything is whole numbers and a seeded generator, so the same seed and the same button log give the same game on every device.

All names, art, and sound are original.
