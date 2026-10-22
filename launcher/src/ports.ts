// What the launcher knows about each port beyond the catalog entry: which
// executable to start and how the port expects to receive the player's own
// game data. The catalog stays the source of truth for everything else.

import type { Fingerprint, RequiredFile } from "./types";

export type RomHandling =
  | {
      /** The port asks for the file itself on first launch. */
      kind: "prompt";
      note: string;
    }
  | {
      /** The port reads the file from a fixed path inside its folder. */
      kind: "place";
      note: string;
      /** Relative path inside the install folder, or null if it cannot be derived. */
      target: (req: RequiredFile, match: Fingerprint | null) => string | null;
    }
  | {
      /** Something the launcher should not do for the player (install into
       *  their own game folder, point an installer at it, ...). */
      kind: "manual";
      note: string;
    };

export interface PortProfile {
  /** Executable name patterns, best first. Matched against the file name. */
  exePreference: RegExp[];
  rom: RomHandling;
}

/** First word of a fingerprint label, e.g. "ntsc-final (US 1.1 / Rev 1)" -> "ntsc-final". */
function romId(match: Fingerprint | null): string | null {
  if (!match) return null;
  const id = match.label.trim().split(/[\s(]/)[0];
  return /^[a-z0-9.-]+$/i.test(id) ? id : null;
}

const profiles: Record<string, PortProfile> = {
  "ship-of-harkinian": {
    exePreference: [/^soh\.exe$/i, /^soh(\.app)?$/i, /\.appimage$/i],
    rom: {
      kind: "prompt",
      note: "The first launch opens a file picker. Choose the ROM you verified here; the port writes oot.o2r next to the executable and never needs the ROM again.",
    },
  },
  "2-ship-2-harkinian": {
    exePreference: [/^2ship\.exe$/i, /^2ship(\.app)?$/i],
    rom: {
      kind: "prompt",
      note: "The first launch opens a file picker. Choose the Majora's Mask ROM you verified here; the port writes mm.o2r next to the executable.",
    },
  },
  "zelda64-recompiled": {
    exePreference: [/^Zelda64Recompiled(\.exe|\.app)?$/i, /recomp/i],
    rom: {
      kind: "prompt",
      note: "The game asks for your Majora's Mask ROM in its own window on first launch and keeps the data it extracts in its own config folder.",
    },
  },
  starship: {
    exePreference: [/^Starship(\.exe|\.app)?$/i, /starship/i],
    rom: {
      kind: "prompt",
      note: "Starship asks for your Star Fox 64 ROM on first launch and writes sf64.o2r next to the executable.",
    },
  },
  "spaghetti-kart": {
    exePreference: [/^Spaghettify(\.exe|\.app)?$/i, /spaghett/i],
    rom: {
      kind: "prompt",
      note: "Spaghetti Kart asks for your Mario Kart 64 ROM on first launch and writes mk64.o2r next to the executable.",
    },
  },
  "perfect-dark": {
    exePreference: [/^pd\.x86_64\.exe$/i, /^pd\.exe$/i, /^pd\.x86_64$/i, /^pd$/i, /^pd[.-]/i],
    rom: {
      kind: "place",
      note: "Perfect Dark reads the ROM from a data folder next to the executable, named after its revision (pd.ntsc-final.z64 for the US 1.1 cartridge). PAL and JPN ROMs need the matching pd.pal / pd.jpn executable.",
      target: (_req, match) => {
        const id = romId(match);
        return id ? `data/pd.${id}.z64` : null;
      },
    },
  },
  sm64coopdx: {
    exePreference: [/^sm64coopdx(\.exe|\.app)?$/i, /coopdx/i],
    rom: {
      kind: "place",
      note: "sm64coopdx reads baserom.us.z64 from its own folder and extracts the assets it needs on first run.",
      target: () => "baserom.us.z64",
    },
  },
  devilutionx: {
    exePreference: [/^devilutionx(\.exe|\.app)?$/i, /devilutionx/i],
    rom: {
      kind: "place",
      note: "DevilutionX reads DIABDAT.MPQ from its own folder. Copy it from your Diablo CD or GOG installation; the launcher puts it next to the executable.",
      target: () => "DIABDAT.MPQ",
    },
  },
  "sonic-mania": {
    exePreference: [/mania.*\.exe$/i, /^RSDKv5U?\.exe$/i, /mania/i],
    rom: {
      kind: "place",
      note: "The decompilation reads Data.rsdk from its own folder. Take it from your Steam or Origin copy of Sonic Mania.",
      target: () => "Data.rsdk",
    },
  },
  "sonic-unleashed-recompiled": {
    exePreference: [/^UnleashedRecomp(\.exe)?$/i, /unleashed/i],
    rom: {
      kind: "prompt",
      note: "Unleashed Recompiled opens its own installer wizard on first launch and asks for your Xbox 360 game files and DLC.",
    },
  },
  opengoal: {
    exePreference: [/^OpenGOAL-Launcher.*\.msi$/i, /opengoal/i],
    rom: {
      kind: "prompt",
      note: "The OpenGOAL launcher asks for your Jak and Daxter ISO when you set the game up inside it.",
    },
  },
  "fallout2-ce": {
    exePreference: [/^fallout2-ce(\.exe|\.app)?$/i],
    rom: {
      kind: "manual",
      note: "Fallout 2 Community Edition runs from inside your own Fallout 2 installation. Copy the extracted fallout2-ce executable into that folder, next to master.dat, and start it from there.",
    },
  },
  "lego-island": {
    exePreference: [/^ISLE\.EXE$/i, /^CONFIG\.EXE$/i],
    rom: {
      kind: "manual",
      note: "These files replace the originals inside your LEGO Island installation. Copy ISLE.EXE, LEGO1.DLL and CONFIG.EXE over the ones in that folder.",
    },
  },
  trx: {
    exePreference: [/^TR1X\.exe$/i, /^TR2X\.exe$/i, /^TR3X\.exe$/i, /^TR\dX/i],
    rom: {
      kind: "manual",
      note: "TRX needs the data files from your own Tomb Raider installations. Follow the setup steps for pointing it at them.",
    },
  },
  redriver2: {
    exePreference: [/^REDRIVER2(\.exe)?$/i, /redriver/i],
    rom: {
      kind: "manual",
      note: "REDRIVER2 needs the files from both Driver 2 discs placed as the setup steps describe.",
    },
  },
};

const fallback: PortProfile = {
  exePreference: [],
  rom: {
    kind: "manual",
    note: "Follow the setup steps for where this port expects your game files.",
  },
};

export function profileFor(slug: string): PortProfile {
  return profiles[slug] ?? fallback;
}

/** Index of the best-matching executable for a port, or 0. */
export function pickExecutable(slug: string, names: string[]): number {
  const prefs = profileFor(slug).exePreference;
  for (const re of prefs) {
    const i = names.findIndex((n) => re.test(n));
    if (i >= 0) return i;
  }
  return 0;
}
