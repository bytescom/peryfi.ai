#!/usr/bin/env node

/**
 * scripts/version.js
 *
 * Peryfi Release & Versioning Tool with 3 Strict Variations:
 *
 * 1. BUILD (`npm run version:build [version] [--code <num>] [--runtime <ver>]`)
 *    - For native EAS Builds (Preview APK / Production Store AAB).
 *    - Updates: package.json, package-lock.json, app.json (version AND runtimeVersion),
 *      increments android.versionCode, and updates in-app UI fallbacks + README.
 *
 * 2. UPDATE (`npm run version:update [version]`)
 *    - For user-facing EAS OTA Updates (`eas update`).
 *    - Updates: package.json, package-lock.json, app.json (expo.version), and in-app UI fallbacks.
 *    - STRICTLY LOCKED: runtimeVersion (preserves installed build runtime) and android.versionCode.
 *
 * 3. NORMAL (`npm run version:normal <version>`)
 *    - For git push / repository releases with explicit version bumps (e.g. 1.5.1, 1.6.0).
 *    - Updates: package.json, package-lock.json, app.json (expo.version), UI fallbacks, and README.
 *    - STRICTLY LOCKED: native versionCode and runtimeVersion.
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return null;
}

const hasFlag = (flag) => process.argv.includes(flag);

const [,, mode, ...restArgs] = process.argv;

const validModes = ['build', 'update', 'normal'];

if (!mode || hasFlag('--help') || hasFlag('-h') || !validModes.includes(mode)) {
  console.log(`
Peryfi Version & Release Tool

Usage:
  node scripts/version.js <mode> [newVersion] [options]

Modes:
  1. build   - For native binary releases (APK / AAB)
               Updates package.json, app.json expo.version, runtimeVersion, and increments android.versionCode.
               Options:
                 --code <num>      Set explicit android.versionCode
                 --runtime <ver>   Set explicit runtimeVersion (defaults to newVersion)

  2. update  - For user-facing OTA updates (EAS Update)
               Updates package.json, package-lock.json, app.json expo.version & in-app UI.
               LOCKED: runtimeVersion is NOT touched. android.versionCode is NOT touched.

  3. normal  - For repository git push version bumps (e.g. 1.5.1, 1.6.0)
               Updates package.json, package-lock.json, app.json expo.version, UI, and README.
               LOCKED: runtimeVersion and android.versionCode are NOT touched.

Examples:
  npm run version:build 1.6.0
  npm run version:build 1.6.0 --code 6
  npm run version:update 1.5.6
  npm run version:normal 1.5.6
`);
  const isHelp = hasFlag('--help') || hasFlag('-h') || !mode;
  process.exit(isHelp ? 0 : 1);
}

// 1. Read package.json and app.json
const packageJsonPath = path.join(ROOT_DIR, 'package.json');
const appJsonPath = path.join(ROOT_DIR, 'app.json');

if (!fs.existsSync(packageJsonPath)) {
  console.error('Error: package.json not found at:', packageJsonPath);
  process.exit(1);
}
if (!fs.existsSync(appJsonPath)) {
  console.error('Error: app.json not found at:', appJsonPath);
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
const appConfig = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));

// Determine target version
const explicitVersionArg = restArgs.find((arg) => !arg.startsWith('-'));
let targetVersion = explicitVersionArg ? explicitVersionArg.trim() : pkg.version;

if (targetVersion.startsWith('v') || targetVersion.startsWith('V')) {
  targetVersion = targetVersion.slice(1);
}

const semverRegex = /^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/;
if (!semverRegex.test(targetVersion)) {
  console.error(`Error: Invalid semver format "${targetVersion}". Expected format: X.Y.Z (e.g. 1.5.5)`);
  process.exit(1);
}

const updatedFiles = [];
const lockedFields = [];

// =====================================================================
// STEP 1: Handle package.json and package-lock.json
// =====================================================================
if (pkg.version !== targetVersion) {
  pkg.version = targetVersion;
  fs.writeFileSync(packageJsonPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  updatedFiles.push('package.json');
}

const packageLockPath = path.join(ROOT_DIR, 'package-lock.json');
if (fs.existsSync(packageLockPath)) {
  try {
    const lock = JSON.parse(fs.readFileSync(packageLockPath, 'utf8'));
    let lockChanged = false;
    if (lock.version !== targetVersion) {
      lock.version = targetVersion;
      lockChanged = true;
    }
    if (lock.packages && lock.packages[''] && lock.packages[''].version !== targetVersion) {
      lock.packages[''].version = targetVersion;
      lockChanged = true;
    }
    if (lockChanged) {
      fs.writeFileSync(packageLockPath, JSON.stringify(lock, null, 2) + '\n', 'utf8');
      updatedFiles.push('package-lock.json');
    }
  } catch (err) {
    console.warn('Warning: Could not update package-lock.json:', err.message);
  }
}

// =====================================================================
// STEP 2: Handle app.json
// =====================================================================
let currentVersionCode = appConfig.expo?.android?.versionCode ?? null;
let currentRuntimeVersion = typeof appConfig.expo?.runtimeVersion === 'string'
  ? appConfig.expo.runtimeVersion
  : JSON.stringify(appConfig.expo?.runtimeVersion);

let appChanged = false;

if (appConfig.expo) {
  // A. Always update user-facing app version in app.json (for all 3 modes)
  if (appConfig.expo.version !== targetVersion) {
    appConfig.expo.version = targetVersion;
    appChanged = true;
  }

  // Remove redundant android.runtimeVersion if present to prevent platform drift
  if (appConfig.expo.android && appConfig.expo.android.runtimeVersion) {
    delete appConfig.expo.android.runtimeVersion;
    appChanged = true;
  }

  if (mode === 'build') {
    // 1. BUILD MODE:
    // Update runtimeVersion to match the new binary (or explicit --runtime)
    const explicitRuntime = getArgValue('--runtime');
    const newRuntime = explicitRuntime ? explicitRuntime.trim() : targetVersion;
    if (appConfig.expo.runtimeVersion !== newRuntime) {
      appConfig.expo.runtimeVersion = newRuntime;
      currentRuntimeVersion = newRuntime;
      appChanged = true;
    }

    // Increment or set android.versionCode
    if (!appConfig.expo.android) {
      appConfig.expo.android = {};
    }
    const explicitCode = getArgValue('--code');
    if (explicitCode) {
      const parsed = parseInt(explicitCode, 10);
      if (!isNaN(parsed)) {
        appConfig.expo.android.versionCode = parsed;
        currentVersionCode = parsed;
        appChanged = true;
      }
    } else {
      currentVersionCode = (appConfig.expo.android.versionCode ?? 1) + 1;
      appConfig.expo.android.versionCode = currentVersionCode;
      appChanged = true;
    }
  } else {
    // 2. UPDATE & NORMAL MODES:
    // STRICTLY LOCK runtimeVersion and android.versionCode!
    // Changing expo.version will NEVER change runtimeVersion or versionCode.
    lockedFields.push(`runtimeVersion: "${currentRuntimeVersion}" (LOCKED - never changed by expo.version)`);
    lockedFields.push(`android.versionCode: ${currentVersionCode} (LOCKED - never changed by expo.version)`);

    // Guard: If app.json had policy "appVersion", replace with fixed string to prevent auto-changes
    if (typeof appConfig.expo.runtimeVersion === 'object' && appConfig.expo.runtimeVersion.policy === 'appVersion') {
      appConfig.expo.runtimeVersion = '1.5.0';
      currentRuntimeVersion = '1.5.0';
      appChanged = true;
    }
  }
}

if (appChanged) {
  fs.writeFileSync(appJsonPath, JSON.stringify(appConfig, null, 2) + '\n', 'utf8');
  updatedFiles.push('app.json');
}

// =====================================================================
// STEP 3: Handle in-app UI fallbacks (AboutScreen & FeedbackScreen)
// =====================================================================
const aboutScreenPath = path.join(
  ROOT_DIR,
  'src',
  'features',
  'settings',
  'screens',
  'AboutScreen.tsx'
);
if (fs.existsSync(aboutScreenPath)) {
  const content = fs.readFileSync(aboutScreenPath, 'utf8');
  const updated = content.replace(
    /const\s+version\s*=\s*Constants\.expoConfig\?\.version\s*\?\?\s*['"][^'"]+['"]/g,
    `const version = Constants.expoConfig?.version ?? '${targetVersion}'`
  );
  if (updated !== content) {
    fs.writeFileSync(aboutScreenPath, updated, 'utf8');
    updatedFiles.push('src/features/settings/screens/AboutScreen.tsx');
  }
}

const feedbackScreenPath = path.join(
  ROOT_DIR,
  'src',
  'features',
  'settings',
  'screens',
  'FeedbackScreen.tsx'
);
if (fs.existsSync(feedbackScreenPath)) {
  const content = fs.readFileSync(feedbackScreenPath, 'utf8');
  const updated = content.replace(
    /const\s+version\s*=\s*Constants\.expoConfig\?\.version\s*\?\?\s*['"][^'"]+['"]/g,
    `const version = Constants.expoConfig?.version ?? '${targetVersion}'`
  );
  if (updated !== content) {
    fs.writeFileSync(feedbackScreenPath, updated, 'utf8');
    updatedFiles.push('src/features/settings/screens/FeedbackScreen.tsx');
  }
}

// =====================================================================
// STEP 4: Handle README.md
// =====================================================================
const readmePath = path.join(ROOT_DIR, 'README.md');
if (fs.existsSync(readmePath)) {
  const content = fs.readFileSync(readmePath, 'utf8');
  let updated = content;

  // Badge
  updated = updated.replace(
    /badge\/Version-[0-9.]+(-[a-zA-Z0-9.]+)?-1B3A28/g,
    `badge/Version-${targetVersion}-1B3A28`
  );

  // Command messages
  updated = updated.replace(
    /--message\s+["']Releasing\s+v[0-9.]+["']/g,
    `--message "Releasing v${targetVersion}"`
  );
  updated = updated.replace(
    /--message\s+["']Testing\s+v[0-9.]+["']/g,
    `--message "Testing v${targetVersion}"`
  );

  // Roadmap current version line
  updated = updated.replace(
    /- \*\*Version [0-9.]+ \(Current\)\*\*/g,
    `- **Version ${targetVersion} (Current)**`
  );

  if (updated !== content) {
    fs.writeFileSync(readmePath, updated, 'utf8');
    updatedFiles.push('README.md');
  }
}

