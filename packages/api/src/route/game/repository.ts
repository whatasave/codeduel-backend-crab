import {
  jsonArrayFrom,
  jsonObjectFrom,
  sql,
  type Database,
  type Select,
} from '@codeduel-backend-crab/database';

import type { TestCase } from '@/route/challenge/data';
import { ChallengeRepository } from '@/route/challenge/repository';
import type { User } from '@/route/user/data';
import { UserRepository } from '@/route/user/repository';

import type {
  CreateGame,
  EndGameResult,
  Game,
  GameMode,
  GameOfUser,
  GameWithUserData,
  ShareCode,
  UpdateGameUser,
} from './data';

type SelectedChallenge = Select<'challenge'> & {
  owner: Select<'user'>;
  test_cases: TestCase[];
};

type SelectedGameUser = Select<'game_user'> & {
  user: Select<'user'>;
};

type SelectedGame = Select<'game'> & {
  host: Select<'user'>;
  mode: Select<'game_mode'> | null;
  challenge: SelectedChallenge;
};

export class GameRepository {
  constructor(private readonly db: Database) {}

  private async queryGames(id?: Game['id']): Promise<GameWithUserData[]> {
    let query = this.db
      .selectFrom('game')
      .selectAll()
      .select((eb) =>
        jsonArrayFrom(
          eb
            .selectFrom('game_user')
            .whereRef('game_user.game_id', '=', 'game.id')
            .selectAll()
            .select((eb) =>
              jsonObjectFrom(
                eb.selectFrom('user').whereRef('user.id', '=', 'game_user.user_id').selectAll()
              )
                .$notNull()
                .as('user')
            )
        ).as('users')
      )
      .select((eb) =>
        jsonObjectFrom(eb.selectFrom('user').whereRef('user.id', '=', 'game.host_id').selectAll())
          .$notNull()
          .as('host')
      )
      .select((eb) =>
        jsonObjectFrom(
          eb.selectFrom('game_mode').whereRef('game_mode.id', '=', 'game.mode_id').selectAll()
        ).as('mode')
      )
      .select((eb) =>
        jsonObjectFrom(
          eb
            .selectFrom('challenge')
            .whereRef('challenge.id', '=', 'game.challenge_id')
            .selectAll()
            .select((eb) =>
              jsonArrayFrom(
                eb
                  .selectFrom('test_case')
                  .whereRef('challenge_id', '=', 'challenge.id')
                  .where('hidden', '=', false)
                  .orderBy('test_case.id')
                  .select(['input', 'output'])
              ).as('test_cases')
            )
            .select((eb) =>
              jsonObjectFrom(
                eb.selectFrom('user').whereRef('user.id', '=', 'challenge.owner_id').selectAll()
              )
                .$notNull()
                .as('owner')
            )
        )
          .$notNull()
          .as('challenge')
      );

    if (id !== undefined) query = query.where('game.id', '=', id);
    else query = query.orderBy('game.id', 'desc');

    const games = await query.execute();
    return games.map((game) => GameRepository.selectToGameWithUserData(game));
  }

  async all(): Promise<GameWithUserData[]> {
    return await this.queryGames();
  }

  async modes(): Promise<GameMode[]> {
    const modes = await this.db.selectFrom('game_mode').selectAll().orderBy('id').execute();
    return modes.map((mode) => GameRepository.selectToGameMode(mode));
  }

  async byId(id: Game['id']): Promise<GameWithUserData | undefined> {
    const [game] = await this.queryGames(id);
    return game;
  }

  async create(createGame: CreateGame): Promise<GameWithUserData> {
    return await this.db.transaction().execute(async (tx) => {
      const created = await tx
        .insertInto('game')
        .values((eb) => ({
          host_id: createGame.hostId,
          mode_id: createGame.modeId ?? null,
          challenge_id:
            createGame.challengeId ??
            eb
              .selectFrom('challenge')
              .orderBy(sql`RANDOM()`)
              .limit(1)
              .select('id'),
          max_players: createGame.maxPlayers,
          allowed_languages: JSON.stringify(createGame.allowedLanguages),
          duration: createGame.duration,
        }))
        .returningAll()
        .executeTakeFirstOrThrow();

      await tx
        .insertInto('game_user')
        .values(
          createGame.userIds.map((userId) => ({
            game_id: created.id,
            user_id: userId,
          }))
        )
        .execute();

      const game = await new GameRepository(tx).byId(created.id);

      if (!game) {
        throw new Error('Game not found after creation');
      }

      return game;
    });
  }

