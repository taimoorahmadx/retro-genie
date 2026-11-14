// Tagged result type. Lives here because console has no dependencies, so the
// schema package can reuse it instead of declaring its own.

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