// =====================================================================
// Summary Output
// =====================================================================
console.log('');
console.log('=====================================================');
console.log(`  PERYFI VERSION SYNC — MODE: ${mode.toUpperCase()}`);
console.log('=====================================================');
console.log(`  Target App Version  : ${targetVersion}`);
console.log(`  Android versionCode : ${currentVersionCode ?? 'unchanged'}`);
console.log(`  EAS runtimeVersion  : ${currentRuntimeVersion ?? 'unchanged'}`);
console.log('-----------------------------------------------------');

if (updatedFiles.length > 0) {
  console.log('  Updated files:');
  for (const f of updatedFiles) {
    console.log(`    ✓ ${f}`);
  }
} else {
  console.log('  All files already up to date.');
}

if (lockedFields.length > 0) {
  console.log('  Guaranteed Locked Fields:');
  for (const f of lockedFields) {
    console.log(`    🔒 ${f}`);
  }
}

console.log('-----------------------------------------------------');

if (mode === 'build') {
  console.log('  Next Step: Trigger native binary build');
  console.log('    • Preview APK : npm run build:apk');
  console.log('    • Store AAB   : npm run build:store');
} else if (mode === 'update') {
  console.log('  Next Step: Publish user-facing OTA update');
  console.log(`    • Preview     : eas update --channel preview --message "Update v${targetVersion}"`);
  console.log(`    • Production  : eas update --channel production --message "Update v${targetVersion}"`);
} else {
  console.log('  User-facing version synced across repository for git commit/push.');
}

console.log('=====================================================\n');
