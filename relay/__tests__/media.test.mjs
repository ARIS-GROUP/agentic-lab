import { describe, expect, it } from "vitest";
import {
  claimedMediaCommand,
  claimedPlay,
  isPrivateHost,
  parseImageCommand,
  parseImageRequest,
  parseMediaCommand,
  parseYoutubeRequest,
  rankVideos,
  subjectOf,
  youtubeId,
} from "../media.mjs";
import { parseUiCommand } from "../phrases.mjs";

describe("parseYoutubeRequest", () => {
  it.each([
    ["Mets la musique Get Lucky", { query: "Get Lucky", kind: "music" }],
    ["Lance la vidéo du dernier Squeezie sur YouTube", { query: "dernier Squeezie", kind: "video" }],
    ["Joue Bohemian Rhapsody, s’il te plaît", { query: "Bohemian Rhapsody", kind: "music" }],
    ["Tu peux me mettre une chanson de Stromae ?", { query: "Stromae", kind: "music" }],
    ["Je veux regarder un concert de Muse", { query: "Muse", kind: "video" }],
    ["Mets Daft Punk sur YouTube", { query: "Daft Punk", kind: "video" }],
    ["Harris, mets une musique de ton choix", { query: "", kind: "music" }],
  ])("%s", (said, want) => expect(parseYoutubeRequest(said)).toEqual(want));

  it.each([
    "Mets en pause",
    "Mets la vidéo en pause",
    "Ouvre le navigateur",
    "Ouvre la vidéo",
    "Lance une recherche sur Sentinel",
    "Ouvre youtube.com",
    "Dis à Leader de jouer la démo",
    "Regarde les tâches de Leader",
  ])("not a play: %s", (said) => expect(parseYoutubeRequest(said)).toBeNull());
});

describe("player commands", () => {
  it.each([
    ["Mets en pause", "pause"],
    ["Aris, reprends", "resume"],
    ["Relance la musique", "resume"],
    ["Monte le son", "louder"],
    ["Baisse un peu le son", "quieter"],
    ["Coupe le son", "mute"],
    ["Remets le son", "unmute"],
  ])("%s", (said, want) => expect(parseMediaCommand(said)).toBe(want));

  it.each(["Continue", "Relance Leader", "Monte le son de mon PC pour que j’entende mieux la réunion"])(
    "not a command: %s",
    (said) => expect(parseMediaCommand(said)).toBeNull(),
  );

  it("reads commands and plays the model announced", () => {
    expect(claimedMediaCommand("Je mets en pause la vidéo.")).toBe("pause");
    expect(claimedMediaCommand("Je baisse le son.")).toBe("quieter");
    expect(claimedPlay("Je lance la musique Get Lucky des Daft Punk.")).toEqual({
      query: "Get Lucky des Daft Punk",
      kind: "music",
    });
    expect(claimedPlay("Je lance la recherche.")).toBeNull();
    expect(claimedPlay("Je passe le message à Leader.")).toBeNull();
  });
});

describe("YouTube results", () => {
  it("reads video ids", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=5NV6Rdv1a3I")).toBe("5NV6Rdv1a3I");
    expect(youtubeId("https://youtu.be/5NV6Rdv1a3I")).toBe("5NV6Rdv1a3I");
    expect(youtubeId("https://www.youtube.com/@daftpunk")).toBeNull();
  });
  it("puts a real track before a video about the artist", () => {
    const ranked = rankVideos(
      "Get Lucky",
      [
        { id: "a", title: "Get Lucky reaction" },
        { id: "b", title: "Daft Punk - Get Lucky (Official Audio)" },
      ],
      "music",
    );
    expect(ranked.map((v) => v.id)).toEqual(["b", "a"]);
  });
});

describe("parseImageRequest", () => {
  it.each([
    ["Montre-moi des images de la tour Eiffel", { subject: "la tour Eiffel", count: 4, noun: "image" }],
    ["Montre-moi une image de la tour Eiffel.", { subject: "la tour Eiffel", count: 1, noun: "image" }],
    ["Affiche 6 photos de Nice, s’il te plaît", { subject: "Nice", count: 6, noun: "photo" }],
    ["Tu peux me montrer trois images du Mont-Blanc ?", { subject: "Mont-Blanc", count: 3, noun: "image" }],
    ["J’aimerais voir 3 photos de Lyon", { subject: "Lyon", count: 3, noun: "photo" }],
    ["Montre-moi des photos de chat", { subject: "chat", count: 4, noun: "photo" }],
    ["Et les images ?", { count: 4, noun: "image" }],
  ])("%s", (said, want) => expect(parseImageRequest(said)).toEqual(want));

  it.each(["Les images de ce film étaient superbes", "Quel temps fait-il ?", "Ouvre le navigateur"])(
    "not a request: %s",
    (said) => expect(parseImageRequest(said)).toBeNull(),
  );
});

describe("subjectOf", () => {
  it.each([
    ["Parle-moi de Lyon", "Lyon"],
    ["C'est quoi le Mont-Saint-Michel ?", "le Mont-Saint-Michel"],
    ["Tu connais la tour Eiffel ?", "la tour Eiffel"],
    ["Les volcans d'Auvergne", "Les volcans d'Auvergne"],
  ])("%s", (said, want) => expect(subjectOf(said)).toBe(want));
});

describe("parseImageCommand", () => {
  it.each([
    ["Ferme les images", { action: "close", which: "all" }],
    ["Ferme l'image 2", { action: "close", which: [2] }],
    ["Ferme l image 2", { action: "close", which: [2] }],
    ["Zoom sur la photo 3", { action: "zoom", which: [3] }],
    ["Ferme les images 1 et 3", { action: "close", which: [1, 3] }],
    ["Agrandis la 1", { action: "zoom", which: [1] }],
    ["Ferme tout sauf la 3", { action: "close", which: "all", except: [3] }],
  ])("%s", (said, want) => expect(parseImageCommand(said)).toEqual(want));

  it.each(["Ferme la vidéo", "Ouvre le navigateur", "Ferme le chat", "Ne ferme pas l'image 2"])(
    "not for the images: %s",
    (said) => expect(parseImageCommand(said)).toBeNull(),
  );
});

describe("existing window orders still win", () => {
  it.each([
    ["Ouvre le navigateur", "browser"],
    ["Ferme la vidéo", "video"],
    ["Ouvre les réglages", "settings"],
  ])("%s", (said, panel) => {
    expect(parseYoutubeRequest(said)).toBeNull();
    expect(parseImageRequest(said)).toBeNull();
    expect(parseUiCommand(said)?.panel).toBe(panel);
  });
});

describe("isPrivateHost", () => {
  it.each(["localhost", "127.0.0.1", "10.1.2.3", "192.168.1.10", "172.20.0.1", "169.254.1.1", "::1", "fd00::1"])(
    "refuses %s",
    (h) => expect(isPrivateHost(h)).toBe(true),
  );
  it("accepts a public host", () => expect(isPrivateHost("upload.wikimedia.org")).toBe(false));
});
