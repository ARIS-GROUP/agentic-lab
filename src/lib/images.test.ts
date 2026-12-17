import { describe, expect, it } from "vitest";
import { fileName, imagePaths, imageUrl } from "./images";

describe("imagePaths", () => {
  it("finds Windows and POSIX image paths, in order", () => {
    const text = "Wrote D:\\Game\\Fuse\\renders\\top.png and C:/tmp/a b/x.JPG, then /home/me/shot.webp.";
    expect(imagePaths(text)).toEqual(["D:\\Game\\Fuse\\renders\\top.png", "/home/me/shot.webp"]);
  });
  it("ignores other files and trailing punctuation", () => {
    expect(imagePaths("See C:/p/notes.md and C:/p/img/logo.png).")).toEqual(["C:/p/img/logo.png"]);
    expect(imagePaths("C:/p/archive.png.zip")).toEqual([]);
  });
  it("removes duplicates written with other slashes or case", () => {
    expect(imagePaths("C:\\a\\b.png C:/a/B.PNG")).toEqual(["C:\\a\\b.png"]);
  });
  it("caps the number of images", () => {
    const many = Array.from({ length: 12 }, (_, i) => `C:/r/${i}.png`).join(" ");
    expect(imagePaths(many, 3)).toHaveLength(3);
  });
});

describe("helpers", () => {
  it("builds the relay address and the file name", () => {
    expect(imageUrl("C:\\a b\\c.png")).toBe("/__agenticlab/voice/image?path=C%3A%5Ca%20b%5Cc.png");
    expect(fileName("D:\\x\\y\\render.png")).toBe("render.png");
  });
});
