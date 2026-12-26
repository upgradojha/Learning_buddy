import { setup, client } from "./db";
try {
  await setup();
  console.log("Indexes and permitted captions ready");
} finally {
  await client.close();
}
