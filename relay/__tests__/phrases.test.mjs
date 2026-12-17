import { describe, expect, it } from "vitest";
import {
  composeMessage,
  isGhostPhrase,
  NO,
  parseRememberCommand,
  YES,
  parseFeedback,
  parseMoveOrder,
  parseUiCommand,
  cityIn,
  parseVoiceRequest,
} from "../phrases.mjs";

describe("parseRememberCommand", () => {
  it("recognizes something to remember", () => {
    expect(parseRememberCommand("Aris, retiens que le build tourne la nuit")).toEqual({
      kind: "memory",
      text: "le build tourne la nuit",
    });
    expect(parseRememberCommand("Souviens-toi que le serveur s'appelle Orion")).toEqual({
      kind: "memory",
      text: "le serveur s'appelle Orion",
    });
    expect(parseRememberCommand("note : acheter du café")).toEqual({ kind: "memory", text: "acheter du café" });
  });

  it("recognizes a new rule", () => {
    expect(parseRememberCommand("Nouvelle règle : toujours me tutoyer")).toEqual({
      kind: "rule",
      text: "toujours me tutoyer",
    });
    expect(parseRememberCommand("Harris, regle, pas de listes à l'oral")).toEqual({
      kind: "rule",
      text: "pas de listes à l'oral",
    });
    expect(parseRememberCommand("Désormais je veux des réponses courtes")).toEqual({
      kind: "rule",
      text: "je veux des réponses courtes",
    });
  });

  it("treats 'rappelle-toi' as a rule only when it states an obligation", () => {
    expect(parseRememberCommand("Rappelle-toi que tu dois répondre court")).toEqual({
      kind: "rule",
      text: "tu dois répondre court",
    });
    expect(parseRememberCommand("Rappelle-toi que la démo est vendredi")).toEqual({
      kind: "memory",
      text: "la démo est vendredi",
    });
  });

  it("collapses whitespace in the recorded text", () => {
    expect(parseRememberCommand("retiens que   le port\n est 1440")).toEqual({
      kind: "memory",
      text: "le port est 1440",
    });
  });

  it("ignores any other sentence, and commands with nothing to record", () => {
    expect(parseRememberCommand("Quel temps fait-il ?")).toBeNull();
    expect(parseRememberCommand("Demande à App de retenir le port")).toBeNull();
    expect(parseRememberCommand("Remember that the build runs at night")).toBeNull();
    expect(parseRememberCommand("retiens")).toBeNull();
  });
});

describe("isGhostPhrase", () => {
  it("flags what Whisper hears in silence", () => {
    for (const heard of [
      "Sous-titres réalisés par la communauté d'Amara.org",
      "Merci d'avoir regardé cette vidéo !",
      "Abonnez-vous !",
      "Thanks for watching!",
      "Subtitles by the community",
      "[Musique]",
      "(silence)",
      "...",
      "",
    ])
      expect(isGhostPhrase(heard), heard).toBe(true);
  });

  it("keeps real sentences", () => {
    for (const heard of [
      "Bonjour Aris",
      "Quelle heure est-il ?",
      "Mets de la musique",
      "What is the status of the build?",
    ])
      expect(isGhostPhrase(heard), heard).toBe(false);
  });
});

describe("YES / NO", () => {
  it("recognizes a confirmation in French or in English", () => {
    for (const said of [
      "oui",
      "Oui vas-y",
      "ok",
      "d'accord",
      "vas-y",
      "c'est bon",
      "yes please",
      "go ahead",
      " Ouais envoie",
    ])
      expect(YES.test(said), said).toBe(true);
    for (const said of ["ouvre le fichier", "non", "peut-être"]) expect(YES.test(said), said).toBe(false);
  });

  it("recognizes a refusal in French or in English", () => {
    for (const said of ["non", "Non merci", "annule", "laisse tomber", "cancel", "never mind", "stop"])
      expect(NO.test(said), said).toBe(true);
    for (const said of ["oui", "nonobstant", "notifie-le"]) expect(NO.test(said), said).toBe(false);
  });
});

describe("composeMessage", () => {
  const prev = "Est-ce que le build passe ?";

  it("sends the sentence as is, on one line", () => {
    expect(composeMessage("Demande  à App\nde tester le bouton", prev)).toEqual({
      text: "Demande à App de tester le bouton",
      said: "Demande à App de tester le bouton",
    });
  });

  it("sends the previous sentence for a bare 'ask him'", () => {
    expect(composeMessage("demande-lui", prev)).toEqual({ text: prev, said: prev });
    expect(composeMessage("Ok, pose-lui la question", prev)).toEqual({ text: prev, said: prev });
    expect(composeMessage("demande-lui", "")).toEqual({ text: "demande-lui", said: "demande-lui" });
  });

  it("adds the sentence as a clarification when it refers to the previous one", () => {
    expect(composeMessage("Dis-lui la même chose, mais pour demain", prev)).toEqual({
      text: `${prev}\n\nPrécision du directeur : Dis-lui la même chose, mais pour demain`,
      said: `${prev} — Précision : Dis-lui la même chose, mais pour demain`,
    });
  });

  it("turns a short wake-up order into the standard resume message", () => {
    const wake = {
      text: "Le directeur te demande de reprendre : fais le point sur ton travail en cours, puis continue.",
      said: "",
    };
    expect(composeMessage("Réveille Phys Anim", prev)).toEqual(wake);
    expect(composeMessage("Relance-le", prev)).toEqual(wake);
    expect(composeMessage("Wake up Gateway", prev)).toEqual(wake);
  });

  it("keeps a long order that merely mentions a restart", () => {
    const said = "Relance le build complet du projet et dis-moi ce qui casse";
    expect(composeMessage(said, prev)).toEqual({ text: said, said });
  });
});

