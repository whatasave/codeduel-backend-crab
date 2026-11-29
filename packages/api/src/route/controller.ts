import type { Database } from '@codeduel-backend-crab/database';
import type { Logger } from '@codeduel-backend-crab/logger';
import { routes, type NodeBuilder } from '@glass-cannon/router';
import { json, text } from '@glass-cannon/server-bun';
import { openapi } from '@glass-cannon/typebox';

import type { Config } from '@/config';
import { errorHandler } from '@/middleware/errors';
import { loggerDecorator, logRequests } from '@/middleware/logger';
import { traceRequests } from '@/middleware/trace';

import { AuthController } from './auth/controller';
import { AuthMiddleware } from './auth/middleware';
import { AuthRepository } from './auth/repository';
import { AuthService } from './auth/service';
import { ChallengeController } from './challenge/controller';
import { ChallengeRepository } from './challenge/repository';
import { ChallengeService } from './challenge/service';
import { GameController } from './game/controller';
import { GameRepository } from './game/repository';
import { GameService } from './game/service';
import { HealthController } from './health/controller';
import { HealthService } from './health/service';
import { PermissionRepository } from './permission/repository';
import { PermissionService } from './permission/service';
import { ScalarController } from './scalar/controller';
import { UserController } from './user/controller';
import { UserRepository } from './user/repository';
import { UserService } from './user/service';

export class RootController {
  private readonly logger: Logger;
  private readonly descriptiveErrors: boolean;

  private readonly userRepository: UserRepository;
  private readonly challengeRepository: ChallengeRepository;
  private readonly authRepository: AuthRepository;
  private readonly gameRepository: GameRepository;
  private readonly permissionRepository: PermissionRepository;

  private readonly healthService: HealthService;
  private readonly userService: UserService;
  private readonly challengeService: ChallengeService;
  private readonly authService: AuthService;
  private readonly gameService: GameService;
  private readonly permissionService: PermissionService;

  private readonly scalarController: ScalarController;
  private readonly healthController: HealthController;
  private readonly userController: UserController;
  private readonly challengeController: ChallengeController;
  private readonly authController: AuthController;
  private readonly gameController: GameController;
  private readonly authMiddleware: AuthMiddleware;

  constructor(database: Database, logger: Logger, config: Config) {
    const authLogger = logger.group({ type: 'auth' });

    this.logger = logger;
    this.descriptiveErrors = config.descriptiveErrors;

    this.userRepository = new UserRepository(database);
    this.challengeRepository = new ChallengeRepository(database);
    this.authRepository = new AuthRepository(database);
    this.gameRepository = new GameRepository(database);
    this.permissionRepository = new PermissionRepository(database);

    this.healthService = new HealthService();
    this.userService = new UserService(this.userRepository);
    this.challengeService = new ChallengeService(this.challengeRepository);
    this.permissionService = new PermissionService(this.permissionRepository);
    this.authService = new AuthService(this.authRepository, this.permissionService, config.auth);
    this.gameService = new GameService(this.gameRepository);

    this.authMiddleware = new AuthMiddleware(this.authService);
    this.scalarController = new ScalarController();
    this.healthController = new HealthController(this.healthService);
    this.userController = new UserController(
      this.userService,
      this.authMiddleware,
      logger.group({ type: 'user' })
    );
    this.challengeController = new ChallengeController(
      this.challengeService,
      this.authMiddleware,
      logger.group({ type: 'challenge' })
    );
    this.authController = new AuthController(
      this.authService,
      this.userService,
      this.permissionService,
      authLogger,
      config.auth,
      `${config.baseUrl}v1/auth/`
    );
    this.gameController = new GameController(
      this.gameService,
      this.authMiddleware,
      logger.group({ type: 'game' })
    );
  }

  startTokenCleanup(): () => void {
    return this.authService.scheduleTokenCleanup(this.logger.group({ type: 'auth' }));
  }

  setup(): NodeBuilder {
    const node = routes({
      prefix: '/v1',
      middleware: traceRequests(this.logger)
        .pipe(loggerDecorator(this.logger))
        .pipe(logRequests)
        .pipe(errorHandler(this.descriptiveErrors)),
    })
      .group({ prefix: '/scalar' }, this.scalarController.setup())
      .group({ prefix: '/health' }, this.healthController.setup())
      .group({ prefix: '/user' }, this.userController.setup())
      .group({ prefix: '/challenge' }, this.challengeController.setup())
      .group({ prefix: '/auth' }, this.authController.setup())
      .group({ prefix: '/game' }, this.gameController.setup());

    const openApiSpec = openapi(node);
    node.route({
      method: 'GET',
      path: '/openapi',
      handler: async () => json({ status: 200, body: openApiSpec }),
    });

    node.route({
      method: 'GET',
      path: '/',
      handler: async () =>
        text({
          status: 301,
          body: 'Redirecting to /v1/scalar',
          headers: {
            Location: '/v1/scalar',
          },
        }),
    });

    return node;
  }
}
