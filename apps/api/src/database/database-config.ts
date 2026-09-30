type Environment = Record<string, string | undefined>;

export function databaseConfig(env: Environment = process.env) {
  if (!env.MONGODB_URI || env.MONGODB_URI.includes("...")) throw new Error("MONGODB_URI must be configured.");
  const dbName = env.MONGODB_DB_NAME || (env.NODE_ENV === "production" ? undefined : "kazhen_dev");
  if (!dbName || !/^[A-Za-z0-9_-]+$/.test(dbName)) throw new Error("Explicit valid MONGODB_DB_NAME required in production.");
  if (env.NODE_ENV === "production" && (dbName === "kazhen_dev" || /(?:test|fixture|spike|drill)/i.test(dbName))) {
    throw new Error("Production must use a database separate from development and fixtures.");
  }
  if (env.ENABLE_DB_FIXTURES === "true") assertFixtureDatabase(dbName, env);
  return { uri: env.MONGODB_URI, dbName };
}

/** Explicit opt-in + isolated namespace; never infer fixture permission from NODE_ENV alone. */
export function assertFixtureDatabase(dbName: string, env: Environment = process.env) {
  if (env.NODE_ENV === "production" || env.ENABLE_DB_FIXTURES !== "true" || !/^kazhen_test_[a-z0-9_]+$/.test(dbName)) {
    throw new Error("Fixtures require ENABLE_DB_FIXTURES=true, non-production runtime and isolated kazhen_test_* database.");
  }
}
