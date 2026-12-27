/**
 * Single source of truth for all public brand, social, support, and legal links.
 * Read directly from .env (with safe fallbacks), so changing .env updates
 * every legal screen, contact link, and about section across the entire app.
 */
export const AppConfig = {
  appName: 'peryfi.ai',
  company: process.env.EXPO_PUBLIC_MADE_BY || 'Bytescom',
  companyUrl: process.env.EXPO_PUBLIC_MADE_BY_URL || 'https://github.com/bytescom',
  xAccount: process.env.EXPO_PUBLIC_X_ACCOUNT || 'https://x.com/justpankajk',
  contactEmail:
    process.env.EXPO_PUBLIC_CONTACT_EMAIL ||
    process.env.EXPO_PUBLIC_SUPPORT_EMAIL ||
    'hello.bytescom@gmail.com',
  webUrl: (process.env.EXPO_PUBLIC_WEB_URL || 'https://peryfi.example/').replace(/\/+$/, ''),
  get termsUrl(): string {
    return (
      process.env.EXPO_PUBLIC_TERMS_URL ||
      process.env.TERMS_URL ||
      `${this.webUrl}/terms`
    );
  },
  get privacyUrl(): string {
    return (
      process.env.EXPO_PUBLIC_PRIVACY_URL ||
      process.env.PRIVACY_URL ||
      `${this.webUrl}/privacy`
    );
  },
};
