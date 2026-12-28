import { beforeAll, describe, expect, test } from 'bun:test';

import type { Database } from '@codeduel-backend-crab/database';
import { Logger } from '@codeduel-backend-crab/logger';
import { Router } from '@glass-cannon/router';

import type { Config } from '@/config';

import { RootController } from './controller';

describe('Route.Controller', () => {
  let router: Router;

  const config: Config = {
    host: 'localhost',
    port: 0,
    baseUrl: 'http://localhost/',
    descriptiveErrors: false,
    database: { host: 'localhost', port: 0 },
    logger: { level: 'silent', serviceName: 'test' },
    auth: {
      jwt: { issuer: 'issuer', audience: 'audience' },
      accessToken: { secret: 'access-secret', expiresIn: 60, cookie: { name: 'access-token' } },
      refreshToken: {
        secret: 'refresh-secret',
        expiresIn: 60,
        cleanupInterval: 60,
        cookie: { name: 'refresh-token' },
      },
      csrfToken: {
        secret: 'csrf-secret',
        headerName: 'X-CSRF-Token',
        cookie: { name: 'csrf-token' },
      },
      userDefaultRole: 'user',
      providers: {
        stateCookie: { name: 'state' },
        github: { clientId: 'github-client-id', clientSecret: 'github-client-secret' },
        gitlab: { applicationId: 'gitlab-app-id', secret: 'gitlab-secret' },
      },
    },
  };

  const request = async (method: string, path: string, body?: unknown): Promise<Response> =>
    await router.handle(
      new Request(`http://localhost/v1/auth${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    );

  beforeAll(() => {
    const logger = Logger.create(config.logger);
    router = Router.from(new RootController({} as Database, logger, config).setup());
  });

  test.each([
    ['/github', 'github', 'github.com'],
    ['/github/login', 'github', 'github.com'],
    ['/gitlab', 'gitlab', 'gitlab.com'],
    ['/gitlab/login', 'gitlab', 'gitlab.com'],
  ])('GET %s should start the login', async (path, provider, host) => {
    const response = await request('GET', path);

    expect(response.status).toBe(307);
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.host).toBe(host);
    expect(location.searchParams.get('redirect_uri')).toBe(
      `http://localhost/v1/auth/${provider}/callback`
    );
    expect(response.headers.get('set-cookie')).toEndWith(`Path=/v1/auth/${provider}/callback`);
  });

  test.each([
    ['GET', '/refresh'],
    ['POST', '/refresh'],
    ['GET', '/logout'],
    ['POST', '/logout'],
  ])('%s %s should not be handled as a provider', async (method, path) => {
    const response = await request(method, path);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'INVALID_CSRF_TOKEN' });
  });

  test('should keep the callback and token validation routes', async () => {
    const callback = await request('GET', '/github/callback');
    expect(callback.status).toBe(400);
    expect(await callback.json()).toBe('Invalid or missing state');

    const validation = await request('POST', '/validate_token', { token: 'invalid' });
    expect(validation.status).toBe(401);
  });

  test.each(['/unknown', '/unknown/login', '/constructor', '/validate_token'])(
    'GET %s should reject an unknown provider',
    async (path) => {
      expect((await request('GET', path)).status).toBe(400);
    }
  );
});
