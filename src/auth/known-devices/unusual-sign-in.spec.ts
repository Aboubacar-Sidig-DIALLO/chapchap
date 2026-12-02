import { isUnusualSignIn } from './unusual-sign-in';

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const CHROME_WINDOWS_UPDATED =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0 Safari/537.36';
const FIREFOX_LINUX =
  'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';

describe('connexion inhabituelle depuis un appareil de confiance', () => {
  it('ne s’inquiète pas du même navigateur, même mis à jour, dans la même ville', () => {
    expect(
      isUnusualSignIn(
        { userAgent: CHROME_WINDOWS, location: 'Paris' },
        { userAgent: CHROME_WINDOWS_UPDATED, location: 'paris' },
      ),
    ).toBe(false);
  });

  it('repère un autre navigateur (cookie copié)', () => {
    expect(
      isUnusualSignIn(
        { userAgent: CHROME_WINDOWS, location: null },
        { userAgent: FIREFOX_LINUX, location: null },
      ),
    ).toBe(true);
  });

  it('repère une autre ville', () => {
    expect(
      isUnusualSignIn(
        { userAgent: CHROME_WINDOWS, location: 'Paris' },
        { userAgent: CHROME_WINDOWS, location: 'Lagos' },
      ),
    ).toBe(true);
  });

  it('ne conclut rien d’une ville inconnue', () => {
    expect(
      isUnusualSignIn(
        { userAgent: CHROME_WINDOWS, location: null },
        { userAgent: CHROME_WINDOWS, location: 'Lagos' },
      ),
    ).toBe(false);
  });
});
