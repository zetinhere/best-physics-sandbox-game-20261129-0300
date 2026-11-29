# best-physics-sandbox-game-20261129-0300

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/zetinhere/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/zetinhere/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

**Tumbleworks** — a 2D physics sandbox game. Build with crates, planks, balls, ropes, springs, wreckers and bombs on a custom verlet engine, then watch it all tumble: stack a tower to touch the golden star, span the water gap with a plank bridge and roll the test ball across, or knock every red block off the stone platform with a bomb and a wrecking ball. Every part is draggable, throwable, rotatable and destructible; joints snap under stress, planks brace, ropes tie, and gravity is yours to change (Earth, Moon, zero-G).

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser.

## How to play

- **Click a part in the toolbar, then click the sky to place it.** Drag bodies to throw them, right-click to delete.
- **R** rotate, **G** grab, **X** delete, **P** pin a part in place.
- **Three challenges:** Tower to the Stars (build a tower that touches the star), Bridge the Gap (span the water, roll the test ball across), Knock It Down (clear the red blocks off the platform).
- **Tools:** Pause, slow-mo, gravity switch, earthquake, detonate all, stress view (parts glow as joints strain), sound, undo, clear.
- **Scoring:** placing parts, breaking joints, popping bombs, and +500 for completing a challenge.

## How it works

A small custom physics engine (`game/src/physics.js`): verlet point masses joined by distance constraints, with edge and segment collision, point–point overlap, breaking joints, and a crossing test so fast parts cannot tunnel through the floor. The world (`world.js`) owns the ground, the pit, the challenges and the score; the parts (`parts.js`) are the buildable pieces; the renderer (`render.js`) draws the scene, the stress colours and the effects. Screenshots are staged scenes of the real game (`game/src/shots.js`, `?shot=cover|build|collapse|result`).

---

<sub>Entered on [make.fun](https://make.fun/?ref=jc69fpy6&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
