import { NextRequest } from "next/server";

// 牛津媒体域无 CORS 头，浏览器跨域 fetch 拿不到字节；同源代理供客户端缓存发音。
const ALLOW_PREFIX = "https://www.oxfordlearnersdictionaries.com/media/";

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url");
  if (!url || !url.startsWith(ALLOW_PREFIX)) {
    return new Response("bad url", { status: 400 });
  }
  let upstream: Response;
  try {
    upstream = await fetch(url);
  } catch {
    return new Response("upstream unreachable", { status: 502 });
  }
  if (!upstream.ok || !upstream.body) {
    return new Response("upstream error", { status: 502 });
  }
  const headers = new Headers({
    "Content-Type": upstream.headers.get("content-type") ?? "audio/mpeg",
    "Cache-Control": "public, max-age=31536000, immutable",
  });
  const len = upstream.headers.get("content-length");
  if (len) headers.set("Content-Length", len);
  return new Response(upstream.body, { headers });
}
