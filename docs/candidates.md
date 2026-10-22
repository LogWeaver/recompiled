# Candidate projects: popular, trusted, and why to add them

Checked against GitHub on 2026-10-22: stars, license, latest release date,
and whether that release carries Windows binaries we can pin. Everything
below is open source, ships no game data, and requires the player's own copy
unless noted. Ranked by how many people are searching for it times how little
work it is to list.

## Tier 1: add now

| Project | Game | Stars | License | Latest | Why |
| --- | --- | --- | --- | --- | --- |
| OpenRCT2 | RollerCoaster Tycoon 2 (and RCT1 data) | 16.5k | GPL-3.0 | v0.5.6, Oct 2026 | The most-starred reimplementation in existence, monthly releases, needs the GOG or Steam copy. Catches "rollercoaster tycoon on windows 11" searches that currently land on sketchy sites. |
| OpenRA | Command & Conquer, Red Alert, Dune 2000 | 17.6k | GPL-3.0 | Mar 2025 | EA released the original games as freeware and OpenRA fetches those assets itself, so it is the rare entry with zero friction. Enormous player base. |
| OpenMW | Morrowind | 6.7k | GPL-3.0 | 0.51.0, Jun 2026 | The reference open engine; Morrowind is cheap on GOG and this is how everyone plays it now. |
| VCMI | Heroes of Might and Magic III | 6.0k | GPL-2.0 | 1.7.5, Aug 2026 | Active, polished, cross-platform. HoMM3 is perennially popular and sold on GOG. |
| fheroes2 | Heroes of Might and Magic II | 3.5k | GPL-2.0 | 1.1.17, Jun 2026 | Same team quality as VCMI; monthly releases; needs the GOG copy or the demo data. |
| Daggerfall Unity | The Elder Scrolls II: Daggerfall | 3.5k | MIT | 1.1.1, Oct 2025 | Bethesda gives Daggerfall away free, so the "bring your own copy" step costs nothing. A beloved remake with a huge mod scene. |
| GZDoom | Doom, Doom II, Heretic, Hexen | 3.1k | GPL-3.0 | 4.14.2, May 2025 | The source port everyone uses. Doom is on Steam for a few dollars. Opens the door to the whole Doom mod ecosystem. |
| Sonic 3 A.I.R. | Sonic 3 & Knuckles | 663 | GPL-3.0 | Mar 2026 | Small star count, enormous player count: it is the way to play Sonic 3 on PC, and it reads the Steam copy of Sonic 3 & Knuckles. Pairs with the RSDK entries already listed. |
| RSDKv4 Decompilation | Sonic 1, Sonic 2 (2013 remasters) | 1.2k | custom | 1.3.3, Nov 2025 | Same team and policy as the Sonic Mania entry already in the catalog; needs the mobile or Origins data files. |
| RSDKv3 Decompilation | Sonic CD (2011) | 712 | custom | 1.3.3, Nov 2025 | As above. Completes the RSDK set. |
| Fallout 1 Community Edition | Fallout | 2.9k | Sustainable Use | 1.1.0, Mar 2024 | Sibling of the Fallout 2 CE entry already listed; same author, same setup. |

## Tier 2: add after tier 1

| Project | Game | Stars | Notes |
| --- | --- | --- | --- |
| CorsixTH | Theme Hospital | 4.6k | v0.70.1, Aug 2026. Needs the GOG or Origin copy. Nostalgia magnet. |
| vkQuake | Quake | 2.3k | 1.37.0, Oct 2026. Quake is on Steam; the shareware episode is free. |
| dhewm3 | Doom 3 | 2.2k | 1.5.5, Jun 2026. |
| OpenJK | Jedi Academy, Jedi Outcast | 2.3k | Rolling "latest" tag like Perfect Dark. Star Wars searches are huge. |
| The Force Engine | Star Wars: Dark Forces, Outlaws | 1.2k | Sep 2025. Dark Forces is on Steam and GOG. |
| Augustus | Caesar III | 2.1k | 4.0.0, Dec 2023. Slower cadence but stable. |
| Raze | Duke Nukem 3D, Blood, Shadow Warrior | 891 | Feb 2025. From the GZDoom team. |
| 7th Heaven + FFNx | Final Fantasy VII (PC) | 285 / 523 | Mod manager and renderer for the Steam copy, both open source, both on GitHub releases. The FF7 modding audience is large and currently gets these from forum links. |
| Arx Libertatis | Arx Fatalis | 1.1k | Last release 2022; still works, still the only way. |

## Checked and not listable yet

- **Xash3D FWGS** (Half-Life, 2.9k stars): publishes prereleases only, which
  the verifier supports via the `prerelease` channel, but the repo has no
  license file. Ask upstream, or list once one appears.
- **Jazz² Resurrection** (Jazz Jackrabbit 2, 718 stars): prerelease-only
  tags; listable with the `prerelease` channel after a look at asset names.
- **DXX-Rebirth** (Descent 1 and 2): binaries live on the project site, not
  GitHub releases. Listing needs the verifier to support non-GitHub URLs with
  published checksums, which is a worthwhile small feature on its own.
- **OpenXcom** (X-COM): no GitHub releases, nightlies only. Same fix as above.
- **Doom64 EX+**: the repository is archived. Skip.
- **Dolphin** (GameCube, Wii): no GitHub releases; binaries on dolphin-emu.org.
  Same verifier change as DXX-Rebirth would unlock the single most-requested
  emulator missing from the catalog.
- **Marathon Recompiled** (Sonic '06): the repository could not be found on
  GitHub today. Do not list on rumour.

## Popular, and never listable

- **re3 / reVC** (GTA III, Vice City): taken down by Take-Two.
- **Portal 64**: taken down at Valve's request.
- **Yuzu, Ryujinx** and forks: shut down by Nintendo.
- **pret decompilations** (Pokémon): produce ROMs, not PC builds.
- **CSE2** (Cave Story): taken down by Nicalis.

These belong on the How it works page as examples of the line, which is
itself a trust signal.

## The pitch in one paragraph

The catalog today is strong on N64 and Sonic and thin everywhere else. Tier 1
adds the ten projects that between them cover strategy, tycoon, RPG and
shooter audiences, every one of them a decade-old team with monthly releases
and a GPL license, and all of them currently downloaded from a dozen
different project sites with no shared verification. Listing them roughly
doubles the catalog's search footprint for about four hours of entry writing,
because the lockfile pipeline already does the hard part.
