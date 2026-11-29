import type { Kysely } from 'kysely';

import type DB from '@/types/Database';

const GAME_MODES = [
  { name: 'speed', description: 'The shortest time wins.' },
  { name: 'size', description: 'The shortest code wins.' },
  { name: 'efficiency', description: 'The most efficient code wins.' },
  { name: 'memory', description: 'The most memory efficient code wins.' },
  { name: 'readability', description: 'The most readable code wins.' },
  { name: 'style', description: 'The most stylish code wins.' },
];

export async function seed(db: Kysely<DB>): Promise<void> {
  await db
    .insertInto('game_mode')
    .values(GAME_MODES)
    .onConflict((oc) => oc.column('name').doNothing())
    .execute();
}
