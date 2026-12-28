import { sql, type Kysely } from 'kysely';

import { AUTH_TABLE_NAME } from './20250421_2_auth';

const AUTH_PK = `pk_${AUTH_TABLE_NAME}`;
const AUTH_PROVIDER_UNIQUE = `uq_${AUTH_TABLE_NAME}_provider_provider_id`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE auth ALTER COLUMN user_id DROP DEFAULT`.execute(db);

  await db.schema
    .alterTable(AUTH_TABLE_NAME)
    .addPrimaryKeyConstraint(AUTH_PK, ['user_id', 'provider'])
    .execute();

  await db.schema
    .alterTable(AUTH_TABLE_NAME)
    .addUniqueConstraint(AUTH_PROVIDER_UNIQUE, ['provider', 'provider_id'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable(AUTH_TABLE_NAME)
    .dropConstraint(AUTH_PROVIDER_UNIQUE)
    .ifExists()
    .execute();
  await db.schema.alterTable(AUTH_TABLE_NAME).dropConstraint(AUTH_PK).ifExists().execute();

  await sql`ALTER TABLE auth ALTER COLUMN user_id SET DEFAULT nextval('auth_user_id_seq'::regclass)`.execute(
    db
  );
}
