import type {
  Emulator,
  FaqItem,
  Game,
  Lock,
  ProjectKind,
} from "../../catalog/schema";

/**
 * The FAQ shown on every game and emulator page and emitted as FAQPage
 * JSON-LD. Three questions are generated from the entry so every page
 * answers "is it safe", "is it legal" and "do I need the game" in one direct
 * sentence; the entry's own `faq` items follow.
 *
 * The first sentence of each answer is written to be quoted on its own.
 */

const KIND_PHRASE: Record<ProjectKind, string> = {
  decompilation: "a native port built from a decompilation of the game",
  "static-recompilation":
    "a native port built by statically recompiling the game's code",
  reimplementation: "an open-source reimplementation of the game's engine",
  launcher: "a community launcher for a retail copy of the game",
};

function provenance(project: string, lock: Lock | null): string {
  const tag = lock ? ` (${lock.release.tag})` : "";
  return `The download on this page is ${project}'s own GitHub release${tag}, pinned to a SHA-256 in Recompiled's public lockfile, so you can confirm the file you received is byte for byte what the project published.`;
}

function safeAnswer(
  project: string,
  lock: Lock | null,
  closedSource: boolean,
): string {
  if (closedSource) {
    return `The file is what ${project} published, but nobody outside the project can review it. ${provenance(project, lock)} ${project} does not publish its source code, which is why it carries an Unaudited badge here: the hash proves the download was not tampered with, not what the program does. Treat it as you would any closed-source program from a community you trust, and hash it on the Verify page before you run it.`;
  }
  return `Yes, as far as provenance and integrity can be proven. ${provenance(project, lock)} ${project} is open source, so anyone can read what the program does. Hash the file on the Verify page before you run it.`;
}

export function gameFaq(game: Game, lock: Lock | null): FaqItem[] {
  const project = game.project.name;
  const labels = game.requirements.map((r) => r.label);
  const hasFingerprints = game.requirements.some(
    (r) => r.fingerprints.length > 0,
  );
  const generated: FaqItem[] = [
    {
      q: `Is the ${project} download safe?`,
      a: safeAnswer(project, lock, game.project.sourceAccess === "closed"),
    },
    {
      q: `Is ${project} legal?`,
      a: `Yes. ${project} is ${KIND_PHRASE[game.project.kind]}, and the download contains none of ${game.title}: it reads the game from a copy you already own. What is not legal is obtaining a ROM or disc image you do not own, and Recompiled never hosts or links to one.`,
    },
    {
      q: `Do I need the original game to play ${game.title} with ${project}?`,
      a: `Yes. ${project} contains none of ${game.title}, so you need a copy you already own: ${labels.join("; ")}. ${
        hasFingerprints
          ? "The What you need section lists the supported revisions and can check your file in the browser."
          : "The What you need section says exactly what to supply."
      } Nothing you supply leaves your machine.`,
    },
  ];
  return [...generated, ...game.faq];
}

export function emulatorFaq(emulator: Emulator, lock: Lock | null): FaqItem[] {
  const name = emulator.name;
  const labels = emulator.requirements.map((r) => r.label);
  const generated: FaqItem[] = [
    {
      q: `Is the ${name} download safe?`,
      a: safeAnswer(name, lock, false),
    },
    {
      q: `Is ${name} legal?`,
      a: `Yes. ${name} is open-source software that ships no games, firmware, BIOS images or decryption keys and does not download them. Running dumps of games you own is legal; obtaining dumps, firmware or keys you do not own is not, and Recompiled never hosts or links to any.`,
    },
    {
      q: `Do I need the original games to use ${name}?`,
      a: `Yes. ${name} contains no games; it runs ${emulator.systems.join(", ")} titles from dumps of cartridges or discs you own. What you supply, from hardware you own: ${
        labels.length > 0 ? labels.join("; ") : "dumps of your own games"
      }. Nothing you supply leaves your machine.`,
    },
  ];
  return [...generated, ...emulator.faq];
}
