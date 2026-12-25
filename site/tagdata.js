// The whole job is inside the tag's own link. Nothing is stored on a server,
// and the customer's name, address and money are left out.
async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

export async function packTag({ number, item, work, due }) {
  const json = JSON.stringify([1, number, item, due ?? "", work]);
  const small = await pipe(new TextEncoder().encode(json), new CompressionStream("deflate-raw"));
  return btoa(String.fromCharCode(...small)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function unpackTag(packed) {
  const small = Uint8Array.from(atob(packed.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
  const json = new TextDecoder().decode(await pipe(small, new DecompressionStream("deflate-raw")));
  const [version, number, item, due, work] = JSON.parse(json);
  if (version !== 1 || typeof item !== "string" || !Array.isArray(work)) throw new Error("Not our tag");
  return { number, item, due, work: work.map(String) };
}
