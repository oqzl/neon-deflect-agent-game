// build-video.mjs - records NEON DEFLECT and renders the 25s vertical video.
// Pipeline (all local, no network at render time except the press kit,
// which is fetched beforehand into the work folder):
//   1. Generates a "stage" page (1080x1920) that plays the 25s timeline:
//      hook -> one prompt typing -> agent coding timelapse -> real gameplay.
//      The game runs inside the stage in its deterministic demo mode.
//   2. Captures the stage with headless Chromium over CDP screencast.
//   3. Builds a synth audio track with ffmpeg.
//   4. Composites the official make.fun referral end card over the last
//      2.5s with ffmpeg, typing the referral code into its field, using
//      the coordinates from the official press manifest (9:16 card).
// Usage:
//   node video/build-video.mjs
// Env:
//   WORK_DIR   folder holding press/ assets and receiving frames (default ../work)
//   CHROME     path to a Chromium / headless_shell binary
//   REFERRAL   make.fun referral code to print on the end card
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const workDir = resolve(process.env.WORK_DIR || join(repoRoot, "..", "work"));
const pressDir = join(workDir, "press");
const framesDir = join(workDir, "frames");
const outDir = join(repoRoot, "out");
const referral = process.env.REFERRAL || "gxxgpc1d";
const chrome = process.env.CHROME ||
  join(process.env.HOME, ".cache/ms-playwright/chromium_headless_shell-1193/chrome-linux/headless_shell");

const GAME_URL = "file://" + join(repoRoot, "game", "index.html") + "?demo=1&seed=42";
const BADGE_URL = "file://" + join(pressDir, "makefun-badge-9x16.png");
const CAPTURE_SECONDS = 25.0;

// The one prompt the video shows being given to the agent. It is also the
// prompt this game was actually built from.
export const ONE_PROMPT =
  "Build NEON DEFLECT: a single-file neon brick-breaker in HTML with Canvas 2D " +
  "and Web Audio. Glowing bricks, a paddle that deflects the ball by hit " +
  "position, combo multipliers, particles, hitstop and screen shake, lives, " +
  "win and game-over screens, and a deterministic demo mode (?demo=1&seed=42) " +
  "that plays itself. No external assets. Keep the ball fast: physics is " +
  "time-based, it launches at 660 px per second, speeds up 4% on every " +
  "paddle bounce, and caps at 1020 px per second. Controls: mouse, arrow " +
  "keys, and touch - tap to start and launch, tap or drag to move the paddle.";

// Code lines shown scrolling in the timelapse scene. They mirror what the
// agent writes for the game: physics, bricks, particles, demo autoplay.
export const CODE_LINES = [
  "const W = 540, H = 720;",
  "let rng = mulberry32(SEED); // deterministic demo",
  "function buildBricks() { for (r...) for (c...) bricks.push({...}) }",
  "ball.vx = Math.cos(ang) * speed; // deflect by hit position",
  "if (overlapX < overlapY) ball.vx *= -1; else ball.vy *= -1;",
  "combo++; score += 100 * Math.min(combo, 8);",
  "burst(x, y, color, 16); hitstop = 3; shake = 2 + combo;",
  "sfx.brick(combo); // Web Audio square blip, pitch rises with combo",
  "if (DEMO) paddle.x += clamp(ball.x - paddle.x, -8.4, 8.4);",
  "glowRect(b.x, b.y, b.w, b.h, b.color); // neon shadowBlur",
  "particles = particles.filter(p => p.life > 0);",
  "window.__neon = { get state() {...}, get score() {...} };",
  "// 48 bricks, 6 rows, top row takes 2 hits",
  "// trail: ball.trail.push({x, y}); shift past 12",
  "requestAnimationFrame(loop); // 60fps canvas",
];

