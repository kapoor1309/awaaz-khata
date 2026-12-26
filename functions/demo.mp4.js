// Cloudflare Pages always sends whole files, but iPhones play a video only if they can ask for parts of it.
export async function onRequest({ request, env }) {
  const file = await env.ASSETS.fetch(new Request(new URL("/demo.mp4", request.url)));
  if (!file.ok) return file;
  const headers = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=3600" };
  const asked = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") ?? "");
  if (!asked || (!asked[1] && !asked[2])) return new Response(file.body, { headers });

  const video = await file.arrayBuffer();
  const size = video.byteLength;
  // "bytes=-500" means the last 500.
  const from = asked[1] ? +asked[1] : Math.max(0, size - asked[2]);
  const to = asked[1] && asked[2] ? Math.min(+asked[2], size - 1) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(video.slice(from, to + 1), { status: 206, headers: { ...headers, "Content-Range": `bytes ${from}-${to}/${size}` } });
}
