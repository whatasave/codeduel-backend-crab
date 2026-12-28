import type { ColumnType, Selectable, Insertable, Updateable } from 'kysely';

export type GameModeId = number;

/** Represents the table public.game_mode */
export default interface GameModeTable {
  id: ColumnType<GameModeId, GameModeId | undefined, GameModeId>;

  name: ColumnType<string, string, string>;

  description: ColumnType<string, string, string>;
}

export type GameMode = Selectable<GameModeTable>;

export type NewGameMode = Insertable<GameModeTable>;

export type GameModeUpdate = Updateable<GameModeTable>;
