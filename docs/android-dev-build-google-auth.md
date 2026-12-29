# Android Development Build & Google Sign-In Setup

This guide walks through setting up Android signing fingerprints (local debug + EAS-managed), configuring Google Cloud Console and Supabase Auth for native Google Sign-In (`react-native-nitro-google-signin`), and building/running an Expo Development Build APK on a physical Android device without Android Studio.

> **Why a Development Build is required:** `react-native-nitro-google-signin` (Credential Manager / One Tap) and native voice/audio modules cannot run in Expo Go. You need an Expo Development Build APK installed once on your device; after that, JS changes reload live over Metro.

---

## 1. Obtain Both Android SHA-1 Fingerprints

Google Sign-In checks that the requesting app matches **both** its package name (`com.bytescom.peryfi`) and the signing certificate's SHA-1 fingerprint. You will typically need **two** (or three, with Play App Signing) Android OAuth 2.0 Client IDs:

### A. Local Debug Keystore SHA-1 (for local `expo run:android` builds)

Run:

```powershell
npm run android:sha1
```

What [scripts/setup-android-keystore.js](../scripts/setup-android-keystore.js) does:
- Locates JDK `keytool` (`PATH`, `JAVA_HOME\bin\keytool.exe`, or Windows Microsoft JDK 17 fallback).
- Creates `%USERPROFILE%\.android\debug.keystore` if it does not already exist (idempotent — alias `androiddebugkey`, storepass/keypass `android`, RSA 2048, validity 10,000 days).
- Prints the exact **SHA-1** and **SHA-256** fingerprints for `com.bytescom.peryfi`.

> **Security:** Never copy `*.keystore`, `*.jks`, or `credentials/` into this repository. They are gitignored in `.gitignore`.

### B. EAS-Managed Keystore SHA-1 (for cloud builds via `eas build`)

EAS Cloud signs `development`, `preview`, and `production` APKs/AABs with an EAS-managed keystore — **not** your local `debug.keystore`.

Run:

```powershell
eas credentials -p android
```

1. Select the build profile (`development` first; repeat for `preview` / `production` if they use a different keystore).
2. View the current **Keystore** details and copy the **SHA1 Fingerprint** (and optionally SHA-256).
3. If no keystore exists yet for `development`, EAS can generate and manage one automatically the first time you run `npm run build:dev` (or via `eas credentials -p android`).

---

## 2. Configure Google Cloud Console OAuth 2.0 Clients

