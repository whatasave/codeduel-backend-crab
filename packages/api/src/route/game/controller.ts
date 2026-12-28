import type { Logger } from '@codeduel-backend-crab/logger';
import { route, routes, type NodeBuilder } from '@glass-cannon/router';
import { validated } from '@glass-cannon/typebox';
import { Type } from '@sinclair/typebox';

import { loggerDecorator } from '@/middleware/logger';

import {
  CreateGame,
  GameMode,
  GameOfUser,
  GameWithUserData,
  ShareCode,
  UpdateGameUser,
} from './data';
import type { GameService } from './service';

// Not Type.Integer(): params are converted before validation, which would turn "1.5" into 1.
const PathId = Type.Number({ multipleOf: 1, minimum: 1, maximum: 2147483647 });

export class GameController {
  constructor(
    private readonly gameService: GameService,
    private readonly logger: Logger
  ) {}

  setup(): NodeBuilder {
    return routes({ middleware: loggerDecorator(this.logger) })
      .use(this.all)
      .use(this.modes)
      .use(this.create)
      .use(this.submit)
      .use(this.shareCode)
      .use(this.byUserId)
      .use(this.endGame)
      .use(this.byId);
  }

  all = route<{ logger: Logger }>(
    validated({
      method: 'GET',
      path: '/',
      schema: {
        response: {
          200: Type.Array(GameWithUserData),
        },
      },
      handler: async ({ logger }) => {
        return { status: 200, body: await this.gameService.all(logger) };
      },
    })
  );

  modes = route<{ logger: Logger }>(
    validated({
      method: 'GET',
      path: '/modes',
      schema: {
        response: {
          200: Type.Array(GameMode),
        },
      },
      handler: async ({ logger }) => {
        return { status: 200, body: await this.gameService.modes(logger) };
      },
    })
  );

  byId = route<{ logger: Logger }>(
    validated({
      method: 'GET',
      path: '/:id',
      schema: {
        params: {
          id: PathId,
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
          404: Type.Undefined(),
        },
      },
      handler: async ({ body, logger }) => {
        const updated = await this.gameService.updateSubmission(body, logger);
        if (!updated) return { status: 404 };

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
          id: PathId,
        },
        response: {
          204: Type.Undefined(),
          404: Type.Undefined(),
          409: Type.Undefined(),
        },
      },
      handler: async ({ params, logger }) => {
        const result = await this.gameService.endGame(params.id, logger);
        if (result === 'not_found') return { status: 404 };
        if (result === 'already_ended') return { status: 409 };

        return { status: 204 };
      },
    })
  );

  shareCode = route<{ logger: Logger }>(
    validated({
      method: 'POST',
      path: '/sharecode',
      schema: {
        body: ShareCode,
        response: {
          204: Type.Undefined(),
          404: Type.Undefined(),
        },
      },
      handler: async ({ body, logger }) => {
        const updated = await this.gameService.shareCode(body, logger);
        if (!updated) return { status: 404 };

        return { status: 204 };
      },
    })
  );

  byUserId = route<{ logger: Logger }>(
    validated({
      method: 'GET',
      path: '/user/:id',
      schema: {
        params: {
          id: PathId,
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
