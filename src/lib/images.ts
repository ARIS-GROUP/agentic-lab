/** Image files named in a text (Windows or POSIX absolute paths), without duplicates, in order of appearance. */
// A path starts at a drive letter or at a "/" that does not follow a word (so "a b/x.png" is not cut into "/x.png").
const IMAGE_PATH =
  /(?<![\w.\-/\\])(?:[A-Za-z]:[\\/]|\/)(?:[^\s"'`<>|*?\r\n]+?[\\/])*[^\s"'`<>|*?\\/\r\n]+?\.(?:png|jpe?g|webp|gif|bmp)(?!\w|\.\w)/gi;

export function imagePaths(text: string, max = 8): string[] {
  const seen = new Map<string, string>();
  for (const m of text.matchAll(IMAGE_PATH)) {
    const path = m[0].replace(/[).,;:]+$/, "");
    const key = path.replace(/\\/g, "/").toLowerCase();
    if (!seen.has(key)) seen.set(key, path);
    if (seen.size >= max) break;
  }
  return [...seen.values()];
}

/** Address of a local image, served by the relay. */
export const imageUrl = (path: string) => `/__agenticlab/voice/image?path=${encodeURIComponent(path)}`;

export const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;