Open **Google Cloud Console → APIs & Services → Credentials** (in the project linked to your app's OAuth consent screen).

### A. Android OAuth 2.0 Client(s)

Create one **Android** OAuth client ID per signing SHA-1 fingerprint:

1. Click **Create Credentials → OAuth client ID**.
2. Application type: **Android**.
3. Package name: `com.bytescom.peryfi`
4. SHA-1 certificate fingerprint: paste your **EAS-managed `development` SHA-1** (and create another Android client for your **local debug SHA-1**, and later your **Google Play App Signing SHA-1** for store releases).
5. Save.

> You do **not** put the Android Client ID in `.env`. Native Google Sign-In uses the Android client automatically for signature verification while issuing ID tokens for the **Web** Client ID audience.

### B. Web OAuth 2.0 Client

1. Click **Create Credentials → OAuth client ID**.
2. Application type: **Web application**.
3. Authorized redirect URIs: add your Supabase callback URL:
   ```text
   https://<your-project-ref>.supabase.co/auth/v1/callback
   ```
4. Copy both the **Client ID** (`*.apps.googleusercontent.com`) and **Client secret**.

---

## 3. Configure `.env` and Supabase Auth

### A. Local `.env`

In the repository root `.env` (never commit this file), paste the **Web** OAuth Client ID:

```dotenv
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<your-web-client-id>.apps.googleusercontent.com
```

> Use the **Web** Client ID here, not an Android Client ID. Using an Android Client ID causes `DEVELOPER_ERROR` during Credential Manager sign-in.

If you build standalone `preview` or `production` APKs on EAS Cloud, remember `.env` is gitignored — also configure `EXPO_PUBLIC_*` variables in **EAS Environment Variables** (`eas env:create` or the Expo Dashboard). For a **development client**, Metro loads your local `.env` when bundling JS.

### B. Supabase Dashboard

1. Open **Supabase Dashboard → Authentication → Providers → Google**.
2. Enable Google Sign-In.
3. Paste the **Web** OAuth **Client ID** and **Client secret**.
4. Save.
   - `src/lib/auth/nativeGoogleSignIn.ts` generates a random `rawNonce`, sends its SHA-256 hex digest (`hashedNonce`) to Google, and passes `{ idToken, nonce: rawNonce }` to `supabase.auth.signInWithIdToken`. Keep nonce verification enabled in Supabase.

---

## 4. Build & Install the Expo Development Build APK (Cloud — No Android Studio Needed)

`eas.json` already defines the `development` profile with:
- `"developmentClient": true`
- `"distribution": "internal"`
- `"android": { "buildType": "apk" }`

Kick off the cloud build:

```powershell
npm run build:dev
```

When it finishes:
1. Open the EAS build URL or scan the QR code on your physical Android phone (ARM64).
2. Download and install the APK (allow "Install unknown apps" if prompted).

> **Note:** `app.json` configures `expo-build-properties` with `"buildArchs": ["arm64-v8a"]`. That is ideal for modern physical Android phones, but x86_64 Android emulators cannot install an `arm64-v8a`-only APK.

---

## 5. Connect the Dev Build to Metro & Local FastAPI

1. Find your PC's LAN IPv4 address (Windows PowerShell):
   ```powershell
   Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -notmatch 'Loopback' } | Select-Object InterfaceAlias, IPAddress
   ```
2. Update root `.env` so the phone can reach FastAPI (a phone's `localhost` is the phone itself, not your PC):
   ```dotenv
   EXPO_PUBLIC_FASTAPI_URL=http://<LAN_IP>:8000
   ```
   Make sure your phone and PC are on the same Wi-Fi network, and allow port `8000` through Windows Defender Firewall if needed.
3. Start FastAPI bound to all interfaces (`0.0.0.0`):
   ```powershell
   uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8000 --reload
   ```
4. Start Metro in dev-client mode:
   ```powershell
   npx expo start --dev-client
   ```
5. Open the installed **peryfi.ai** development build on your phone and scan the QR code (or connect to `http://<LAN_IP>:8081`).

---

## 6. Quick Troubleshooting

| Symptom | Likely Cause & Fix |
| :--- | :--- |
| `DEVELOPER_ERROR` or silent cancel after picking account | SHA-1 mismatch or wrong Client ID. Verify `com.bytescom.peryfi`, confirm **both** local debug and EAS-managed SHA-1s have Android OAuth clients, and ensure `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is the **Web** Client ID. |
| `Google Sign-In is not configured (missing EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID)` | `.env` value is empty or Metro needs a cache restart (`npx expo start --dev-client -c`). |
| `Google Sign-In requires a development or release build` | App was opened in Expo Go. Open the installed dev build APK instead. |
| Dev build cannot reach FastAPI | `EXPO_PUBLIC_FASTAPI_URL` still points to `localhost`, FastAPI isn't bound to `0.0.0.0`, or Windows Firewall blocks port `8000`. Note: Android allows cleartext HTTP in debug/dev builds; release/preview builds should use `https://`. |
| Build warnings / errors on React Native `0.88.1` | `react-native-nitro-google-signin@2.3.1` lists tested RN versions up to `0.87` in its `compatibility.json`. Test sign-in after the first dev build and check for package updates if native compilation fails. |
| iOS build setup later | Replace `iosUrlScheme` placeholder in `app.json` (`com.googleusercontent.apps.PLACEHOLDER-IOS-CLIENT-ID`) with your real reversed iOS client ID and set `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`. |
