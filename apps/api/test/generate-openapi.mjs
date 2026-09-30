// Same controller inventory and assertions as the contract suite; no provider credentials loaded.
process.env.UPDATE_OPENAPI = '1';
await import('./contract.test.mjs');
