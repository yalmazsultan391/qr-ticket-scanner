// Local test server: serves public/ and mounts the Vercel api/ handlers.
const http = require("http");
const fs = require("fs");
const path = require("path");
const scan = require("./api/scan.js");
const stats = require("./api/stats.js");
const config = require("./api/config.js");
const PUB = path.join(__dirname, "public");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".css": "text/css", ".json": "application/json" };

function mockRes(nodeRes) {
  const r = { statusCode: 200, headers: {},
    setHeader(k, v) { this.headers[k] = v; nodeRes.setHeader(k, v); },
    status(c) { this.statusCode = c; nodeRes.statusCode = c; return this; },
    json(o) { nodeRes.setHeader("Content-Type", "application/json"); nodeRes.end(JSON.stringify(o)); return this; } };
  return r;
}
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", async () => {
      const handler = { "/api/scan": scan, "/api/stats": stats, "/api/config": config }[url.pathname];
      if (!handler) { res.statusCode = 404; return res.end("not found"); }
      let parsed = body; try { parsed = body ? JSON.parse(body) : {}; } catch (e) { parsed = {}; }
      const mockReq = { method: req.method, body: parsed, headers: req.headers, query: Object.fromEntries(url.searchParams) };
      try { await handler(mockReq, mockRes(res)); }
      catch (e) { res.statusCode = 500; res.end(JSON.stringify({ ok: false, message: String(e) })); }
    });
    return;
  }
  const fp = path.join(PUB, url.pathname === "/" ? "index.html" : url.pathname);
  if (!fp.startsWith(PUB) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.statusCode = 404; return res.end("not found"); }
  res.setHeader("Content-Type", MIME[path.extname(fp)] || "application/octet-stream");
  fs.createReadStream(fp).pipe(res);
});
server.listen(8766, () => console.log("test server on 8766"));
