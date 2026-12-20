import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBuiltAssetReader } from "../../e2e/helpers/built-assets";

describe("isolated browser build assets", () => {
  let directory: string;
  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "taskpilot-assets-"));
    await mkdir(join(directory, "assets"));
    await writeFile(join(directory, "assets", "page-hash.js"), "export const page = 'real build bytes';");
    await writeFile(join(directory, "assets", "page-hash.css"), "body { color: blue; }");
  });
  afterEach(async () => {
    if (!directory.startsWith(join(tmpdir(), "taskpilot-assets-"))) throw new Error("Unexpected fixture path");
    await rm(directory, { recursive: true, force: true });
  });
  it("serves the unchanged compiled JavaScript without an HTTP asset connection", async () => {
    const result = await createBuiltAssetReader(directory)("/assets/page-hash.js");
    expect(result?.body.toString()).toBe("export const page = 'real build bytes';");
    expect(result?.contentType).toBe("text/javascript");
  });
  it("keeps stylesheet MIME types so the browser can load built CSS", async () => {
    const result = await createBuiltAssetReader(directory)("/assets/page-hash.css");
    expect(result?.body.toString()).toBe("body { color: blue; }");
    expect(result?.contentType).toBe("text/css");
  });
  it("rejects path traversal, API paths and non-build assets", async () => {
    const read = createBuiltAssetReader(directory);
    for (const path of ["/assets/../../private.js", "/assets/%2e%2e/%2e%2e/private.js", "/api/v1/users", "/logo.png"]) {
      expect(await read(path)).toBeUndefined();
    }
  });
  it("leaves missing chunks to the preview server instead of fabricating a successful module", async () => {
    expect(await createBuiltAssetReader(directory)("/assets/missing.js")).toBeUndefined();
  });
});
