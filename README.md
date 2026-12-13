# Sunbanner Tactics — Tiny Squad, Big Turns ⚔️

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/alpha-hit/sunbanner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/alpha-hit/sunbanner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A bright, instantly-playable turn-based tactics game. The first screen **is**
the battle: Bram the Knight is already selected, blue tiles show where he can
move, and every enemy wears a red label naming the hero it hunts next.

**4 heroes · 3 battles · 1 Banner-Breaker to break.**

## How to play

1. **Pick a hero** — click one, or press `1`–`4`. Bram (Knight), Wren
   (Archer), Pip (Mage, splash damage) and Sola (Cleric, healer) each move
   *and* act once per turn, in any order.
2. **Move** — click a blue tile. **Attack** — click a red-ringed enemy.
   Hover any enemy for an exact damage forecast, including its counterattack.
3. **Use the ground** — forest is cover (−2 damage taken), hills deal +2
   damage and +1 range, rivers and rocks block movement (cross at the bridge).
4. **Read the intent** — red labels and dashed lines telegraph who each enemy
   will hunt. The AI picks off your weakest reachable hero and uses cover
   itself, so protect Wren and Pip behind Bram.
5. **Specials** — Cleave (hit every adjacent enemy), Volley and Ember Nova
   (splash blasts), Mend (heal 9). Three-turn cooldowns; Defend cuts damage
   taken by 3.
6. **Win the campaign** — clear Clover Crossing and the Rocky Hollow, then
   defeat the 36-HP Banner-Breaker. Survivors and fast wins earn bonus
   score and up to ★★★ per battle.

## Controls

- **Mouse / touch** — select hero, move, attack, specials
- **1–4** pick hero · **E / Space** end turn · **Esc** cancel · **M** mute · **R** restart

## Run it

```sh
node serve.ts
# open http://localhost:8124
```

Or simply open `index.html` in a browser. No build step, no dependencies,
no external assets — all art is drawn on canvas and all sound is synthesized
with WebAudio, so it works fully offline.

## What's inside

- `index.html` / `style.css` / `game.js` — the complete game (~1,100 lines)
- `main.ts` — entrypoint that assembles the hand-in output (`dossier.json` + game files)
- `serve.ts` — tiny zero-dependency static server

Original code, art and names, written for this competition. MIT licensed.
