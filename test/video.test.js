import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/demo.mp4.js";

const env = { ASSETS: { fetch: async () => new Response("0123456789") } };
const get = async (Range) => {
  const response = await onRequest({ env, request: new Request("https://x.test/demo.mp4", { headers: Range ? { Range } : {} }) });
  return [response.status, await response.text(), response.headers.get("Content-Range")];
};
test("the video can be asked for in parts", async () => {
  assert.deepEqual(await get(), [200, "0123456789", null]);
  assert.deepEqual(await get("bytes=0-1"), [206, "01", "bytes 0-1/10"]);
  assert.deepEqual(await get("bytes=7-"), [206, "789", "bytes 7-9/10"]);
  assert.deepEqual(await get("bytes=-2"), [206, "89", "bytes 8-9/10"]);
  assert.deepEqual(await get("bytes=8-99"), [206, "89", "bytes 8-9/10"]);
  assert.deepEqual(await get("bytes=20-"), [416, "", "bytes */10"]);
});
