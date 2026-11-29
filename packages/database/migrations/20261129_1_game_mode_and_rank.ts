import type { Kysely } from 'kysely';

import { GAME_TABLE_NAME } from './20250421_6_game';
import { GAME_USER_TABLE_NAME } from './20250421_7_game_user';

export const GAME_MODE_TABLE_NAME = 'game_mode';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable(GAME_MODE_TABLE_NAME)
    .ifNotExists()
    .addColumn('id', 'serial', (col) => col.primaryKey())
    .addColumn('name', 'varchar(50)', (col) => col.notNull().unique())
    .addColumn('description', 'varchar(255)', (col) => col.notNull())
    .execute();

  await db.schema
    .alterTable(GAME_TABLE_NAME)
    .addColumn('mode_id', 'integer', (col) => col.references(`${GAME_MODE_TABLE_NAME}.id`))
    .execute();

  await db.schema.alterTable(GAME_USER_TABLE_NAME).addColumn('match_rank', 'integer').execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable(GAME_USER_TABLE_NAME).dropColumn('match_rank').execute();
  await db.schema.alterTable(GAME_TABLE_NAME).dropColumn('mode_id').execute();
  await db.schema.dropTable(GAME_MODE_TABLE_NAME).ifExists().execute();
}
