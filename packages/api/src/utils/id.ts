import { Kind, Type, TypeRegistry, type Static } from '@sinclair/typebox';

const MAX_ID = 2147483647;

/**
 * Database id. Not `Type.Integer()`: requests are converted before validation, which would turn
 * 1.5 into 1.
 */
export type Id = Static<typeof Id>;
export const Id = Type.Number({ multipleOf: 1, minimum: 1, maximum: MAX_ID });

const PATH_ID_KIND = 'PathId';
TypeRegistry.Set(
  PATH_ID_KIND,
  (_, value) =>
    typeof value === 'string' && /^[1-9][0-9]{0,9}$/.test(value) && Number(value) <= MAX_ID
);

/**
 * Database id in a path. It checks the original string, because `Type.Number()` would also accept
 * values like "true" or "1e2".
 */
export const PathId = Type.Transform(
  Type.Unsafe<string>({ [Kind]: PATH_ID_KIND, type: 'integer', minimum: 1, maximum: MAX_ID })
)
  .Decode((value) => Number(value))
  .Encode((id) => String(id));
