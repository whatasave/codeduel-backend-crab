import type { Logger } from '@codeduel-backend-crab/logger';
import { route, routes, type NodeBuilder } from '@glass-cannon/router';
import { validated } from '@glass-cannon/typebox';
import { Type } from '@sinclair/typebox';

import { loggerDecorator } from '@/middleware/logger';
import type { AuthMiddleware } from '@/route/auth/middleware';
import { User } from '@/route/user/data';

import {
  CreateGame,
  Game,
  GameOfUser,
  GameWithUserData,
  ShareCodeBody,
  UpdateGameUser,
} from './data';
import type { GameService } from './service';

export class GameController {
  constructor(
    private readonly gameService: GameService,
    private readonly authMiddleware: AuthMiddleware,
    private readonly logger: Logger
  ) {}

  setup(): NodeBuilder {
    return routes({ middleware: loggerDecorator(this.logger) })
      .use(this.byId)
      .use(this.create)
      .use(this.submit)
      .use(this.endGame)
      .use(this.shareCode())
      .use(this.byUserId);
  }

  byId = route<{ logger: Logger }>(
    validated({
      method: 'GET',
      path: '/:id',
      schema: {
        params: {
          id: Game.properties.id,
        },
        response: {
          200: GameWithUserData,
          404: Type.Undefined(),
        },
      },
      handler: async ({ params, logger }) => {
        const game = await this.gameService.byId(params.id, logger);
        if (!game) return { status: 404 };

        return { status: 200, body: game };
      },
    })
  );

  create = route<{ logger: Logger }>(
    validated({
      method: 'POST',
      path: '/',
      schema: {
        body: CreateGame,
        response: {
          201: GameWithUserData,
        },
      },
      handler: async ({ body, logger }) => {
        const game = await this.gameService.create(body, logger);

        return { status: 201, body: game };
      },
    })
  );

  submit = route<{ logger: Logger }>(
    validated({
      method: 'POST',
      path: '/submit',
      schema: {
        body: UpdateGameUser,
        response: {
          204: Type.Undefined(),
        },
      },
      handler: async ({ body, logger }) => {
        await this.gameService.updateSubmission(body, logger);

        return { status: 204 };
      },
    })
  );

  endGame = route<{ logger: Logger }>(
    validated({
      method: 'POST',
      path: '/:id/end',
      schema: {
        params: {
          id: User.properties.id,
        },
        response: {
          204: Type.Undefined(),
        },
      },
      handler: async ({ params, logger }) => {
        await this.gameService.endGame(params.id, logger);

        return { status: 204 };
      },
    })
  );

  shareCode(): NodeBuilder<{ logger: Logger }> {
    return route<{ logger: Logger }>(
      validated({
        method: 'POST',
        path: '/sharecode',
        middleware: this.authMiddleware.requireAuth(),
        schema: {
          body: ShareCodeBody,
          response: {
            204: Type.Undefined(),
          },
        },
        handler: async ({ body, user, logger }) => {
          await this.gameService.shareCode({ ...body, userId: user.id }, logger);

          return { status: 204 };
        },
      })
    );
  }

  byUserId = route<{ logger: Logger }>(
    validated({
      method: 'GET',
      path: '/user/:id',
      schema: {
        params: {
          id: User.properties.id,
        },
        response: {
          200: Type.Array(GameOfUser),
        },
      },
      handler: async ({ params, logger }) => {
        const games = await this.gameService.byUserId(params.id, logger);

        return { status: 200, body: games };
      },
    })
  );
}
