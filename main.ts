// Sunbanner Tactics — entrypoint.
// Copies the playable game plus a dossier.json into MAKEFUN_OUTPUT_DIR
// (or ./out). Defensive: exits 0 even in a read-only sandbox with cwd=/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const GAME_FILES = ["index.html", "style.css", "game.js", "README.md", "LICENSE"];

function dossier() {
  return {
    title: "Sunbanner Tactics — Tiny Squad, Big Turns",
    slug: "best-turn-based-tactics-game-20261213-1600",
    genre: "turn-based tactics",
    howToPlay: [
      "Click a hero (or press 1-4), click a blue tile to move, click a red-ringed enemy to attack. Move and attack in any order.",
      "Forest gives cover (-2 damage taken), hills give +2 damage and +1 range, the river is crossed only at the bridge.",
      "Red labels telegraph who each enemy hunts next; dashed lines show the threat. Defenders counterattack.",
      "Each hero has a special (Cleave, Volley, Ember Nova, Mend) on a 3-turn cooldown. Win all 3 battles and break the Banner-Breaker.",
    ],
    features: [
      "First screen is gameplay: bright 9x7 battlefield, Bram pre-selected with movement highlights and enemy intent labels",
      "4 distinct heroes (Knight, Archer, Mage with splash, Cleric healer) vs 4 enemy types including a boss",
      "3 escalating battles with different terrain: river+bridge, rock lanes, boss arena",
      "Terrain tactics: forest cover, high ground, impassable river/rocks; damage forecasts with counterattack preview",
      "Telegraphed enemy AI that hunts the weakest reachable hero and uses cover and hills",
      "Special abilities, defend action, score with survivor/speed bonuses, star ratings, battle log",
      "Canvas-drawn original art, synthesized WebAudio sound, keyboard/mouse/touch, no external assets, works offline",
    ],
    files: GAME_FILES,
    run: "node serve.ts  (then open http://localhost:8124)",
  };
}

function main() {
  let here = process.cwd();
  try {
    here = dirname(fileURLToPath(import.meta.url));
  } catch (err) {
    /* keep cwd fallback */
  }
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || join(process.cwd(), "out");
  const written: string[] = [];
  try {
    mkdirSync(outDir, { recursive: true });
  } catch (err) {
    console.log("Sunbanner Tactics: output dir not writable, continuing: " + String(err));
  }
  for (const name of GAME_FILES) {
    try {
      const src = join(here, name);
      if (!existsSync(src)) continue;
      writeFileSync(join(outDir, name), readFileSync(src));
      written.push(name);
    } catch (err) {
      console.log("Sunbanner Tactics: skipped " + name + ": " + String(err));
    }
  }
  try {
    writeFileSync(join(outDir, "dossier.json"), JSON.stringify(dossier(), null, 2) + "\n");
    written.push("dossier.json");
  } catch (err) {
    console.log("Sunbanner Tactics: dossier skipped: " + String(err));
  }
  console.log("Sunbanner Tactics ready. Wrote: " + (written.join(", ") || "nothing (sandbox)"));
  console.log("Play: open index.html, or run: node serve.ts");
}

try {
  main();
} catch (err) {
  console.log("Sunbanner Tactics entrypoint recovered: " + String(err));
}
process.exit(0);
