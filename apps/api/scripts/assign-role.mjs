#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import mongoose from 'mongoose';

// Automatically load local .env if present
if (existsSync('.env')) {
  process.loadEnvFile('.env');
} else if (existsSync(resolve(process.cwd(), 'apps/api/.env'))) {
  process.loadEnvFile(resolve(process.cwd(), 'apps/api/.env'));
}

const clerkUserId = process.argv[2];
const role = process.argv[3];

if (!clerkUserId || !role) {
  console.error('Usage: node scripts/assign-role.mjs <clerkUserId> <student|teacher>');
  process.exit(1);
}

if (!['student', 'teacher'].includes(role)) {
  console.error(`Error: Invalid role "${role}". Allowed roles: student, teacher.`);
  process.exit(1);
}

const mongoUri = process.env.MONGODB_URI;
if (!mongoUri) {
  console.error('Error: MONGODB_URI environment variable is not defined.');
  process.exit(1);
}

const dbName = process.env.MONGODB_DB_NAME || 'kazhen_dev';

async function run() {
  console.log(`Connecting to database (${dbName})...`);
  const conn = await mongoose.createConnection(mongoUri, { dbName, autoCreate: false, autoIndex: false }).asPromise();

  try {
    const usersCollection = conn.collection('users');
    const user = await usersCollection.findOne({ clerkUserId });

    if (!user) {
      console.error(`Error: User with clerkUserId "${clerkUserId}" not found in database.`);
      process.exitCode = 1;
      return;
    }

    if (user.status === 'deleted') {
      console.error(`Error: Cannot assign role to deleted user account "${clerkUserId}".`);
      process.exitCode = 1;
      return;
    }

    const previousRole = user.role || 'student';
    if (previousRole === role) {
      console.log(`[NO-OP] User "${clerkUserId}" already has role "${role}".`);
      return;
    }

    const result = await usersCollection.findOneAndUpdate(
      { clerkUserId, status: { $ne: 'deleted' } },
      { $set: { role, updatedAt: new Date() } },
      { returnDocument: 'after' }
    );

    console.log(`[ROLE ASSIGNMENT SUCCESS]`);
    console.log(`  - Clerk User ID: ${clerkUserId}`);
    console.log(`  - Display Name:  ${user.displayName || '(empty)'}`);
    console.log(`  - Previous Role: ${previousRole}`);
    console.log(`  - New Role:      ${result.role}`);
    console.log(`  - Timestamp:     ${new Date().toISOString()}`);
  } finally {
    await conn.close();
  }
}

run().catch((err) => {
  console.error('Fatal error assigning role:', err);
  process.exit(1);
});
