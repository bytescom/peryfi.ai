const fs = require('fs');
const os = require('os');
const path = require('path');
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

// Prevent Windows EMFILE (too many open files) and EBUSY errors when Metro bundler
// performs heavy concurrent disk reads during graph and cache resolution.
try {
  const gracefulFs = require('graceful-fs');
  gracefulFs.gracefulify(fs);
} catch {}

function withEmfileRetrySync(fn) {
  return function (...args) {
    let retries = 12;
    let delay = 25;
    while (true) {
      try {
        return fn.apply(this, args);
      } catch (err) {
        if ((err?.code === 'EMFILE' || err?.code === 'EBUSY' || err?.code === 'ENFILE') && retries > 0) {
          retries--;
          const start = Date.now();
          while (Date.now() - start < delay) {}
          delay = Math.min(delay * 1.5, 300);
          continue;
        }
        throw err;
      }
    }
  };
}

function withEmfileRetryAsync(fn) {
  return async function (...args) {
    let retries = 12;
    let delay = 25;
    while (true) {
      try {
        return await fn.apply(this, args);
      } catch (err) {
        if ((err?.code === 'EMFILE' || err?.code === 'EBUSY' || err?.code === 'ENFILE') && retries > 0) {
          retries--;
          await new Promise((resolve) => setTimeout(resolve, delay));
          delay = Math.min(delay * 1.5, 300);
          continue;
        }
        throw err;
      }
    }
  };
}

fs.readFileSync = withEmfileRetrySync(fs.readFileSync);
fs.openSync = withEmfileRetrySync(fs.openSync);
if (fs.promises) {
  if (fs.promises.readFile) fs.promises.readFile = withEmfileRetryAsync(fs.promises.readFile);
  if (fs.promises.open) fs.promises.open = withEmfileRetryAsync(fs.promises.open);
}

const config = getSentryExpoConfig(__dirname);

// Use child processes instead of unstable worker threads on Windows to prevent
// jest-worker crashes and deserialization failures during heavy web graph bundling.
config.transformer.unstable_workerThreads = false;

// Limit concurrent worker processes on Windows to prevent file descriptor exhaustion
config.maxWorkers = Math.min(2, os.cpus()?.length || 1);

// Defer module evaluation until a binding is actually used. Barrel imports such as
// `lucide-react-native` (50+ call sites) and `react-native-svg` otherwise evaluate every
// export at startup, which dominates cold-start time on Android.
config.transformer.getTransformOptions = async () => ({
  transform: {
    experimentalImportSupport: false,
    inlineRequires: true,
  },
});

// Add support for .wasm files (required by expo-sqlite on web)
if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

// Non-application directories that Metro's file watcher should completely ignore.
// Excludes heavy build artifacts (android, ios), Python venvs, git databases, test mocks,
// and editor metadata to prevent Windows file handle exhaustion (EMFILE).
// Anchor workspace-level folders to __dirname so package subdirectories (e.g.
// node_modules/react-native-reanimated/scripts/*) are never accidentally blocked.
const escapeForRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const projectRootPattern = escapeForRegExp(__dirname).replace(/\\\\|\//g, '[\\\\/]');

const rootIgnoredFolders = [
  'android[\\\\/](?:build|\\.gradle|app[\\\\/]build)',
  'ios[\\\\/](?:build|Pods)',
  'backend',
  'supabase',
  'test',
  'docs',
  'scripts',
  'landing',
  '\\.expo',
  '\\.claude',
  '\\.cursor',
  '\\.vscode',
  '\\.agent',
  '\\.changelog',
  '\\.guide',
  '\\.zcode',
  'coverage',
  'node_modules[\\\\/]\\.cache',
];

const globalIgnoredFolders = [
  '\\.git',
  '\\.venv',
  'venv',
  '\\.pytest_cache',
  '__pycache__',
];

const existingBlocks = Array.isArray(config.resolver.blockList)
  ? config.resolver.blockList
  : config.resolver.blockList
  ? [config.resolver.blockList]
  : [];

// Match ignored folders whether Metro passes absolute paths (with forward or backslashes) or relative paths
const ignoredPattern = new RegExp(
  `(?:^(?:${projectRootPattern}[\\\\/])?(?:${rootIgnoredFolders.join('|')})(?:[\\\\/]|$))|` +
    `(?:(?:^|[\\\\/])(?:${globalIgnoredFolders.join('|')})(?:[\\\\/]|$))`,
  'i'
);

// Consolidate into a single case-insensitive RegExp as recommended by Metro on Windows
config.resolver.blockList = new RegExp(
  [
    ...existingBlocks.map((r) => (r instanceof RegExp ? r.source : r)),
    ignoredPattern.source,
  ]
    .filter(Boolean)
    .join('|'),
  'i'
);

// Silence Metro's repeated "invalid package.json exports" warning caused by
// @sentry/react-native 8.28's optional require('expo-router/build/global-state/router-store'),
// which was removed in expo-router 58. Returning an empty module preserves the exact
// runtime behavior (`mod?.store ?? null` -> `null`) without modifying app code or node_modules.
const expoRouterStorePath = path.join(
  __dirname,
  'node_modules',
  'expo-router',
  'build',
  'global-state',
  'router-store.js'
);
if (!fs.existsSync(expoRouterStorePath)) {
  const upstreamResolveRequest = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform, oldMetroModuleName) => {
    const requested = oldMetroModuleName ?? moduleName;
    if (
      requested === 'expo-router/build/global-state/router-store' &&
      typeof context.originModulePath === 'string' &&
      context.originModulePath.includes('@sentry')
    ) {
      return { type: 'empty' };
    }
    if (upstreamResolveRequest) {
      return oldMetroModuleName
        ? upstreamResolveRequest(context, moduleName, platform, oldMetroModuleName)
        : upstreamResolveRequest(context, moduleName, platform);
    }
    return context.resolveRequest(context, moduleName, platform);
  };
}

// Enhance server middleware for web SQLite SharedArrayBuffer / WASM support
config.server = config.server || {};
config.server.enhanceMiddleware = (middleware) => {
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    return middleware(req, res, next);
  };
};

module.exports = config;
