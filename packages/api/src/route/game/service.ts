import type { Logger } from '@codeduel-backend-crab/logger';

import type { User } from '@/route/user/data';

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
import type { GameRepository } from './repository';

export class GameService {
  constructor(private readonly gameRepository: GameRepository) {}

  async all(logger?: Logger): Promise<GameWithUserData[]> {
    const games = await this.gameRepository.all();
    logger?.debug('all.success', 'fetched all games', { count: games.length });
    return games;
  }

  async modes(logger?: Logger): Promise<GameMode[]> {
    const modes = await this.gameRepository.modes();
    logger?.debug('modes.success', 'fetched game modes', { count: modes.length });
    return modes;
  }

  async byId(id: Game['id'], logger?: Logger): Promise<GameWithUserData | undefined> {
    const game = await this.gameRepository.byId(id);
    if (!game) logger?.debug('byId.notFound', 'game not found', { gameId: id });
    return game;
  }

  async create(createGame: CreateGame, logger?: Logger): Promise<GameWithUserData> {
    logger?.debug('create.start', 'creating game', {
      hostId: createGame.hostId,
      modeId: createGame.modeId,
      challengeId: createGame.challengeId,
      userCount: createGame.userIds.length,
    });
    const game = await this.gameRepository.create(createGame);
    logger?.info('create.success', 'game created', {
      gameId: game.game.id,
      hostId: createGame.hostId,
      challengeId: createGame.challengeId,
      userCount: game.users.length,
    });
    return game;
  }

  async updateSubmission(updateGameUser: UpdateGameUser, logger?: Logger): Promise<boolean> {
    const submittedAt = new Date().toISOString();
    const updated = await this.gameRepository.updateUser(updateGameUser, submittedAt);
    if (!updated) {
      logger?.debug('updateSubmission.notFound', 'game user not found', {
        gameId: updateGameUser.gameId,
        userId: updateGameUser.userId,
      });
      return false;
    }
    logger?.info('updateSubmission.success', 'game submission saved', {
      gameId: updateGameUser.gameId,
      userId: updateGameUser.userId,
      language: updateGameUser.language,
      testsPassed: updateGameUser.testsPassed,
    });
    return true;
  }

  async shareCode(shareCode: ShareCode, logger?: Logger): Promise<boolean> {
    const updated = await this.gameRepository.shareCode(shareCode);
    if (!updated) {
      logger?.debug('shareCode.notFound', 'game user not found', {
        gameId: shareCode.gameId,
        userId: shareCode.userId,
      });
      return false;
    }
    logger?.info('shareCode.success', 'code sharing updated', {
      gameId: shareCode.gameId,
      userId: shareCode.userId,
      showCode: shareCode.showCode,
    });
    return true;
  }

  async endGame(id: Game['id'], logger?: Logger): Promise<EndGameResult> {
    const result = await this.gameRepository.endGame(id);
    if (result === 'ended') logger?.info('endGame.success', 'game ended', { gameId: id });
    else logger?.debug('endGame.skipped', 'cannot end game', { gameId: id, reason: result });
    return result;
  }

  async byUserId(userId: User['id'], logger?: Logger): Promise<GameOfUser[]> {
    const games = await this.gameRepository.byUserId(userId);
    logger?.debug('byUserId.success', 'fetched games of user', { userId, count: games.length });
    return games;
  }
}
