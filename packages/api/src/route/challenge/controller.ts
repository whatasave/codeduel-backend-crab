import type { Logger } from '@codeduel-backend-crab/logger';
import { route, routes, type NodeBuilder } from '@glass-cannon/router';
import { validated } from '@glass-cannon/typebox';
import { Type } from '@sinclair/typebox';

import { loggerDecorator } from '@/middleware/logger';
import type { AuthMiddleware } from '@/route/auth/middleware';

import {
  ChallengeWithUser,
  ChallengeWithUserAndTestCases,
  CreateChallengeBody,
  UpdateChallenge,
  Challenge,
} from './data';
import type { ChallengeService } from './service';

// Not Type.Integer(): params are converted before validation, which would turn "1.5" into 1.
const ChallengeId = Type.Number({ multipleOf: 1, minimum: 1, maximum: 2147483647 });

const ForbiddenResponse = Type.Object({
  error: Type.String(),
  code: Type.Union([Type.Literal('FORBIDDEN'), Type.Literal('INVALID_CSRF_TOKEN')]),
});

export class ChallengeController {
  constructor(
    private readonly challengeService: ChallengeService,
    private readonly authMiddleware: AuthMiddleware,
    private readonly logger: Logger
  ) {}

  setup(): NodeBuilder {
    return routes({ middleware: loggerDecorator(this.logger) })
      .use(this.byId)
      .use(this.all)
      .use(this.create())
      .use(this.update())
      .use(this.delete())
      .use(this.random);
  }

  byId = route<{ logger: Logger }>(
    validated({
      method: 'GET',
      path: '/:id',
      schema: {
        params: { id: ChallengeId },
        response: {
          200: ChallengeWithUserAndTestCases,
          404: Type.Undefined(),
        },
      },
      handler: async ({ params, logger }) => {
        const { id } = params;
        const challenge = await this.challengeService.byId(id, logger);
        if (!challenge) return { status: 404 };
        return { status: 200, body: challenge };
      },
    })
  );

  all = route<{ logger: Logger }>(
    validated({
      method: 'GET',
      path: '/',
      schema: {
        response: {
          200: Type.Array(ChallengeWithUser),
        },
      },
      handler: async ({ logger }) => {
        return { status: 200, body: await this.challengeService.all(logger) };
      },
    })
  );

  create(): NodeBuilder<{ logger: Logger }> {
    return route<{ logger: Logger }>(
      validated({
        method: 'POST',
        path: '/',
        middleware: this.authMiddleware.requirePermission({
          resource: 'challenge',
          name: 'create',
        }),
        schema: {
          body: CreateChallengeBody,
          response: {
            201: Challenge,
            409: Type.Undefined(),
          },
        },
        handler: async ({ body, user, logger }) => {
          const challenge = await this.challengeService.create(
            { ...body, ownerId: user.id },
            logger
          );
          if (!challenge) return { status: 409 };
          return { status: 201, body: challenge };
        },
      })
    );
  }

  update(): NodeBuilder<{ logger: Logger }> {
    return route<{ logger: Logger }>(
      validated({
        method: 'PUT',
        path: '/',
        middleware: this.authMiddleware.requireAuth(),
        schema: {
          body: UpdateChallenge,
          response: {
            200: Challenge,
            403: ForbiddenResponse,
            404: Type.Undefined(),
          },
        },
        handler: async ({ body, user, permissions, logger }) => {
          const existing = await this.challengeService.byId(body.id, logger);
          if (!existing) return { status: 404 };

          const canUpdate =
            existing.owner.id === user.id
              ? permissions.hasAny([
                  { resource: 'challenge', name: 'update:own' },
                  { resource: 'challenge', name: 'update:any' },
                ])
              : permissions.has('update:any', 'challenge');

          if (!canUpdate) {
            logger.warn('update.forbidden', 'user lacks permission to update challenge', {
              userId: user.id,
              challengeId: body.id,
            });
            return {
              status: 403,
              body: { error: 'Not allowed to update this challenge', code: 'FORBIDDEN' as const },
            };
          }

          const challenge = await this.challengeService.update(body, logger);
          if (!challenge) return { status: 404 };
          return { status: 200, body: challenge };
        },
      })
    );
  }

  delete(): NodeBuilder<{ logger: Logger }> {
    return route<{ logger: Logger }>(
      validated({
        method: 'DELETE',
        path: '/:id',
        middleware: this.authMiddleware.requireAuth(),
        schema: {
          params: { id: ChallengeId },
          response: {
            204: Type.Undefined(),
            403: ForbiddenResponse,
            404: Type.Undefined(),
          },
        },
        handler: async ({ params, user, permissions, logger }) => {
          const { id } = params;
          const existing = await this.challengeService.byId(id, logger);
          if (!existing) return { status: 404 };

          const canDelete =
            existing.owner.id === user.id
              ? permissions.hasAny([
                  { resource: 'challenge', name: 'delete:own' },
                  { resource: 'challenge', name: 'delete:any' },
                ])
              : permissions.has('delete:any', 'challenge');

          if (!canDelete) {
            logger.warn('delete.forbidden', 'user lacks permission to delete challenge', {
              userId: user.id,
              challengeId: id,
            });
            return {
              status: 403,
              body: { error: 'Not allowed to delete this challenge', code: 'FORBIDDEN' as const },
            };
          }

          const deleted = await this.challengeService.delete(id, logger);
          if (!deleted) return { status: 404 };
          return { status: 204 };
        },
      })
    );
  }

  random = route<{ logger: Logger }>(
    validated({
      method: 'GET',
      path: '/random',
      schema: {
        response: {
          200: ChallengeWithUserAndTestCases,
          404: Type.Undefined(),
        },
      },
      handler: async ({ logger }) => {
        const challenge = await this.challengeService.random(logger);
        if (!challenge) return { status: 404 };
        return { status: 200, body: challenge };
      },
    })
  );
}
