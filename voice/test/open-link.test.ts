import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

process.env.WEB_URL = "https://pariti.example";
const { isPublic, urlProblem, openUrl, links, htmlText } = await import("../open.ts");

test("only public internet addresses count as public", () => {
  for (const ip of ["127.0.0.1", "127.9.9.9", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fc00::1", "fd12:3456::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "not an ip"])
    assert.equal(isPublic(ip), false, ip);
  for (const ip of ["8.8.8.8", "172.32.0.1", "1.1.1.1", "2606:4700:4700::1111"]) assert.equal(isPublic(ip), true, ip);
});

test("only http(s) links to public hosts may be opened", () => {
  for (const u of ["file:///etc/passwd", "ftp://example.com/x", "javascript:alert(1)", "data:text/html,hi", "gopher://example.com", "nonsense"]) assert.ok(urlProblem(u), u);
  for (const u of ["http://127.0.0.1/", "http://10.0.0.5:8080/", "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "http://[fc00::1]/", "http://[::ffff:127.0.0.1]/", "http://192.168.0.1/"]) assert.match(urlProblem(u)!, /public/, u);
  assert.match(urlProblem("https://user:pw@example.com/")!, /password/);
  assert.match(urlProblem("https://pariti.example/api/x")!, /own address/);
  assert.equal(urlProblem("https://www.example.com/bill.pdf"), null);
});

test("names that resolve to private addresses are not opened", async () => {
  await assert.rejects(openUrl("http://localhost:9/"), /public internet address/);
});

test("a page is fetched without cookies; a redirect to a private address is refused at that hop", async () => {
  const heard: Record<string, string | undefined>[] = [];
  const srv = createServer((req, res) => {
    heard.push({ cookie: req.headers.cookie, authorization: req.headers.authorization });
    if (req.url === "/page") return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end('<p>Your bill: <b>9&nbsp;990 Ft</b></p><a href="/bill.pdf">Download PDF</a>');
    if (req.url === "/hop") return res.writeHead(302, { location: "/page" }).end();
    if (req.url === "/private") return res.writeHead(302, { location: "http://10.0.0.1/admin" }).end();
    if (req.url === "/loop") return res.writeHead(302, { location: "/loop" }).end();
    res.writeHead(200).end("x".repeat(2000));
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const allowed = (ip: string) => ip === "127.0.0.1"; // the test server only
  try {
    const p = await openUrl(`${base}/hop`, { allowed });
    assert.equal(p.url, `${base}/page`);
    assert.equal(p.type, "text/html");
    assert.equal(htmlText(p.data.toString()), "Your bill: 9 990 Ft Download PDF");
    assert.deepEqual(links(p.data.toString(), true, p.url), [{ url: `${base}/bill.pdf`, text: "Download PDF" }]);
    assert.ok(heard.every((h) => !h.cookie && !h.authorization));
    await assert.rejects(openUrl(`${base}/private`, { allowed }), /public internet address/);
    await assert.rejects(openUrl(`${base}/loop`, { allowed }), /too many redirects/);
    await assert.rejects(openUrl(`${base}/big`, { allowed, maxBytes: 1000 }), /larger than/);
  } finally {
    srv.close();
  }
});

test("links of plain text and HTML: http(s) only, absolute, no duplicates", () => {
  assert.deepEqual(links("See https://a.example/bill?id=1&x=2. Or mailto:x@y.z", false), [{ url: "https://a.example/bill?id=1&x=2", text: "" }]);
  assert.deepEqual(
    links('<a href="https://a.example/x?a=1&amp;b=2">View <i>bill</i></a><a href="javascript:void(0)">x</a><a href="https://a.example/x?a=1&amp;b=2">again</a>', true),
    [{ url: "https://a.example/x?a=1&b=2", text: "View bill" }],
  );
});
