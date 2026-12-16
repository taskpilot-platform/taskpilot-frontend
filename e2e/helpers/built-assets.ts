import { readFile } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";

interface BuiltAsset {
  body: Buffer;
  contentType: string;
}

/** Serve the actual immutable build bytes without a new Chromium HTTP socket per chunk. */
export function createBuiltAssetReader(buildDirectory: string) {
  const assetsDirectory = resolve(buildDirectory, "assets");
  const cached = new Map<string, Promise<BuiltAsset | undefined>>();

  return async (pathname: string): Promise<BuiltAsset | undefined> => {
    let decoded: string;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return undefined;
    }
    if (!decoded.startsWith("/assets/")) return undefined;
    const target = resolve(buildDirectory, `.${decoded}`);
    const localPath = relative(assetsDirectory, target);
    if (isAbsolute(localPath) || localPath === ".." || localPath.startsWith(`..${sep}`)) return undefined;

    const extension = extname(target);
    const contentType = extension === ".js" ? "text/javascript" : extension === ".css" ? "text/css" : null;
    if (!contentType) return undefined;
    let asset = cached.get(target);
    if (!asset) {
      asset = readFile(target).then((body) => ({ body, contentType })).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT" || error.code === "ENOTDIR") return undefined;
        throw error;
      });
      cached.set(target, asset);
    }
    return asset;
  };
}
