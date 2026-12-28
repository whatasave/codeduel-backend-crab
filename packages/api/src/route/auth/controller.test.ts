import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  jest,
  spyOn,
  test,
  type Mock,
} from 'bun:test';

import { Logger } from '@codeduel-backend-crab/logger';
import { Router, routes } from '@glass-cannon/router';

import { errorHandler } from '@/middleware/errors';
import { loggerDecorator } from '@/middleware/logger';
import type { PermissionRepository } from '@/route/permission/repository';
import { PermissionService } from '@/route/permission/service';
import type { User } from '@/route/user/data';
import type { UserRepository } from '@/route/user/repository';
import { UserService } from '@/route/user/service';

import type { Config } from './config';
import { AuthController } from './controller';
import type { AuthSession, JwtRefreshToken } from './data';
import { AuthMiddleware } from './middleware';
import type { AuthRepository } from './repository';
import { AuthService } from './service';

describe('Route.Auth.Controller', () => {
  let service: AuthService;
  let userService: UserService;
  let permissionService: PermissionService;
  let controller: AuthController;
  let router: Router;
  const config = {
    accessToken: {
      cookie: { name: 'access-token' },
    },
    refreshToken: {
      cookie: { name: 'refresh-token' },
    },
    csrfToken: {
      secret: 'csrf-secret',
      headerName: 'X-CSRF-Token',
      cookie: { name: 'csrf-token' },
    },
    serviceAuth: {
      headerName: 'x-token',
      token: 'service-secret',
    },
    providers: {
      stateCookie: { name: 'state' },
      github: {
        clientId: 'github-client-id',
        clientSecret: 'github-client-secret',
      },
      gitlab: {
        applicationId: 'gitlab-app-id',
        secret: 'gitlab-secret',
      },
    },
  } as Config;
  const clearedCookies = [
    `${config.accessToken.cookie.name}=; Max-Age=-1`,
    `${config.refreshToken.cookie.name}=; Max-Age=-1`,
    `${config.csrfToken.cookie.name}=; Max-Age=-1`,
  ].join(', ');
  const invalidCsrfBody = { error: 'Invalid or missing CSRF token', code: 'INVALID_CSRF_TOKEN' };
  const mockAccessToken = 'access-token';
  const mockRefreshToken = 'refresh-token';
  const mockJti = 'jti1';
  const mockSessionId = 1;

  function authRequest(
    path: string,
    options: { refreshToken?: string; csrfCookie?: string; csrfHeader?: string } = {}
  ): Request {
    const cookies = [`${config.accessToken.cookie.name}=${mockAccessToken}`];
    if (options.refreshToken !== undefined) {
      cookies.push(`${config.refreshToken.cookie.name}=${options.refreshToken}`);
    }
    if (options.csrfCookie !== undefined) {
      cookies.push(`${config.csrfToken.cookie.name}=${options.csrfCookie}`);
    }
    const headers = new Headers({ cookie: cookies.join('; ') });
    if (options.csrfHeader !== undefined) {
      headers.set(config.csrfToken.headerName, options.csrfHeader);
    }
    return new Request(`http://localhost${path}`, { method: 'POST', headers });
  }

  function validRequest(path: string): Request {
    const csrfToken = service.csrfToken(mockSessionId);
    return authRequest(path, {
      refreshToken: mockRefreshToken,
      csrfCookie: csrfToken,
      csrfHeader: csrfToken,
    });
  }

  beforeAll(() => {
    const repository = {} as AuthRepository;
    const userRepository = {} as UserRepository;
    const permissionRepository = {} as PermissionRepository;
    const logger = Logger.create({ level: 'silent', serviceName: 'test' });
    userService = new UserService(userRepository);
    permissionService = new PermissionService(permissionRepository);
    service = new AuthService(repository, permissionService, config);
    controller = new AuthController(
      service,
      userService,
      permissionService,
      new AuthMiddleware(service),
      logger,
      config,
      'http://localhost/v1/auth/'
    );
    router = Router.from(controller.setup());
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /validate_token', () => {
    const mockDate = new Date('2023-10-01T12:00:00Z').toISOString();
    const mockUser: User = {
      id: 1,
      username: 'username',
      name: 'Name',
      avatar: 'avatar.png',
      backgroundImage: 'background.png',
      biography: 'biography',
      createdAt: mockDate,
      updatedAt: mockDate,
    };
    const invalidToken = { error: 'Invalid token', code: 'INVALID_TOKEN' };
    const invalidServiceToken = {
      error: 'Invalid or missing service token',
      code: 'INVALID_SERVICE_TOKEN',
    };

    const validate = (
      body: unknown,
      serviceToken?: string,
      target: Router = router
    ): Response | Promise<Response> => {
      const headers = new Headers({ 'Content-Type': 'application/json' });
      if (serviceToken !== undefined) {
        headers.set(config.serviceAuth.headerName, serviceToken);
      }
      return target.handle(
        new Request('http://localhost/validate_token', {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
        })
      );
    };

    test('should return 401 when service token is missing or invalid', async () => {
      const spyVerify = spyOn(service, 'verifyAccessToken');

      const missing = await validate({ token: mockAccessToken });
      const invalid = await validate({ token: mockAccessToken }, 'wrong-token');

      expect(missing.status).toBe(401);
      expect(await missing.json()).toEqual(invalidServiceToken);
      expect(invalid.status).toBe(401);
      expect(await invalid.json()).toEqual(invalidServiceToken);
      expect(spyVerify).not.toHaveBeenCalled();
    });

    test('should return only the public user fields for a valid access token', async () => {
      const spyVerify = spyOn(service, 'verifyAccessToken').mockResolvedValue({
        iss: 'codeduel.it',
        aud: 'codeduel.it',
        exp: 1234567890,
        sub: mockUser.id,
        username: mockUser.username,
        permissions: [],
        sid: 1,
      });
      const spyById = spyOn(userService, 'byId').mockResolvedValue(mockUser);

      const response = await validate({ token: mockAccessToken }, config.serviceAuth.token);

      expect(spyVerify).toHaveBeenCalledWith(mockAccessToken, expect.any(Object));
      expect(spyById).toHaveBeenCalledWith(mockUser.id, expect.any(Object));
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        id: mockUser.id,
        username: mockUser.username,
        name: mockUser.name,
        avatar: mockUser.avatar,
        backgroundImage: mockUser.backgroundImage,
      });
    });

    test('should return 401 for an invalid access token', async () => {
      spyOn(service, 'verifyAccessToken').mockRejectedValue(new Error('invalid token'));

      const response = await validate({ token: 'invalid' }, config.serviceAuth.token);

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual(invalidToken);
    });

    test('should return 401 when user does not exist', async () => {
      spyOn(service, 'verifyAccessToken').mockResolvedValue({
        iss: 'codeduel.it',
        aud: 'codeduel.it',
        exp: 1234567890,
        sub: 999,
        username: 'missing',
        permissions: [],
        sid: 1,
      });
      spyOn(userService, 'byId').mockResolvedValue(undefined);

      const response = await validate({ token: mockAccessToken }, config.serviceAuth.token);

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual(invalidToken);
    });

    test('should return 500 when the user lookup fails', async () => {
      const logger = Logger.create({ level: 'silent', serviceName: 'test' });
      const routerWithErrorHandler = Router.from(
        routes({ middleware: loggerDecorator(logger).pipe(errorHandler(false)) }).use(
          controller.setup()
        )
      );
      spyOn(service, 'verifyAccessToken').mockResolvedValue({
        iss: 'codeduel.it',
        aud: 'codeduel.it',
        exp: 1234567890,
        sub: mockUser.id,
        username: mockUser.username,
        permissions: [],
        sid: 1,
      });
      spyOn(userService, 'byId').mockRejectedValueOnce(new Error('database unavailable'));

      const response = await validate(
        { token: mockAccessToken },
        config.serviceAuth.token,
        routerWithErrorHandler
      );

      expect(response.status).toBe(500);
      expect(await response.text()).toBe('Internal Server Error');
    });
  });

  describe('GET /:provider/login', () => {
    test.each([['github'], ['gitlab']])(
      'should redirect and derive state cookie path for %s',
      async (provider) => {
        const encodedState = 'encoded-state';
        const expectedCallbackUri = `http://localhost/v1/auth/${provider}/callback`;
        const expectedCallbackPath = `/v1/auth/${provider}/callback`;
        const spyEncodeState = spyOn(service, 'encodeState').mockReturnValue(encodedState);

        const response = await router.handle(
          new Request(`http://localhost/${provider}/login?redirect=https://example.com`)
        );

        expect(spyEncodeState).toHaveBeenCalledWith({
          csrfToken: expect.any(String) as string,
          redirect: 'https://example.com',
        });
        expect(response.status).toEqual(307);
        expect(response.headers.get('set-cookie')).toEqual(
          `${config.providers.stateCookie.name}=${encodedState}; Path=${expectedCallbackPath}`
        );

        const location = new URL(response.headers.get('location') ?? '');
        expect(location.searchParams.get('state')).toEqual(encodedState);
        expect(location.searchParams.get('redirect_uri')).toEqual(expectedCallbackUri);
      }
    );
  });

  describe('POST /refresh', () => {
    const mockDate = new Date('2023-10-01T12:00:00Z').toISOString();
    const mockUser: User = {
      id: 1,
      username: 'username',
      createdAt: mockDate,
      updatedAt: mockDate,
    };
    const mockAuthSession: AuthSession = {
      id: 1,
      userId: mockUser.id,
      tokenId: mockJti,
      provider: 'github',
      createdAt: mockDate,
      updatedAt: mockDate,
    };
    const mockJwtRefreshToken: JwtRefreshToken = {
      iss: 'codeduel.it',
      aud: 'codeduel.it',
      exp: 1234567890,
      jti: mockJti,
      sid: mockAuthSession.id,
      sub: mockUser.id,
    };

    let spyVerifyRefreshToken: Mock<AuthService['verifyRefreshToken']>;
    let spyRotateRefreshToken: Mock<AuthService['rotateRefreshToken']>;
    let spyUserById: Mock<UserService['byId']>;
    let spyAccessToken: Mock<AuthService['accessToken']>;
    let spyRefreshToken: Mock<AuthService['refreshToken']>;
    let spyByUserId: Mock<PermissionService['byUserId']>;

    beforeEach(() => {
      spyVerifyRefreshToken = spyOn(service, 'verifyRefreshToken').mockResolvedValue(
        mockJwtRefreshToken
      );
      spyRotateRefreshToken = spyOn(service, 'rotateRefreshToken').mockResolvedValue({
        status: 'rotated',
        session: mockAuthSession,
      });
      spyUserById = spyOn(userService, 'byId').mockResolvedValue(mockUser);
      spyAccessToken = spyOn(service, 'accessToken').mockResolvedValue(mockAccessToken);
      spyRefreshToken = spyOn(service, 'refreshToken').mockResolvedValue(mockRefreshToken);
      spyByUserId = spyOn(permissionService, 'byUserId').mockResolvedValue([]);
    });

    test('should refresh access, refresh and csrf token', async () => {
      const response = await router.handle(validRequest('/refresh'));

      expect(spyVerifyRefreshToken).toHaveBeenCalledWith(mockRefreshToken, expect.any(Object));
      expect(spyVerifyRefreshToken).toHaveBeenCalledTimes(1);

      expect(spyRotateRefreshToken).toHaveBeenCalledWith(
        mockJwtRefreshToken,
        expect.any(String),
        expect.any(Number),
        expect.any(Object)
      );
      expect(spyRotateRefreshToken).toHaveBeenCalledTimes(1);

      expect(spyUserById).toHaveBeenCalledWith(mockJwtRefreshToken.sub, expect.any(Object));
      expect(spyUserById).toHaveBeenCalledTimes(1);

      expect(spyByUserId).toHaveBeenCalledWith(mockUser.id, expect.any(Object));
      expect(spyByUserId).toHaveBeenCalledTimes(1);

      const newJti = spyRotateRefreshToken.mock.calls[0]?.[1] ?? '';
      expect(newJti).not.toEqual(mockJti);

      expect(spyAccessToken).toHaveBeenCalledWith(
        mockUser,
        [],
        mockAuthSession.id,
        expect.any(Number),
        expect.any(Object)
      );
      expect(spyAccessToken).toHaveBeenCalledTimes(1);
      expect(spyRefreshToken).toHaveBeenCalledWith(
        mockUser,
        mockAuthSession.id,
        newJti,
        expect.any(Number),
        expect.any(Object)
      );
      expect(spyRefreshToken).toHaveBeenCalledTimes(1);

      expect(response.status).toEqual(204);
      expect(response.headers.get('set-cookie')).toEqual(
        `${config.accessToken.cookie.name}=${mockAccessToken}, ${config.refreshToken.cookie.name}=${mockRefreshToken}, ${config.csrfToken.cookie.name}=${service.csrfToken(mockAuthSession.id)}`
      );
    });

    test('should revoke the session and logout when the refresh token is reused', async () => {
      spyRotateRefreshToken.mockResolvedValue({
        status: 'reused',
        sessionId: mockAuthSession.id,
        userId: mockUser.id,
      });

      const response = await router.handle(validRequest('/refresh'));

      expect(spyRotateRefreshToken).toHaveBeenCalledTimes(1);
      expect(response.status).toEqual(204);
      expect(response.headers.get('set-cookie')).toEqual(clearedCookies);
    });

    test('should logout when the refresh token has no session', async () => {
      spyRotateRefreshToken.mockResolvedValue({ status: 'invalid' });

      const response = await router.handle(validRequest('/refresh'));

      expect(spyRotateRefreshToken).toHaveBeenCalledTimes(1);
      expect(response.status).toEqual(204);
      expect(response.headers.get('set-cookie')).toEqual(clearedCookies);
    });

    test('should reject without csrf header before checking the refresh token', async () => {
      const response = await router.handle(
        authRequest('/refresh', { csrfCookie: service.csrfToken(mockSessionId) })
      );

      expect(response.status).toEqual(403);
      expect(await response.json()).toEqual(invalidCsrfBody);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(spyVerifyRefreshToken).not.toHaveBeenCalled();
    });

    test('should reject without csrf header', async () => {
      const response = await router.handle(
        authRequest('/refresh', {
          refreshToken: mockRefreshToken,
          csrfCookie: service.csrfToken(mockSessionId),
        })
      );

      expect(response.status).toEqual(403);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(spyVerifyRefreshToken).not.toHaveBeenCalled();
      expect(spyRotateRefreshToken).not.toHaveBeenCalled();
    });

    test('should reject without csrf cookie, leaving cookies untouched', async () => {
      const response = await router.handle(
        authRequest('/refresh', {
          refreshToken: mockRefreshToken,
          csrfHeader: service.csrfToken(mockSessionId),
        })
      );

      expect(response.status).toEqual(403);
      expect(await response.json()).toEqual(invalidCsrfBody);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(spyVerifyRefreshToken).not.toHaveBeenCalled();
      expect(spyRotateRefreshToken).not.toHaveBeenCalled();
    });

    test('should reject when csrf header and cookie do not match', async () => {
      const response = await router.handle(
        authRequest('/refresh', {
          refreshToken: mockRefreshToken,
          csrfCookie: service.csrfToken(mockSessionId),
          csrfHeader: 'other-token',
        })
      );

      expect(response.status).toEqual(403);
      expect(spyVerifyRefreshToken).not.toHaveBeenCalled();
    });

    test('should reject a csrf token bound to another session', async () => {
      const foreignToken = service.csrfToken(999);
      const response = await router.handle(
        authRequest('/refresh', {
          refreshToken: mockRefreshToken,
          csrfCookie: foreignToken,
          csrfHeader: foreignToken,
        })
      );

      expect(response.status).toEqual(403);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(spyVerifyRefreshToken).toHaveBeenCalledTimes(1);
      expect(spyRotateRefreshToken).not.toHaveBeenCalled();
    });

    test('should logout user due to a missing refresh token', async () => {
      const csrfToken = service.csrfToken(mockSessionId);
      const response = await router.handle(
        authRequest('/refresh', { csrfCookie: csrfToken, csrfHeader: csrfToken })
      );

      expect(spyVerifyRefreshToken).not.toHaveBeenCalled();
      expect(response.status).toEqual(204);
      expect(response.headers.get('set-cookie')).toEqual(clearedCookies);
    });

    test('should logout user due to an invalid refresh token', async () => {
      spyOn(service, 'verifyRefreshToken').mockRejectedValue(new Error('invalid signature'));

      const response = await router.handle(validRequest('/refresh'));

      expect(spyRotateRefreshToken).not.toHaveBeenCalled();
      expect(spyAccessToken).not.toHaveBeenCalled();

      expect(response.status).toEqual(204);
      expect(response.headers.get('set-cookie')).toEqual(clearedCookies);
    });

    test('should allow retrying the same token if signing fails', async () => {
      spyRefreshToken.mockRejectedValueOnce(new Error('signing failed'));

      const result = await Promise.resolve(router.handle(validRequest('/refresh'))).catch(
        (error: unknown) => error
      );
      expect(result).toEqual(new Error('signing failed'));
      expect(spyRotateRefreshToken).not.toHaveBeenCalled();

      const response = await router.handle(validRequest('/refresh'));
      expect(spyRotateRefreshToken).toHaveBeenCalledTimes(1);
      expect(response.status).toEqual(204);
      expect(response.headers.get('set-cookie')).toEqual(
        `${config.accessToken.cookie.name}=${mockAccessToken}, ${config.refreshToken.cookie.name}=${mockRefreshToken}, ${config.csrfToken.cookie.name}=${service.csrfToken(mockAuthSession.id)}`
      );
    });
  });

  describe('POST /logout', () => {
    const mockJwtRefreshToken: JwtRefreshToken = {
      iss: 'codeduel.it',
      aud: 'codeduel.it',
      exp: 1234567890,
      jti: mockJti,
      sid: 1,
      sub: 1,
    };

    let spyVerifyRefreshToken: Mock<AuthService['verifyRefreshToken']>;
    let spyDeleteSession: Mock<AuthService['deleteSession']>;

    beforeEach(() => {
      spyVerifyRefreshToken = spyOn(service, 'verifyRefreshToken').mockResolvedValue(
        mockJwtRefreshToken
      );
      spyDeleteSession = spyOn(service, 'deleteSession').mockResolvedValue();
    });

    test('should log the user out and remove the session', async () => {
      const response = await router.handle(validRequest('/logout'));

      expect(spyVerifyRefreshToken).toHaveBeenCalledWith(mockRefreshToken, expect.any(Object));
      expect(spyVerifyRefreshToken).toHaveBeenCalledTimes(1);

      expect(spyDeleteSession).toHaveBeenCalledWith(mockJwtRefreshToken.sid, expect.any(Object));
      expect(spyDeleteSession).toHaveBeenCalledTimes(1);

      expect(response.status).toEqual(204);
      expect(response.headers.get('set-cookie')).toEqual(clearedCookies);
    });

    test('should clear cookies when the refresh token is invalid', async () => {
      spyOn(service, 'verifyRefreshToken').mockRejectedValue(new Error('jwt expired'));

      const response = await router.handle(validRequest('/logout'));

      expect(spyDeleteSession).not.toHaveBeenCalled();
      expect(response.status).toEqual(204);
      expect(response.headers.get('set-cookie')).toEqual(clearedCookies);
    });

    test('should reject without csrf cookie, leaving cookies and session untouched', async () => {
      const response = await router.handle(
        authRequest('/logout', { refreshToken: mockRefreshToken })
      );

      expect(response.status).toEqual(403);
      expect(await response.json()).toEqual(invalidCsrfBody);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(spyVerifyRefreshToken).not.toHaveBeenCalled();
      expect(spyDeleteSession).not.toHaveBeenCalled();
    });

    test('should reject a cross-site logout without csrf header', async () => {
      const response = await router.handle(
        authRequest('/logout', {
          refreshToken: mockRefreshToken,
          csrfCookie: service.csrfToken(mockSessionId),
        })
      );

      expect(response.status).toEqual(403);
      expect(await response.json()).toEqual(invalidCsrfBody);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(spyVerifyRefreshToken).not.toHaveBeenCalled();
      expect(spyDeleteSession).not.toHaveBeenCalled();
    });

    test('should reject a csrf token bound to another session', async () => {
      const foreignToken = service.csrfToken(999);
      const response = await router.handle(
        authRequest('/logout', {
          refreshToken: mockRefreshToken,
          csrfCookie: foreignToken,
          csrfHeader: foreignToken,
        })
      );

      expect(response.status).toEqual(403);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(spyDeleteSession).not.toHaveBeenCalled();
    });
  });
});
