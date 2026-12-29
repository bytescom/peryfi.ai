const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PACKAGE_NAME = 'com.bytescom.peryfi';
const KEY_ALIAS = 'androiddebugkey';
const STORE_PASS = 'android';
const KEY_PASS = 'android';
const DNAME = 'CN=Android Debug,O=Android,C=US';
const WINDOWS_JDK17_FALLBACK =
  'C:\\Program Files\\Microsoft\\jdk-17.0.19.10-hotspot\\bin\\keytool.exe';

function canRunKeytool(bin) {
  try {
    execFileSync(bin, ['-help'], { stdio: 'ignore' });
    return true;
  } catch (err) {
    // keytool -help may exit non-zero on some JDK versions, so ENOENT is the real "not found" signal.
    return err && err.code !== 'ENOENT';
  }
}

function findKeytool() {
  const exeName = process.platform === 'win32' ? 'keytool.exe' : 'keytool';

  if (canRunKeytool('keytool')) {
    return 'keytool';
  }

  if (process.env.JAVA_HOME) {
    const javaHomeKeytool = path.join(process.env.JAVA_HOME, 'bin', exeName);
    if (fs.existsSync(javaHomeKeytool)) {
      return javaHomeKeytool;
    }
  }

  if (process.platform === 'win32' && fs.existsSync(WINDOWS_JDK17_FALLBACK)) {
    return WINDOWS_JDK17_FALLBACK;
  }

  throw new Error(
    'Could not locate JDK keytool. Install JDK 17 (e.g. Microsoft OpenJDK 17) or set JAVA_HOME and retry.'
  );
}

function extractFingerprint(output, label) {
  const regex = new RegExp(`^\\s*${label}:\\s*([0-9A-Fa-f:]+)\\s*$`, 'm');
  const match = output.match(regex);
  return match ? match[1].toUpperCase() : null;
}

function main() {
  const keytool = findKeytool();
  const androidDir = path.join(os.homedir(), '.android');
  const keystorePath = path.join(androidDir, 'debug.keystore');

  let created = false;
  if (!fs.existsSync(keystorePath)) {
    fs.mkdirSync(androidDir, { recursive: true });
    execFileSync(
      keytool,
      [
        '-genkeypair',
        '-noprompt',
        '-keystore',
        keystorePath,
        '-alias',
        KEY_ALIAS,
        '-storepass',
        STORE_PASS,
        '-keypass',
        KEY_PASS,
        '-keyalg',
        'RSA',
        '-keysize',
        '2048',
        '-validity',
        '10000',
        '-dname',
        DNAME,
      ],
      { stdio: 'pipe' }
    );
    created = true;
  }

  const listOutput = execFileSync(
    keytool,
    [
      '-list',
      '-v',
      '-keystore',
      keystorePath,
      '-alias',
      KEY_ALIAS,
      '-storepass',
      STORE_PASS,
      '-keypass',
      KEY_PASS,
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const sha1 = extractFingerprint(listOutput, 'SHA1');
  const sha256 = extractFingerprint(listOutput, 'SHA256');

  if (!sha1 || !sha256) {
    throw new Error('Failed to parse SHA-1 / SHA-256 fingerprints from keytool output.');
  }

  console.log('=== Android Debug Keystore Ready ===');
  console.log(`Status:       ${created ? 'Created new debug keystore' : 'Reused existing debug keystore'}`);
  console.log(`Keytool:      ${keytool}`);
  console.log(`Keystore:     ${keystorePath}`);
  console.log(`Alias:        ${KEY_ALIAS}`);
  console.log(`Package Name: ${PACKAGE_NAME}`);
  console.log('');
  console.log(`SHA-1:   ${sha1}`);
  console.log(`SHA-256: ${sha256}`);
  console.log('');
  console.log('Next steps:');
  console.log('1. Local debug SHA-1 (above): use this for local `expo run:android` builds.');
  console.log('2. EAS-managed SHA-1: run `eas credentials -p android` (select development / preview / production)');
  console.log('   to get the SHA-1 used by EAS Cloud builds (`npm run build:dev`, `npm run build:apk`, `npm run build:store`).');
  console.log('3. Google Cloud Console -> APIs & Services -> Credentials:');
  console.log(`   - Create Android OAuth 2.0 Client ID(s) with package "${PACKAGE_NAME}" + each SHA-1 above.`);
  console.log('   - Create a Web OAuth 2.0 Client ID for Supabase & native ID token audience.');
  console.log('4. Paste the Web Client ID into:');
  console.log('   - root .env as EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<web-client-id>');
  console.log('   - Supabase Dashboard -> Authentication -> Providers -> Google (Client ID + Secret).');
  console.log('5. See docs/android-dev-build-google-auth.md for the full walkthrough.');
}

try {
  main();
} catch (err) {
  console.error(`[android:sha1] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
