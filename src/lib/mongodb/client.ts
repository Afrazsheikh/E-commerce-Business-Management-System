import { MongoClient, type Db, type Document, type Filter } from 'mongodb';
import { ensureMongoIndexes } from './indexes';

declare global {
  var __mongoClientPromise: Promise<MongoClient> | undefined;
  var __mongoIndexesInitialized: Promise<void> | undefined;
}

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.startsWith('mongodb'));
}

export async function getMongoClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is not configured in environment variables.');
  }

  if (!globalThis.__mongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
    });
    globalThis.__mongoClientPromise = client.connect().catch((err) => {
      globalThis.__mongoClientPromise = undefined;
      throw err;
    });
  }

  return globalThis.__mongoClientPromise;
}

export async function getDb(): Promise<Db> {
  const client = await getMongoClient();
  const dbName = process.env.MONGODB_DB_NAME || 'vyaparledger';
  const db = client.db(dbName);

  if (!globalThis.__mongoIndexesInitialized) {
    // Run index verification in background on cold start so page loads never wait on 26 createIndex calls
    globalThis.__mongoIndexesInitialized = ensureMongoIndexes(db).catch((err) => {
      globalThis.__mongoIndexesInitialized = undefined;
      console.error('Failed to ensure MongoDB indexes:', err);
    });
  }

  return db;
}

export async function findAllClean<T>(
  db: Db,
  collectionName: string,
  filter: Filter<Document>,
  sort?: Record<string, 1 | -1>,
  limit?: number
): Promise<T[]> {
  let cursor = db
    .collection<Document>(collectionName)
    .find(filter, { projection: { _id: 0 } });
  if (sort) cursor = cursor.sort(sort);
  if (limit) cursor = cursor.limit(limit);
  return (await cursor.toArray()) as unknown as T[];
}

export async function findOneClean<T>(
  db: Db,
  collectionName: string,
  filter: Filter<Document>
): Promise<T | null> {
  const doc = await db
    .collection<Document>(collectionName)
    .findOne(filter, { projection: { _id: 0 } });
  return (doc as unknown as T) || null;
}
