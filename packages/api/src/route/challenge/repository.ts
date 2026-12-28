import {
  jsonArrayFrom,
  jsonObjectFrom,
  type Database,
  type Select,
} from '@codeduel-backend-crab/database';
import { sql } from 'kysely';

import { UserRepository } from '@/route/user/repository';

import type {
  ChallengeWithAllTestCases,
  ChallengeWithUser,
  ChallengeWithUserAndTestCases,
  CreateChallenge,
  TestCase,
  UpdateChallenge,
  Challenge,
} from './data';

export class ChallengeRepository {
  constructor(private readonly database: Database) {}

  async byId(id: ChallengeWithUser['id']): Promise<ChallengeWithUserAndTestCases | undefined> {
    const challenge = await this.database
      .selectFrom('challenge')
      .where('id', '=', id)
      .selectAll()
      .select((eb) =>
        jsonObjectFrom(eb.selectFrom('user').whereRef('id', '=', 'owner_id').selectAll())
          .$notNull()
          .as('owner')
      )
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
      .executeTakeFirst();
    return challenge && ChallengeRepository.selectToGameChallenge(challenge);
  }

  async all(): Promise<ChallengeWithUser[]> {
    const challenges = await this.database
      .selectFrom('challenge')
      .selectAll()
      .select((eb) =>
        jsonObjectFrom(eb.selectFrom('user').whereRef('id', '=', 'owner_id').selectAll())
          .$notNull()
          .as('owner')
      )
      .select((eb) =>
        eb
          .selectFrom('test_case')
          .whereRef('challenge_id', '=', 'challenge.id')
          .select((eb) => eb.fn.countAll<string>().as('count'))
          .as('test_case_count')
      )
      .execute();
    return challenges.map((challenge) => ChallengeRepository.selectToChallengeDetailed(challenge));
  }

  async create(challenge: CreateChallenge): Promise<Challenge> {
    const created = await this.database
      .insertInto('challenge')
      .values({
        owner_id: challenge.ownerId,
        title: challenge.title,
        description: challenge.description,
        content: challenge.content,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return ChallengeRepository.selectToChallenge(created);
  }

  async update(challenge: UpdateChallenge): Promise<Challenge | undefined> {
    const updated = await this.database
      .updateTable('challenge')
      .set({
        title: challenge.title,
        description: challenge.description,
        content: challenge.content,
      })
      .where('id', '=', challenge.id)
      .returningAll()
      .executeTakeFirst();
    return updated && ChallengeRepository.selectToChallenge(updated);
  }

  async delete(id: ChallengeWithUser['id']): Promise<boolean> {
    const result = await this.database
      .deleteFrom('challenge')
      .where('id', '=', id)
      .executeTakeFirst();
    return result.numDeletedRows > 0;
  }

  async random(): Promise<ChallengeWithAllTestCases | undefined> {
    const challenge = await this.database
      .selectFrom('challenge')
      .orderBy(sql`RANDOM()`)
      .limit(1)
      .selectAll()
      .select((eb) =>
        jsonObjectFrom(eb.selectFrom('user').whereRef('id', '=', 'owner_id').selectAll())
          .$notNull()
          .as('owner')
      )
      .select((eb) =>
        jsonArrayFrom(
          eb
            .selectFrom('test_case')
            .whereRef('challenge_id', '=', 'challenge.id')
            .orderBy('test_case.id')
            .select(['input', 'output', 'hidden'])
        ).as('test_cases')
      )
      .executeTakeFirst();
    return challenge && ChallengeRepository.selectToChallengeWithAllTestCases(challenge);
  }

  static selectToChallengeWithAllTestCases(
    challenge: Select<'challenge'> & { owner: Select<'user'> } & {
      test_cases: { input: string; output: string; hidden: boolean }[];
    }
  ): ChallengeWithAllTestCases {
    const testCases: TestCase[] = [];
    const hiddenTestCases: TestCase[] = [];
    for (const tc of challenge.test_cases) {
      const item = { input: tc.input, output: tc.output };
      if (tc.hidden) hiddenTestCases.push(item);
      else testCases.push(item);
    }

    return {
      id: challenge.id,
      owner: UserRepository.selectToUser(challenge.owner),
      title: challenge.title,
      description: challenge.description,
      content: challenge.content,
      createdAt: challenge.created_at,
      updatedAt: challenge.updated_at,
      testCases,
      hiddenTestCases,
    };
  }

  static selectToGameChallenge(
    challenge: Select<'challenge'> & { owner: Select<'user'> } & { test_cases: TestCase[] }
  ): ChallengeWithUserAndTestCases {
    return {
      id: challenge.id,
      owner: UserRepository.selectToUser(challenge.owner),
      title: challenge.title,
      description: challenge.description,
      content: challenge.content,
      createdAt: challenge.created_at,
      updatedAt: challenge.updated_at,
      testCases: challenge.test_cases.map((tc) => ({ input: tc.input, output: tc.output })),
    };
  }

  static selectToChallengeDetailed(
    challenge: Select<'challenge'> & { owner: Select<'user'> } & {
      test_case_count: string | null;
    }
  ): ChallengeWithUser {
    return {
      id: challenge.id,
      owner: UserRepository.selectToUser(challenge.owner),
      title: challenge.title,
      description: challenge.description,
      content: challenge.content,
      testCaseCount: Number(challenge.test_case_count ?? 0),
      createdAt: challenge.created_at,
      updatedAt: challenge.updated_at,
    };
  }

  static selectToChallenge(challenge: Select<'challenge'>): Challenge {
    return {
      id: challenge.id,
      ownerId: challenge.owner_id,
      title: challenge.title,
      description: challenge.description,
      content: challenge.content,
      createdAt: challenge.created_at,
      updatedAt: challenge.updated_at,
    };
  }
}
