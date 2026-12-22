import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("standalone PSD-to-Spine page publishes the new canonical project Pages URL", async () => {
  const html = await read("index.html");
  assert.match(html, /<meta name="robots" content="index,follow/);
  assert.match(html, /<link rel="canonical" href="https:\/\/spineanimator\.github\.io\/scripts-psd-2-spine\/">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/spineanimator\.github\.io\/scripts-psd-2-spine\/">/);
  assert.match(html, /<meta name="twitter:card"/);
  const schema = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(schema, "WebApplication JSON-LD is missing");
  assert.equal(JSON.parse(schema[1])["@type"], "WebApplication");
});