  async updateUser(updateGameUser: UpdateGameUser, submittedAt: string): Promise<boolean> {
    const result = await this.db
      .updateTable('game_user')
      .where('game_id', '=', updateGameUser.gameId)
      .where('user_id', '=', updateGameUser.userId)
      .set({
        code: updateGameUser.code,
        language: updateGameUser.language,
        tests_passed: updateGameUser.testsPassed,
        match_rank: updateGameUser.matchRank,
        submitted_at: submittedAt,
      })
      .executeTakeFirst();

    return result.numUpdatedRows > 0n;
  }

  async endGame(id: Game['id']): Promise<EndGameResult> {
    const result = await this.db
      .updateTable('game')
      .where('id', '=', id)
      .where('ended_at', 'is', null)
      .set({ ended_at: new Date().toISOString() })
      .executeTakeFirst();

    if (result.numUpdatedRows > 0n) return 'ended';

    const existing = await this.db
      .selectFrom('game')
      .where('id', '=', id)
      .select('id')
      .executeTakeFirst();

    return existing ? 'already_ended' : 'not_found';
  }

  async shareCode(shareCode: ShareCode): Promise<boolean> {
    const result = await this.db
      .updateTable('game_user')
      .where('game_id', '=', shareCode.gameId)
      .where('user_id', '=', shareCode.userId)
      .set({
        show_code: shareCode.showCode,
      })
      .executeTakeFirst();

    return result.numUpdatedRows > 0n;
  }

  async byUserId(userId: User['id']): Promise<GameOfUser[]> {
    const games = await this.db
      .selectFrom('game_user')
      .where('game_user.user_id', '=', userId)
      .selectAll()
      .select((eb) =>
        jsonObjectFrom(
          eb.selectFrom('user').whereRef('user.id', '=', 'game_user.user_id').selectAll()
        )
          .$notNull()
          .as('user')
      )
      .select((eb) =>
        jsonObjectFrom(
          eb
            .selectFrom('game')
            .whereRef('game.id', '=', 'game_user.game_id')
            .selectAll()
            .select((eb) =>
              jsonObjectFrom(
                eb.selectFrom('user').whereRef('user.id', '=', 'game.host_id').selectAll()
              )
                .$notNull()
                .as('host')
            )
            .select((eb) =>
              jsonObjectFrom(
                eb.selectFrom('game_mode').whereRef('game_mode.id', '=', 'game.mode_id').selectAll()
              ).as('mode')
            )
            .select((eb) =>
              jsonObjectFrom(
                eb
                  .selectFrom('challenge')
                  .whereRef('challenge.id', '=', 'game.challenge_id')
                  .selectAll()
                  .select((eb) =>
                    jsonArrayFrom(
                      eb
                        .selectFrom('test_case')
                        .whereRef('challenge_id', '=', 'challenge.id')
                        .where('hidden', '=', false)
                        .orderBy('test_case.id')
                        .select(['input', 'output'])
                    ).as('test_cases')
                  )
                  .select((eb) =>
                    jsonObjectFrom(
                      eb
                        .selectFrom('user')
                        .whereRef('user.id', '=', 'challenge.owner_id')
                        .selectAll()
                    )
                      .$notNull()
                      .as('owner')
                  )
              )
                .$notNull()
                .as('challenge')
            )
        )
          .$notNull()
          .as('game')
      )
      .execute();
    return games.map((game) => GameRepository.selectToGameOfUser(game));
  }

  static selectToGameMode(mode: Select<'game_mode'>): GameMode {
    return {
      id: mode.id,
      name: mode.name,
      description: mode.description,
    };
  }

  static selectToGame(game: SelectedGame): Game {
    return {
      id: game.id,
      host: UserRepository.selectToUser(game.host),
      mode: game.mode ? GameRepository.selectToGameMode(game.mode) : undefined,
      challenge: ChallengeRepository.selectToGameChallenge(game.challenge),
      maxPlayers: game.max_players,
      allowedLanguages: game.allowed_languages as string[],
      duration: game.duration,
      endedAt: game.ended_at ?? undefined,
    };
  }

  static selectToGameOfUser(gameUser: SelectedGameUser & { game: SelectedGame }): GameOfUser {
    return {
      user: this.selectToGameUser(gameUser),
      game: this.selectToGame(gameUser.game),
    };
  }

  static selectToGameWithUserData(
    game: SelectedGame & { users: SelectedGameUser[] }
  ): GameWithUserData {
    return {
      game: this.selectToGame(game),
      users: game.users.map((user) => GameRepository.selectToGameUser(user)),
    };
  }

  static selectToGameUser(gameUser: SelectedGameUser): GameOfUser['user'] {
    return {
      user: UserRepository.selectToUser(gameUser.user),
      code: gameUser.show_code ? (gameUser.code ?? undefined) : undefined,
      language: gameUser.language ?? undefined,
      testsPassed: gameUser.tests_passed,
      showCode: gameUser.show_code,
      matchRank: gameUser.match_rank ?? undefined,
      submittedAt: gameUser.submitted_at ?? undefined,
    };
  }
}
