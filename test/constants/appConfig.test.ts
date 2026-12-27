import { AppConfig } from '../../src/constants/appConfig';

describe('AppConfig universal social & legal configuration', () => {
  it('uses peryfi.ai as the app brand name', () => {
    expect(AppConfig.appName).toBe('peryfi.ai');
  });

  it('loads valid company name and URL', () => {
    expect(AppConfig.company).toBeTruthy();
    expect(AppConfig.companyUrl).toMatch(/^https?:\/\//);
  });

  it('loads valid contact email address', () => {
    expect(AppConfig.contactEmail).toContain('@');
  });

  it('provides clean web URL without trailing slash', () => {
    expect(AppConfig.webUrl).toMatch(/^https?:\/\//);
    expect(AppConfig.webUrl.endsWith('/')).toBe(false);
  });

  it('derives terms and privacy URLs from webUrl when not explicitly overridden', () => {
    expect(AppConfig.termsUrl).toContain('/terms');
    expect(AppConfig.privacyUrl).toContain('/privacy');
  });

  it('includes valid X account profile URL', () => {
    expect(AppConfig.xAccount).toContain('x.com');
  });
});
