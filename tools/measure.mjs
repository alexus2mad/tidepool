// Ecology and cost over many seeds, in parallel, at low priority.
// Usage: node tools/measure.mjs [--src dir] [--seeds 1,2,3] [--ticks 100000] [--jobs 10] [--opts '{"foodRate":5}'] [--out file.json] [--every 0]
// --src points at another checkout's src folder, to compare builds on the same seeds.
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const here = path.dirname(fileURLToPath(import.meta.url));
const ticks = Number(arg('ticks', 100000));
const every = Number(arg('every', 0));

if (process.argv.includes('--child')) await child();
else await parent();

async function child() {
  const seed = Number(arg('seed'));
  const { World, OCEAN } = await import(pathToFileURL(path.resolve(arg('src'), 'sim.js')).href);
  const w = new World(seed, { ...OCEAN, ...JSON.parse(arg('opts', '{}')) });
  const late = Math.max(0, ticks - 20000), warm = Math.min(20000, ticks * 0.4);
  const pops = [], latePops = [], g = [0, 0, 0];
  let min = Infinity, hunted = 0, meaty = 0, samples = 0, guildSamples = 0, work = 0, cpu = 0;
  let from = process.cpuUsage();
  for (let i = 1; i <= ticks && w.creatures.length; i++) {
    w.step();
    const n = w.creatures.length;
    if (i > warm) min = Math.min(min, n);
    if (i > late) work += n;
    if (i === late) from = process.cpuUsage();
    if (i % 100 === 0) {
      pops.push(n);
      if (i > late) {
        latePops.push(n);
        samples++;
        if (w.creatures.filter((c) => c.genome.diet > 0.5).length >= 3) hunted++;
        meaty += w.creatures.filter((c) => c.genome.diet > 0.3).length / n;
        guildSamples++;
        for (const c of w.creatures) {
          if (c.genome.diet > 0.3) continue;
          const m = c.genome.mouth ?? 0.5;
          g[m < 1 / 3 ? 0 : m < 2 / 3 ? 1 : 2] += 1 / n;
        }
      }
    }
    if (every && i % every === 0) console.error(`  seed ${seed} t=${i} ${JSON.stringify(row(i))}`);
  }
  console.log(JSON.stringify({ seed, ...row(ticks), causes: w.stats.causes }));

  function row(t) {
    const cs = w.creatures, n = Math.max(1, cs.length);
    const u = process.cpuUsage(from);
    cpu = (u.user + u.system) / 1000;
    const L = latePops.length ? latePops : pops.slice(-100);
    const mean = L.reduce((a, b) => a + b, 0) / Math.max(1, L.length);
    const sd = Math.sqrt(L.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, L.length));
    const sizes = cs.map((c) => c.size).sort((a, b) => a - b);
    const live = w.livingSpecies();
    const r = (v, d = 2) => Number(v.toFixed(d));
    const gs = Math.max(1, guildSamples);
    return {
      pop: cs.length, mean: Math.round(mean), cv: r(sd / Math.max(1, mean)), min: min === Infinity ? null : min,
      spp: live.filter((s) => s.count >= 3).length, hunters: r((100 * hunted) / Math.max(1, samples), 0), meat: r((100 * meaty) / Math.max(1, samples), 1), pred: r((100 * cs.filter((c) => c.genome.diet > 0.5).length) / n, 1),
      guilds: g.map((v) => Math.round((100 * v) / gs)), s50: r(sizes[(n * 0.5) | 0] ?? 0, 1), s90: r(sizes[(n * 0.9) | 0] ?? 0, 1), smax: r(sizes[n - 1] ?? 0, 1),
      kills: w.stats.kills, ms: r(cpu / Math.max(1, late && t > late ? t - late : t)), us: r((1000 * cpu) / Math.max(1, work), 1),
    };
  }
}

async function parent() {
  const seeds = arg('seeds', '1,2,3,4,5').split(',').map(Number);
  const jobs = Math.min(14, Number(arg('jobs', 10)));
  const src = path.resolve(arg('src', path.join(here, '..', 'src')));
  const rows = [];
  const queue = [...seeds];
  const run = async () => {
    for (let seed; (seed = queue.shift()) !== undefined; ) {
      const p = spawn(process.execPath, [fileURLToPath(import.meta.url), '--child', '--seed', seed, '--src', src, '--ticks', ticks, '--every', every, '--opts', arg('opts', '{}')], { stdio: ['ignore', 'pipe', 'inherit'] });
      gentle(p.pid);
      let out = '';
      p.stdout.on('data', (d) => (out += d));
      const code = await new Promise((ok) => p.on('close', ok));
      if (code) console.log(`seed ${seed} FAILED (${code})`);
      else rows.push(JSON.parse(out.trim().split('\n').pop()));
    }
  };
  await Promise.all(Array.from({ length: jobs }, run));
  rows.sort((a, b) => a.seed - b.seed);
  console.log(`${src}  ${ticks} ticks  ${arg('opts', '')}`);
  console.log('seed  pop mean   cv  min  spp hunt% meat% pred%  filter/scrape/sift   s50  s90 smax  kills  ms/t  us/c');
  for (const r of rows) {
    const f = (v, n) => String(v).padStart(n);
    console.log(f(r.seed, 4) + f(r.pop, 5) + f(r.mean, 5) + f(r.cv, 5) + f(r.min, 5) + f(r.spp, 5) + f(r.hunters, 6) + f(r.meat, 6) + f(r.pred, 6) + f(r.guilds.join('/'), 20) + f(r.s50, 6) + f(r.s90, 5) + f(r.smax, 5) + f(r.kills, 7) + f(r.ms, 6) + f(r.us, 6));
  }
  const hit = (fn) => `${rows.filter(fn).length}/${rows.length}`;
  const avg = (k) => (rows.reduce((a, r) => a + r[k], 0) / rows.length).toFixed(2);
  console.log(`never<100 ${hit((r) => r.min >= 100)} | hunters>=80% ${hit((r) => r.hunters >= 80)} | 3 guilds>=8% ${hit((r) => r.guilds.every((v) => v >= 8))} | cv<=.2 ${hit((r) => r.cv <= 0.2)} | p90>=5 ${hit((r) => r.s90 >= 5)} | spp>=40 ${hit((r) => r.spp >= 40)} | mean pop ${avg('mean')} | ms/tick ${avg('ms')} | us/creature ${avg('us')}`);
  const out = arg('out');
  if (out) fs.writeFileSync(out, JSON.stringify(rows, null, 1));
}

// below-normal priority, and (on Windows) no power throttling, which would
// otherwise slow background runs several times over
function gentle(pid) {
  try {
    os.setPriority(pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
    if (process.platform !== 'win32') return;
    execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class P{[StructLayout(LayoutKind.Sequential)]public struct S{public uint V;public uint C;public uint M;}[DllImport("kernel32.dll")]public static extern bool SetProcessInformation(IntPtr h,int c,ref S s,int n);[DllImport("kernel32.dll")]public static extern IntPtr OpenProcess(uint a,bool b,int p);}'; $s=New-Object P+S; $s.V=1;$s.C=1;$s.M=0; [void][P]::SetProcessInformation([P]::OpenProcess(0x200,$false,${pid}),4,[ref]$s,12)`]);
  } catch {}
}
