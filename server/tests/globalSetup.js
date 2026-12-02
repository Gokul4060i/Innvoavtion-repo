/**
 * Starts a real single-node MongoDB replica set (transactions enabled) for the test run.
 * mongodb-memory-server downloads a mongod binary automatically; set MONGOMS_SYSTEM_BINARY
 * to use one that's already installed.
 */
import { MongoMemoryReplSet } from 'mongodb-memory-server';

let replSet;

export async function setup() {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  process.env.MONGODB_URI = replSet.getUri('brightnest_test');
}

export async function teardown() {
  await replSet?.stop();
}