describe("parseFeedback", () => {
  it("recognises a bad verdict, with or without a note", () => {
    expect(parseFeedback("Mauvaise réponse")).toEqual({ verdict: "bad", note: "" });
    expect(parseFeedback("Aris, c'est faux : il fallait citer la tâche 9")).toEqual({
      verdict: "bad",
      note: "il fallait citer la tâche 9",
    });
    expect(parseFeedback("That's wrong, he is not exporting")).toEqual({ verdict: "bad", note: "he is not exporting" });
  });
  it("recognises a good verdict", () => {
    expect(parseFeedback("Bonne réponse.")).toEqual({ verdict: "good", note: "" });
    expect(parseFeedback("good answer")).toEqual({ verdict: "good", note: "" });
  });
  it("ignores ordinary sentences", () => {
    expect(parseFeedback("Qui est occupé ?")).toBeNull();
    expect(parseFeedback("Demande-lui une bonne réponse")).toBeNull();
    expect(parseFeedback("")).toBeNull();
  });
});

describe("style instructions become rules", () => {
  it("keeps a lasting instruction about how Aris speaks", () => {
    expect(parseRememberCommand("Tu dois me tutoyer et parler calmement")).toEqual({
      kind: "rule",
      text: "Tu dois me tutoyer et parler calmement",
    });
    expect(parseRememberCommand("Quand tu me réponds, parle plus lentement")?.kind).toBe("rule");
  });
  it("never turns an order for agents into a rule", () => {
    expect(parseRememberCommand("Tu dois dire à Rd 1 de continuer")).toBeNull();
    expect(parseRememberCommand("Tu dois envoyer la tâche à Artist")).toBeNull();
  });
});

describe("parseUiCommand", () => {
  it("opens and closes the home panels", () => {
    expect(parseUiCommand("Ouvre le navigateur")).toEqual({ panel: "browser", open: true });
    expect(parseUiCommand("Aris, ferme la vidéo")).toEqual({ panel: "video", open: false });
    expect(parseUiCommand("Tu peux ouvrir les réglages ?")).toEqual({ panel: "settings", open: true });
  });
  it("opens a site in the browser, and YouTube in the video player", () => {
    expect(parseUiCommand("Ouvre wikipedia.org")).toEqual({ panel: "browser", open: true, url: "wikipedia.org" });
    expect(parseUiCommand("Ouvre youtube.com/watch?v=abcdefghijk")?.panel).toBe("video");
  });
  it("ignores other sentences", () => {
    expect(parseUiCommand("Qui est occupé ?")).toBeNull();
    expect(parseUiCommand("Ouvre ton cœur")).toBeNull();
  });
});

describe("parseMoveOrder", () => {
  it.each([
    ["Mets Rd 1 dans le lab Sentinel", "sentinel"],
    ["J'aimerais que Rd 1 aille dans le labo Sentinel Project.", "sentinel project."],
    ["Déplace Leader au laboratoire NorvalGames", "norvalgames"],
    ["Envoie Artist dans les locaux de Norval", "norval"],
  ])("%s", (said, lab) => expect(parseMoveOrder(said)).toEqual({ lab }));

  it.each(["Dis au lab Sentinel de faire une pause", "Envoie un message au lab Norval", "Ouvre le navigateur"])(
    "not a move: %s",
    (said) => expect(parseMoveOrder(said)).toBeNull(),
  );
});

describe("cityIn", () => {
  it("finds the city at the end of a question", () => {
    expect(cityIn("What time is it in Toronto?")).toBe("Toronto");
    expect(cityIn("Quelle heure est-il à New York ?")).toBe("New York");
    expect(cityIn("quelle heure est-il")).toBe("");
  });
});

describe("parseVoiceRequest", () => {
  it("reads the name of the voice asked for", () => {
    expect(parseVoiceRequest("Je veux que tu parles avec la voix de Will et en anglais.")).toBe("Will");
    expect(parseVoiceRequest("Prends la voix d'Alice")).toBe("Alice");
    expect(parseVoiceRequest("Use Brian's voice")).toBe("Brian");
    expect(parseVoiceRequest("Switch to the voice of Sarah")).toBe("Sarah");
  });
  it("ignores sentences that name no voice", () => {
    expect(parseVoiceRequest("Mets la voix de ton choix")).toBeNull();
    expect(parseVoiceRequest("Quelle heure est-il ?")).toBeNull();
  });
});

describe("parseRememberCommand in English and with « ajoute une règle »", () => {
  it("keeps the rule, word for word", () => {
    expect(parseRememberCommand("Add a rule that you have to pretend to be Jarvis.")).toEqual({
      kind: "rule",
      text: "you have to pretend to be Jarvis.",
    });
    expect(parseRememberCommand("Ajoute une règle : toujours répondre en deux phrases")).toEqual({
      kind: "rule",
      text: "toujours répondre en deux phrases",
    });
  });
});
