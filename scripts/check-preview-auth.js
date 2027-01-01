// Check the values supplied by EAS itself, without loading local dotenv files.
if (process.env.EAS_BUILD_PROFILE === 'preview' && process.env.EAS_BUILD_PLATFORM === 'android') {
  const env = process.env;
  const missing = [];
  if (!env.EXPO_PUBLIC_SUPABASE_URL?.trim()) missing.push('EXPO_PUBLIC_SUPABASE_URL');
  if (!env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() && !env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()) {
    missing.push('EXPO_PUBLIC_SUPABASE_ANON_KEY or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  }
  if (!env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim()) missing.push('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID');

  if (missing.length) {
    console.error('Google sign-in requires these settings in the EAS preview environment');
    for (const name of missing) console.error('  - ' + name);
    process.exitCode = 1;
  }
}