// --- Stage page -------------------------------------------------------------
function stageHtml() {
  const promptJson = JSON.stringify(ONE_PROMPT);
  const codeJson = JSON.stringify(CODE_LINES);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { width:1080px; height:1920px; overflow:hidden; background:#05060f; font-family:monospace; color:#e8fbff; position:relative; }
  #gameWrap { position:absolute; left:0; top:240px; width:1080px; height:1440px; overflow:hidden; }
  #gameWrap iframe { width:1080px; height:1440px; border:0; transform-origin:0 0; }
  #badge { position:absolute; inset:0; width:1080px; height:1920px; pointer-events:none; }
  .band { position:absolute; left:0; width:1080px; text-align:center; z-index:5; }
  #topText { top:56px; font-size:64px; font-weight:bold; letter-spacing:2px; color:#00f0ff; text-shadow:0 0 24px #00f0ff; }
  #bottomText { bottom:64px; font-size:44px; font-weight:bold; color:#ffe600; text-shadow:0 0 18px rgba(255,230,0,.8); }
  #hook { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; z-index:8; pointer-events:none; }
  #hook div { font-size:118px; font-weight:bold; line-height:1.25; text-align:center; }
  #panel { position:absolute; left:60px; right:60px; top:300px; background:rgba(8,12,28,.96); border:3px solid #00f0ff; border-radius:18px; padding:44px; z-index:9; box-shadow:0 0 44px rgba(0,240,255,.35); }
  #panel h2 { color:#ff2fd6; font-size:40px; margin-bottom:26px; }
  #promptText { font-size:37px; line-height:1.5; white-space:pre-wrap; min-height:560px; }
  #codePanel { position:absolute; left:0; top:0; width:1080px; height:900px; background:#070a18; z-index:9; padding:36px 44px; overflow:hidden; border-bottom:3px solid #ff2fd6; }
  #codePanel h2 { color:#39ff6a; font-size:36px; margin-bottom:18px; }
  #codeLines { font-size:29px; line-height:1.45; color:#a9f6ff; white-space:pre-wrap; }
  .hidden { display:none !important; }
  </style></head><body>
  <div id="gameWrap"><iframe id="gameFrame" src="${GAME_URL}"></iframe></div>
  <div id="topText" class="band">NEON DEFLECT</div>
  <div id="bottomText" class="band"></div>
  <div id="hook"><div id="hookLine1" style="color:#00f0ff">1 PROMPT.</div><div id="hookLine2" style="color:#ff2fd6">1 AI AGENT.</div><div id="hookLine3" style="color:#ffe600">PLAYABLE GAME.</div></div>
  <div id="panel" class="hidden"><h2>THE ONE PROMPT</h2><div id="promptText"></div></div>
  <div id="codePanel" class="hidden"><h2>AGENT CODING LIVE... 0 HUMAN EDITS</h2><div id="codeLines"></div></div>
  <img id="badge" src="${BADGE_URL}">
  <script>
  const PROMPT = ${promptJson};
  const CODE = ${codeJson};
  const t0 = performance.now();
  const $ = (id) => document.getElementById(id);
  function tick() {
    const t = (performance.now() - t0) / 1000;
    // Scene switches on the design timeline.
    $("hook").classList.toggle("hidden", !(t < 2.5));
    $("panel").classList.toggle("hidden", !(t >= 2.5 && t < 5.5));
    const coding = t >= 5.5 && t < 12.0;
    $("codePanel").classList.toggle("hidden", !coding);
    $("gameWrap").style.top = coding ? "900px" : "240px";
    $("gameWrap").style.height = coding ? "1020px" : "1440px";
    $("badge").style.display = t < 22.5 ? "block" : "none";
    $("topText").textContent =
      t < 2.5 ? "NEON DEFLECT" :
      t < 5.5 ? "THE ONE PROMPT" :
      t < 12.0 ? "WATCH IT BUILD" :
      t < 19.0 ? "REAL BROWSER GAME" : "NEON DEFLECT";
    $("bottomText").textContent =
      t >= 12.0 && t < 19.0 ? "BUILT FROM SCRATCH - ZERO MANUAL EDITS" :
      t >= 19.0 ? "Come build on make.fun" : "";
    if (t >= 2.5 && t < 5.5) {
      const n = Math.floor((t - 2.5) / 3.0 * PROMPT.length);
      $("promptText").textContent = PROMPT.slice(0, n) + "▌";
    }
    if (coding) {
      const n = Math.floor((t - 5.5) / 6.5 * CODE.length) + 1;
      $("codeLines").textContent = CODE.slice(0, Math.min(n, CODE.length)).join("\\n");
    }
    if (t < 25.1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  </script></body></html>`;
}

// --- CDP screencast capture ---------------------------------------------------
async function capture(stagePath) {
  rmSync(framesDir, { recursive: true, force: true });
  mkdirSync(framesDir, { recursive: true });
  const port = 9333;
  const proc = spawn(chrome, [
    "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
    "--remote-debugging-port=" + port,
    "--window-size=1080,1920",
    "--user-data-dir=" + join(workDir, "chrome-profile"),
    "file://" + stagePath
  ], { stdio: "ignore" });
  try {
    let targets = null;
    for (let i = 0; i < 50 && !targets; i++) {
      try {
        const r = await fetch("http://127.0.0.1:" + port + "/json");
        const list = await r.json();
        if (list.length) targets = list;
      } catch { await new Promise((r) => setTimeout(r, 200)); }
    }
    if (!targets) throw new Error("chromium debugging endpoint did not come up");
    const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let seq = 0;
    const pending = new Map();
    const frames = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
      if (msg.method === "Page.screencastFrame") {
        const { data, metadata, sessionId } = msg.params;
        const file = join(framesDir, "f" + String(frames.length).padStart(5, "0") + ".jpg");
        writeFileSync(file, Buffer.from(data, "base64"));
        frames.push({ file, ts: metadata.timestamp });
        send("Page.screencastFrameAck", { sessionId });
      }
    };
    function send(method, params = {}) {
      return new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
    }
    await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });
    // Reload so the stage timeline starts together with the capture.
    await send("Page.reload", { ignoreCache: true });
    await new Promise((r) => setTimeout(r, 400));
    await send("Page.startScreencast", { format: "jpeg", quality: 82, maxWidth: 1080, maxHeight: 1920, everyNthFrame: 1 });
    await new Promise((r) => setTimeout(r, CAPTURE_SECONDS * 1000));
    await send("Page.stopScreencast");
    ws.close();
    if (frames.length < 100) throw new Error("too few frames captured: " + frames.length);
    // ffmpeg concat list, durations from screencast timestamps.
    let list = "";
    for (let i = 0; i < frames.length; i++) {
      const dur = i + 1 < frames.length ? Math.max(0.001, frames[i + 1].ts - frames[i].ts) : 0.05;
      list += "file '" + frames[i].file + "'\nduration " + dur.toFixed(4) + "\n";
    }
    list += "file '" + frames[frames.length - 1].file + "'\n";
    writeFileSync(join(workDir, "frames.txt"), list);
    return frames.length;
  } finally {
    proc.kill("SIGKILL");
  }
}

// --- ffmpeg: raw clip, audio, end card ---------------------------------------
function run(cmd, args) {
  execFileSync(cmd, args, { stdio: "inherit" });
}
function buildRawClip() {
  const raw = join(workDir, "raw_clip.mp4");
  run("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", join(workDir, "frames.txt"),
    "-vf", "scale=1080:1920,fps=60,format=yuv420p", "-r", "60",
    "-c:v", "libx264", "-crf", "18", "-preset", "medium", raw]);
  return raw;
}
function buildAudio() {
  // A simple synth track: a pulsing bass arp plus a bright lead, generated
  // with ffmpeg oscillators. 25 seconds, fading out under the end card.
  const wav = join(workDir, "audio.wav");
  const expr =
    "0.20*sin(2*PI*110*t)*(0.6+0.4*sin(2*PI*2*t))" +
    "+0.10*sin(2*PI*(220+110*sin(2*PI*0.25*t))*t)" +
    "+0.06*sin(2*PI*880*t)*max(0,sin(2*PI*4*t))";
  // Commas inside the expression must be escaped for ffmpeg's filter parser.
  const escaped = expr.replace(/,/g, "\\,");
  run("ffmpeg", ["-y", "-f", "lavfi", "-i", "aevalsrc=" + escaped + ":s=44100:d=25",
    "-af", "afade=t=in:st=0:d=0.3,afade=t=out:st=23.5:d=1.5,volume=0.9", wav]);
  return wav;
}
function composeFinal(raw, audio) {
  mkdirSync(outDir, { recursive: true });
  const finalPath = join(outDir, "final.mp4");
  const card = join(pressDir, "makefun-card-9x16-transparent.webm");
  const badge = join(pressDir, "makefun-badge-9x16.png");
  const font = join(pressDir, "JetBrainsMono-Bold.ttf");
  for (const f of [card, badge, font]) if (!existsSync(f)) throw new Error("press asset missing: " + f);
  // Official 9:16 end-card geometry, verified against the press manifest:
  // caret CX=210 CY=1232 CW=5 CH=78, code centre MID=1271, size 62, ink #191419,
  // card length 2.5s, field at rest at 1.433s. HOLD=0: card overlays the end.
  const W = 1080, H = 1920, LEN = 2.5, REST = 1.433;
  const CX = 210, CY = 1232, CW = 5, CH = 78, MID = 1271, SIZE = 62;
  const probe = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration",
    "-of", "csv=p=0", raw]).toString().trim();
  const D = parseFloat(probe);
  const T = (D - LEN).toFixed(3);
  const filter =
    `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=60[base];` +
    `[base][2:v]overlay=enable='lt(t,${T})',format=yuva420p,split[clip][soft];` +
    `[soft]gblur=sigma=28,eq=saturation=0.35,fade=t=in:st=${T}:d=0.8:alpha=1[soft];` +
    `[clip][soft]overlay[bg];` +
    `[1:v]format=yuva420p,setpts=PTS-STARTPTS+${T}/TB[card];` +
    `[bg][card]overlay=eof_action=pass,` +
    `drawbox=x=${CX - 2}:y=${CY - 2}:w=${CW + 4}:h=${CH + 4}:color=white:t=fill:enable='gte(t,${T}+${REST})',` +
    `drawtext=fontfile=${font}:text=${referral}:fontsize=${SIZE}:fontcolor=0x191419:x=${CX}:y=${MID}-(ascent-descent)/2:enable='gte(t,${T}+${REST})'[v]`;
  run("ffmpeg", ["-y", "-i", raw, "-c:v", "libvpx-vp9", "-i", card, "-i", badge, "-i", audio,
    "-filter_complex", filter, "-map", "[v]", "-map", "3:a",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18",
    "-c:a", "aac", "-shortest", "-movflags", "+faststart", finalPath]);
  // Inspection frames for a human check before posting.
  run("ffmpeg", ["-y", "-i", finalPath, "-frames:v", "1", join(outDir, "first.png")]);
  run("ffmpeg", ["-y", "-sseof", "-0.1", "-i", finalPath, "-frames:v", "1", join(outDir, "last.png")]);
  return finalPath;
}

const stagePath = join(workDir, "stage.html");
writeFileSync(stagePath, stageHtml());
let raw;
if (process.env.SKIP_CAPTURE === "1" && existsSync(join(workDir, "raw_clip.mp4"))) {
  raw = join(workDir, "raw_clip.mp4");
  console.log("reusing existing raw clip:", raw);
} else {
  const count = await capture(stagePath);
  console.log("captured frames:", count);
  raw = buildRawClip();
}
const audio = buildAudio();
const finalPath = composeFinal(raw, audio);
console.log("final video:", finalPath);
