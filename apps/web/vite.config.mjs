import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
// Original FBX packs and developer-only .local bakes are excluded from builds.
// Canonical game-integrated Kevin C6.4 clips follow the same release path as
// existing Kevin Basic Motions. No independent animation export is provided.
if(process.env.NODE_ENV==="production" &&
  existsSync(new URL("../../.local/kevin-c64/",import.meta.url)))
  throw Error("Remove developer-local Kevin C6.4 sources before production build");
const version = JSON.parse(readFileSync(new URL("./build-version.json", import.meta.url), "utf8"));
// Attribution and the rights terms accompany the exact compiled browser output
// even when public landing documentation is deliberately minimal.
const legalFiles = {"THIRD_PARTY_NOTICES.txt": "THIRD_PARTY_NOTICES.md", "LICENSE.txt": "LICENSE", "robots.txt": "robots.txt"};

function gitRevision() {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

const revision = [
  process.env.TRILOK_COMMIT_SHA,
  process.env.CF_PAGES_COMMIT_SHA,
  process.env.GITHUB_SHA,
  process.env.COMMIT_SHA,
  gitRevision(),
].find((sha) => /^[0-9a-f]{40}$/i.test(sha ?? "")) ?? "unknown";
const builtAtUtc = new Date().toISOString();
const token = builtAtUtc.replace(/[-:.]/g, "");
const build = Object.freeze({
  playableVersion: version.playableVersion,
  combatEngineVersion: version.combatEngineVersion,
  channel: version.channel,
  commitSha: revision,
  builtAtUtc,
  buildId: revision.slice(0, 8) + "-" + token,
});

// One object is embedded in the UI and emitted as an inspectable manifest.
export default defineConfig({
  // Separate Game and Studio entrypoints share reusable character packages.
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        studio: fileURLToPath(new URL("./studio/index.html", import.meta.url)),
      },
    },
  },
  define: {
    __TRILOK_BUILD_INFO__: JSON.stringify(build),
  },
  plugins: [{
    name: "trilok-build-identity",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "build-info.json",
        source: JSON.stringify(build, null, 2) + "\n",
      });
      for (const [fileName, source] of Object.entries(legalFiles))
        this.emitFile({ type: "asset", fileName, source: readFileSync(new URL("../../" + source, import.meta.url), "utf8") });
    },
  }],
});
