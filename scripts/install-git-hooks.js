// install-git-hooks.js
// Copies the versioned hooks in scripts/githooks/ into .git/hooks/ so every
// clone gets the same pre-commit gate. Runs via the `prepare` npm lifecycle,
// which fires on `npm install`; it must never fail an install, so every step
// is defensive (a bare archive checkout without .git, e.g. some CI runners,
// is a clean no-op).
const fs = require('fs');
const path = require('path');

const repoRoot = path.join(__dirname, '..');
const gitDir = path.join(repoRoot, '.git');
const sourceDir = path.join(__dirname, 'githooks');

try {
  if (!fs.existsSync(gitDir) || !fs.statSync(gitDir).isDirectory()) {
    process.exit(0);
  }

  if (!fs.existsSync(sourceDir)) {
    process.exit(0);
  }

  for (const hook of fs.readdirSync(sourceDir)) {
    const target = path.join(gitDir, 'hooks', hook);
    // Never clobber a hook the developer installed themselves.
    if (fs.existsSync(target)) continue;
    fs.copyFileSync(path.join(sourceDir, hook), target);
    fs.chmodSync(target, 0o755);
    console.log(`[install-git-hooks] installed ${hook}`);
  }
} catch (err) {
  console.warn(`[install-git-hooks] skipped: ${err && err.message}`);
}
