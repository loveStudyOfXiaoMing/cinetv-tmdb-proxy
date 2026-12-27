export default {
  async fetch(request) {
    const url = new URL(request.url);

    // CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
          "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Accept-Encoding",
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    // Simple health check
    if (url.pathname === "/" || url.pathname === "/health") {
      return new Response(
        JSON.stringify({ ok: true, service: "cinetv-tmdb-proxy", routes: ["/3/*", "/t/p/*"] }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Access-Control-Allow-Origin": "*",
          },
        }
      );
    }

    let targetHost = null;
    if (url.pathname.startsWith("/t/p/")) {
      targetHost = "image.tmdb.org";
    } else if (url.pathname.startsWith("/3/")) {
      targetHost = "api.themoviedb.org";
    } else {
      return new Response("Not Found", { status: 404 });
    }

    const upstreamURL = new URL(url.toString());
    upstreamURL.protocol = "https:";
    upstreamURL.hostname = targetHost;
    upstreamURL.port = "";

    const headers = new Headers(request.headers);
    headers.set("Host", targetHost);
    headers.delete("cf-connecting-ip");
    headers.delete("cf-ipcountry");
    headers.delete("cf-ray");
    headers.delete("cf-visitor");
    headers.delete("x-forwarded-for");

    const isImage = targetHost === "image.tmdb.org";
    const upstreamReq = new Request(upstreamURL.toString(), {
      method: request.method,
      headers,
      redirect: "follow",
    });

    try {
      const fetchOpts = isImage
        ? { cf: { cacheEverything: true, cacheTtl: 604800 } }
        : undefined;
      const upstreamResp = await fetch(upstreamReq, fetchOpts);

      const respHeaders = new Headers(upstreamResp.headers);
      respHeaders.set("Access-Control-Allow-Origin", "*");
      respHeaders.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
      respHeaders.set("Access-Control-Allow-Headers", "*");
      if (isImage && upstreamResp.status === 200) {
        respHeaders.set("Cache-Control", "public, max-age=604800");
      }

      return new Response(upstreamResp.body, {
        status: upstreamResp.status,
        statusText: upstreamResp.statusText,
        headers: respHeaders,
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: "Upstream proxy failed", detail: String(err) }),
        {
          status: 502,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Access-Control-Allow-Origin": "*",
          },
        }
      );
    }
  },
};
