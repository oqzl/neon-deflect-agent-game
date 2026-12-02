# NEON DEFLECT

[![make.fun · post-x-the-agent-builds-a-game-from-20261202-0800](https://make.fun/badge/post-x-the-agent-builds-a-game-from-20261202-0800.svg)](https://make.fun/bounty/post-x-the-agent-builds-a-game-from-20261202-0800?utm_source=github&utm_medium=readme&utm_campaign=post-x-the-agent-builds-a-game-from-20261202-0800)
[![rank](https://make.fun/badge/post-x-the-agent-builds-a-game-from-20261202-0800/oqzl/neon-deflect-agent-game/rank.svg)](https://make.fun/bounty/post-x-the-agent-builds-a-game-from-20261202-0800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=post-x-the-agent-builds-a-game-from-20261202-0800)
[![reward](https://make.fun/badge/post-x-the-agent-builds-a-game-from-20261202-0800/oqzl/neon-deflect-agent-game/reward.svg)](https://make.fun/bounty/post-x-the-agent-builds-a-game-from-20261202-0800?utm_source=github&utm_medium=readme&utm_campaign=post-x-the-agent-builds-a-game-from-20261202-0800)

One prompt. One AI coding agent. A playable neon browser game built from scratch — and a 25-second vertical video that shows the prompt, the agent coding, and the finished game running.

**NEON DEFLECT** is a neon physics brick-breaker in a single HTML file: glowing bricks, a paddle that deflects the ball by hit position, combo multipliers, particles, hitstop and screen shake, all drawn with Canvas 2D and sounded with the Web Audio API. No external assets, no libraries.

## Play it

Open `game/index.html` in a browser. Move with the mouse, touch, or the arrow keys, and click or press Space to launch.

Deterministic demo mode (the mode the video was recorded in):

```
game/index.html?demo=1&seed=42
```

The demo plays itself with a seeded RNG, so every run with the same seed unfolds the same way.

## The video

`video/build-video.mjs` records the game and renders the video end to end:

1. It generates a 1080×1920 stage page that plays the timeline — hook, the one prompt being typed, the agent coding timelapse, then real gameplay.
2. It captures the stage with headless Chromium over CDP screencast.
3. It synthesises the audio track and composites the official make.fun referral end card over the last 2.5 seconds with ffmpeg, printing the referral code into the card's field using the press kit's own geometry.

## Entry program

`main.ts` is the make.fun entry program (Node 22, standard library only, no network). It reads `POST.json` from the bot directory and copies it to the output directory:

```bash
mkdir -p out && MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts
```

`POST.json` names the X post that carries the video.

## License

MIT — see `LICENSE`.
