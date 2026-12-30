import { CodeChefApiError, fetchCodeChefProfile } from '@/platforms/codechef/api';

describe('codechef api adapter', () => {
  it('rejects empty usernames as invalid_username', async () => {
    await expect(fetchCodeChefProfile('   ')).rejects.toMatchObject({
      name: 'CodeChefApiError',
      kind: 'invalid_username',
    });
  });

  it('honestly reports unavailable instead of scraping HTML', async () => {
    await expect(fetchCodeChefProfile('gennady.korotkevich')).rejects.toBeInstanceOf(
      CodeChefApiError,
    );
    await expect(fetchCodeChefProfile('gennady.korotkevich')).rejects.toMatchObject({
      kind: 'unavailable',
    });
  });
});
