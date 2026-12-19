/** Initiates the single-node replica set rs0 on our own local mongod (idempotent). mongosh isn't needed. */
import mongoose from 'mongoose';

const { MongoClient } = mongoose.mongo;

const port = process.env.MONGO_PORT ?? '27118';
const client = new MongoClient(`mongodb://127.0.0.1:${port}/?directConnection=true`, { serverSelectionTimeoutMS: 10_000 });

async function main(): Promise<void> {
  await client.connect();
  const admin = client.db('admin');
  try {
    const status = await admin.command({ replSetGetStatus: 1 });
    console.log(`replica set ${status.set} already initiated`);
  } catch (e) {
    const code = (e as { codeName?: string }).codeName;
    if (code !== 'NotYetInitialized') throw e;
    await admin.command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } });
    console.log('replica set rs0 initiated');
  }
  for (let i = 0; i < 30; i++) {
    const hello = await admin.command({ hello: 1 });
    if (hello.isWritablePrimary) {
      console.log('mongod is PRIMARY');
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('mongod did not become PRIMARY in time');
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.close());
