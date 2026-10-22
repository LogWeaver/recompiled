import type {
  Maturity,
  OriginPlatform,
  PatchCategory,
  PatchFormat,
  Platform,
  ProjectKind,
} from "../../catalog/schema";

export const PLATFORM_LABEL: Record<Platform, string> = {
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
};

export const ORIGIN_LABEL: Record<OriginPlatform, string> = {
  n64: "Nintendo 64",
  ps1: "PlayStation",
  ps2: "PlayStation 2",
  xbox360: "Xbox 360",
  pc: "PC",
  genesis: "Genesis",
  gba: "Game Boy Advance",
};

export const KIND_LABEL: Record<ProjectKind, string> = {
  decompilation: "Decompilation",
  "static-recompilation": "Static recompilation",
  reimplementation: "Reimplementation",
  launcher: "Community launcher",
};

export const MATURITY_LABEL: Record<Maturity, string> = {
  stable: "Stable",
  beta: "Beta",
  "in-development": "In development",
};

export const PATCH_FORMAT_LABEL: Record<PatchFormat, string> = {
  ips: "IPS",
  ups: "UPS",
  bps: "BPS",
  xdelta: "xdelta",
};

export const PATCH_CATEGORY_LABEL: Record<PatchCategory, string> = {
  hack: "ROM hack",
  translation: "Fan translation",
};

export function fmtSize(bytes: number): string {
  if (bytes >= 1 << 30) return `${(bytes / (1 << 30)).toFixed(2)} GB`;
  if (bytes >= 1 << 20) return `${(bytes / (1 << 20)).toFixed(1)} MB`;
  if (bytes >= 1 << 10) return `${Math.ceil(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "unknown date";
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function fmtStars(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}
