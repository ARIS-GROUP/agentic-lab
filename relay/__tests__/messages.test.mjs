import { describe, expect, it } from "vitest";
import { directMessage, parseRelayResult, parseTaskMarker, relayPrompt, taskMessage } from "../messages.mjs";

describe("parseTaskMarker", () => {
  it("closes a task as done and removes the marker from the result", () => {
    expect(parseTaskMarker("[OK] Animation corrigée.\n\nTACHE 7 FAITE", 7)).toEqual({
      status: "faite",
      result: "[OK] Animation corrigée.",
    });
  });

  it("closes a task as blocked", () => {
    expect(parseTaskMarker("Accès refusé au dépôt.\nTACHE 7 BLOQUEE", 7)).toEqual({
      status: "bloquee",
      result: "Accès refusé au dépôt.",
    });
  });

  it("accepts accents, lower case and 'n°'", () => {
    expect(parseTaskMarker("Fini. tâche n° 3 faite", 3)).toEqual({ status: "faite", result: "Fini." });
    expect(parseTaskMarker("TÂCHE 3 BLOQUÉE", 3)).toEqual({ status: "bloquee", result: "" });
  });

  it("ignores the marker of another task, or a reply without a marker", () => {
    expect(parseTaskMarker("TACHE 12 FAITE", 1)).toBeNull();
    expect(parseTaskMarker("TACHE 2 FAITE", 12)).toBeNull();
    expect(parseTaskMarker("La tâche est faite.", 1)).toBeNull();
    expect(parseTaskMarker("", 1)).toBeNull();
  });

  it("cuts a very long result", () => {
    expect(parseTaskMarker(`${"x".repeat(20000)} TACHE 1 FAITE`, 1).result).toHaveLength(12000);
  });
});

describe("taskMessage", () => {
  const task = {
    id: 4,
    alias: "Phys Anim",
    studio: "Game Studio",
    text: "Corrige la marche",
    said: "",
    viaAris: false,
  };
  const mem = "C:/Users/me/.agenticlab/memory";

  it("gives the task number, the pseudo, the request and the closing markers", () => {
    const msg = taskMessage(task, mem);
    expect(msg).toContain("Tâche n° 4 confiée par le directeur");
    expect(msg).toContain("Ton pseudo est « Phys Anim » (studio Game Studio)");
    expect(msg).toContain("Demande : Corrige la marche");
    expect(msg).toContain("TACHE 4 FAITE");
    expect(msg).toContain("TACHE 4 BLOQUEE");
  });

  it("shows the shared memory folder as a Windows path", () => {
    expect(taskMessage(task, mem)).toContain("C:\\Users\\me\\.agenticlab\\memory (README.md");
  });

  it("quotes the director's sentence for a task dictated to Aris", () => {
    const msg = taskMessage({ ...task, viaAris: true, said: "demande à Phys Anim de corriger la marche" }, mem);
    expect(msg).toContain(
      "Le directeur a dit ceci à Aris, son assistant vocal : « demande à Phys Anim de corriger la marche »",
    );
    expect(msg).toContain("Cette phrase s'adresse à toi");
    expect(msg).not.toContain("Demande : ");
    expect(taskMessage({ ...task, viaAris: true }, mem)).toContain("« Corrige la marche »");
  });

  it("produces a message whose markers close the task", () => {
    expect(parseTaskMarker(`[OK] fait\nTACHE ${task.id} FAITE`, task.id)?.status).toBe("faite");
  });
});

describe("directMessage / relayPrompt", () => {
  it("frames a one-off message", () => {
    const msg = directMessage("  Bonjour  ", "C:/mem");
    expect(
      msg.startsWith("Message du directeur, dicté à la voix et transmis par Aris (relais AgenticLab) : Bonjour\n\n"),
    ).toBe(true);
    expect(msg).toContain("dans C:\\mem (README.md");
  });

  it("quotes the recipient and wraps the message in tags", () => {
    const prompt = relayPrompt('game-"app"', "Texte à transmettre");
    expect(prompt).toContain('correspond à : "game-\\"app\\""');
    expect(prompt.endsWith("<message>Texte à transmettre</message>")).toBe(true);
  });
});

describe("parseRelayResult", () => {
  const output = (result) => JSON.stringify({ result });

  it("reads the verdict of the relay session", () => {
    expect(parseRelayResult(output('Voici : {"sent":true,"name":"game-app","detail":"ok"}'))).toEqual({
      sent: true,
      name: "game-app",
      detail: "ok",
    });
    expect(parseRelayResult(output('{"sent":false,"name":"","detail":"aucun agent"}'))).toEqual({
      sent: false,
      name: "",
      detail: "aucun agent",
    });
  });

  it("reports a failure when the session printed no verdict", () => {
    expect(parseRelayResult(output("Je n'ai pas pu."))).toEqual({ sent: false, name: "", detail: "Je n'ai pas pu." });
    expect(parseRelayResult(output('{"sent":"yes"}')).sent).toBe(false);
  });

  it("throws on output that is not JSON", () => {
    expect(() => parseRelayResult("")).toThrow();
  });
});
