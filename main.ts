// NEON DEFLECT - make.fun entry program.
// Reads POST.json from the bot directory and copies it to the output
// directory, exactly as the grader expects. Node 22 standard library
// only, no network, fully deterministic.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const botDir = process.env.MAKEFUN_BOT_DIR || "/bot";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

const source = join(botDir, "POST.json");
const raw = readFileSync(source, "utf8");

// Validate the shape before copying: POST.json must name an X post URL.
const parsed = JSON.parse(raw) as { url?: unknown };
if (typeof parsed.url !== "string" || !/^https:\/\/(x|twitter)\.com\/[^/]+\/status\/\d+/.test(parsed.url)) {
  throw new Error("POST.json must contain a valid X post url");
}

mkdirSync(outputDir, { recursive: true });
// Copy byte-for-byte apart from a guaranteed trailing newline, so two runs
// over the same POST.json always produce identical output.
writeFileSync(join(outputDir, "POST.json"), raw.endsWith("\n") ? raw : raw + "\n");
