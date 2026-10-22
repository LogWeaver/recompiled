import { ImageResponse } from "next/og";
import { BRAND } from "@/components/logo";

export const alt = "Recompiled: verified downloads for decompiled and recompiled games";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background:
            "radial-gradient(900px 500px at 50% -150px, rgba(95,123,255,0.35), transparent 60%), #0a0c11",
          color: "#e9ecf3",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 12,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: `linear-gradient(135deg, ${BRAND.gradientFrom}, ${BRAND.gradientTo})`,
            }}
          >
            <svg width="44" height="44" viewBox="0 0 32 32">
              <path
                d="M9 9l6 7-6 7M17 9l6 7-6 7"
                fill="none"
                stroke={BRAND.ink}
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div style={{ fontSize: 40, fontWeight: 700 }}>{BRAND.name}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.1, maxWidth: 1000 }}>
            Native PC ports of the games you own, every download pinned to a hash.
          </div>
          <div style={{ fontSize: 28, color: "#8e97ab" }}>
            {`${BRAND.tagline} You bring your own game.`}
          </div>
        </div>
        <div style={{ fontSize: 24, color: "#5d667a" }}>recompiled.gg</div>
      </div>
    ),
    size,
  );
}
