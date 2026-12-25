# emberfall-vale-open-world
[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/Bryce-bin/emberfall-vale-open-world/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/Bryce-bin/emberfall-vale-open-world/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

**Emberfall Vale** is an original open-world adventure that runs entirely
offline in a desktop browser — no build step, no libraries, no network
requests, no image or audio files. A software 3D renderer on a 2D canvas
draws a 240×240-unit vale: Emberfall Village, Grainwind Mill, the River
Liss with its arched Stonebridge, Pinewatch Tower in the pine forest,
Lake Mirren, the Sunspire Lighthouse on the eastern shore, and the Ember
Peak Shrine above the snowline.

The hearth-crystal has gone cold. A six-quest chain sends you across the
whole vale — talk to Elder Mara, gather glowing ember shards in the
wilds, wake the mill, ring the tower bell, light the lighthouse beacon,
and place the last ember in the summit shrine. Cross the world on foot,
by village cart, or by sailing the river boat; follow dirt roads and
signposts, or cut across meadows, forest and highlands. A live minimap
(with landmark icons, shard dots and a dashed route to your quest
target), a compass, a full day cycle with lamps and fireflies, wandering
villagers, sheep and deer, and synthesized WebAudio ambience round it out.

## Controls

| Input | Action |
|---|---|
| WASD / arrow keys | Move (relative to the camera) |
| Drag mouse | Orbit the camera |
| Mouse wheel | Zoom |
| Shift | Sprint (drains stamina) |
| Space | Jump |
| E | Talk / ring / light / read — use what is near |
| F | Ride the village cart or the river boat |
| M | Toggle ambient sound and music |
| H / Esc | Help / pause |

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

or serve the `game/` folder with any static HTTP server, e.g.
`python3 -m http.server --directory game`.

## Layout

- `game/index.html` — page shell; loads `game/src/main.js`
- `game/src/world.js` — terrain heightfield, roads, river, landmarks, placed objects
- `game/src/render.js` — software 3D renderer, day cycle, buildings, characters
- `game/src/player.js` — movement physics, cart and boat, orbit camera
- `game/src/quests.js` — six-quest chain, NPCs, animals, interactables
- `game/src/minimap.js` — minimap and compass painted from the same world data
- `game/src/hud.js` — quest tracker, vitals, dialogue, title/help/victory overlays
- `game/src/audio.js` — synthesized wind, folk chords, birdsong and chimes
- `game/src/main.js` — boot, input, game loop, screenshot staging (`?shot=1..4`)
- `main.ts` — copies `game/` and `screenshots/` to the output and writes `dossier.json`
- `screenshots/` — four renders of the game itself

Entered on [make.fun](https://make.fun/bounty/best-open-world-game-20261224-0000).
