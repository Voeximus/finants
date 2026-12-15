import { execSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

let sha = "local";
try {
  sha = execSync("git rev-parse --short HEAD", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || "local";
} catch {
  sha = process.env.GITHUB_SHA ? process.env.GITHUB_SHA.slice(0, 7) : "local";
}

const now = new Date();
const stamp = now.toISOString().replace(/[-:T.Z]/g, "").slice(0, 12); // YYYYMMDDHHMM
const payload = {
  version: `${sha}-${stamp}`,
  sha,
  builtAt: now.toISOString(),
};

mkdirSync(join(process.cwd(), "public"), { recursive: true });
writeFileSync(join(process.cwd(), "public", "version.json"), JSON.stringify(payload, null, 2) + "\n", "utf8");
console.log(`[stamp-version] Stamped build ${payload.version}`);
