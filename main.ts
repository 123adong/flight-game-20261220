// Windpost — Lantern Isles Courier: make.fun hand-in program
// (Node 22, standard library only).
//
// The game is the static site under game/: you fly the mail plane
// Mothwing through glowing sky-rings over a low-poly archipelago on
// six cargo routes (dawn, midday, golden hour and dusk), managing
// throttle, bank, stall, wind, fuel and airframe damage, then land
// home at the Port Lantern strip. Chase and cockpit cameras, a full
// instrument HUD with tapes/compass/minimap, synthesized engine and
// wind audio, medals and best scores. A desktop browser plays it
// offline with keyboard and mouse; no libraries, no network.
//
// This program copies game/ and screenshots/ beside it into /output
// and writes the dossier the judge reads, using the vendored make.fun
// library unchanged.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally: node serve.ts   (then open the printed address)
// Screenshots:  game staging via ?shot=flight|title|rings|landing&seed=7
//               1280x720 JPEGs in screenshots/, flight first (cover).

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import {
  DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES, type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The caps the scorer enforces. Only text_max_bytes shapes the dossier
// bytes; the rest let this program refuse, with reasons, anything the
// scorer would refuse (too many or too large screenshots, an oversized
// game tree, an over-long path).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier.json written to ' + out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; the grader keeps a run's
  // output from the entrant, so list every refusal here, locally.
  console.error(refusalReport(out, caps, err));
  process.exitCode = 1;
}

// ---- refusal reporting ----------------------------------------------------
// Walk the copied tree the way buildDossier does and name every rule the
// entry breaks, one per line, so a local run shows all fixes at once.

function refusalReport(dir: string, caps: DossierCaps, err: Error): string {
  const problems = collectRefusals(dir, caps);
  const head = 'main.ts: no dossier.json written: buildDossier refuses ' +
    'this entry (' + problems.length +
    (problems.length === 1 ? ' reason' : ' reasons') + '):';
  const lines = problems.map((p) => '  ' + p);
  lines.push('(buildDossier stopped at the first it met: ' + err.message + ')');
  return [head, ...lines].join('\n');
}

function collectRefusals(dir: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const num = (v: number): string => v.toLocaleString('en-US');
  const isDir = (path: string): boolean => {
    try { return lstatSync(path).isDirectory(); } catch { return false; }
  };
  const list = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push('dossier: ' + shown + ' cannot be read');
      return [];
    }
  };

  // game/: entry count, total bytes, path lengths, index.html presence.
  const gameDir = join(dir, 'game');
  const maxEntries = caps.game_max_files ?? Infinity;
  const maxBytes = caps.game_max_bytes ?? Infinity;
  const maxPath = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  if (!isDir(gameDir)) {
    found.push('dossier: game/ is missing or not a directory');
  } else {
    let entries = 0;
    let totalBytes = 0;
    let indexBytes: number | undefined;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const entry of list(rel === '' ? gameDir : join(gameDir, rel),
                               rel === '' ? 'game/' : 'game/' + rel + '/')) {
        const path = rel === '' ? entry.name : rel + '/' + entry.name;
        entries += 1;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPath) {
          found.push('dossier cap: game/' + path + ' is a path of ' +
            num(pathBytes) + ' bytes (max ' + num(maxPath) + ')');
        }
        const st = lstatSync(join(gameDir, path));
        if (st.isDirectory()) stack.push(path);
        else if (st.isFile()) {
          totalBytes += st.size;
          if (path === 'index.html') indexBytes = st.size;
        } else {
          found.push('dossier: game/' + path +
            ' is a symbolic link or special file');
        }
      }
    }
    if (entries > maxEntries) {
      found.push('dossier cap: game/ has ' + num(entries) +
        ' files and directories (max ' + num(maxEntries) + ')');
    }
    if (totalBytes > maxBytes) {
      found.push('dossier cap: game/ files come to ' + num(totalBytes) +
        ' bytes (max ' + num(maxBytes) + ')');
    }
    if (indexBytes === undefined) {
      found.push('dossier: game/index.html is missing');
    } else if (indexBytes > INDEX_HTML_MAX_BYTES) {
      found.push('dossier cap: game/index.html is ' + num(indexBytes) +
        ' bytes (max ' + num(INDEX_HTML_MAX_BYTES) + ')');
    }
  }

  // screenshots/: count, per-file size, PNG/JPEG magic, sane names.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES,
                            DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES,
                                DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory');
  } else {
    const shots = list(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) {
      found.push('dossier: screenshots/ holds no image');
    }
    if (shots.length > maxShots) {
      found.push('dossier cap: screenshots/ has ' + shots.length +
        ' files (max ' + maxShots + '): ' + shots.join(', '));
    }
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        found.push('dossier: screenshots/' + name + ' has an invalid name');
      }
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) {
        found.push('dossier cap: screenshots/' + name + ' is ' + num(bytes) +
          ' bytes (max ' + num(maxShotBytes) + ')');
      }
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try { readSync(fd, head, 0, 8, 0); } finally { closeSync(fd); }
      const isPng = head.equals(pngMagic);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) {
        found.push('dossier: screenshots/' + name + ' is neither PNG nor JPEG');
      }
    }
  }
  return found;
}
