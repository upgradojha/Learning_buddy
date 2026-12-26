import { randomUUID } from "node:crypto";
import { client, col, db } from "./db";

const key = "check:" + randomUUID();
const cache = col("processingCache");
let phase = "connection";
try {
  await db.command({ ping: 1 });
  phase = "write";
  await cache.insertOne({ _id: key, expires: new Date(Date.now() + 60000) });
  try {
    phase = "read";
    if (!(await cache.findOne({ _id: key }))) throw Error();
  } finally {
    const removed = await cache.deleteOne({ _id: key });
    if (!removed.deletedCount) throw Error();
  }
  console.log("MongoDB ping, write, read and cleanup passed.");
} catch (error: any) {
  console.error("MongoDB check failed during", phase, error.code ?? error.name);
  process.exitCode = 1;
} finally {
  await client.close();
}
