import { ImageResponse } from "next/og";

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
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              background: "linear-gradient(135deg, #8da2ff, #5f7bff)",
            }}
          />
          <div style={{ fontSize: 36, fontWeight: 700 }}>Recompiled</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.1, maxWidth: 1000 }}>
            Native PC ports of the games you own, every download pinned to a hash.
          </div>
          <div style={{ fontSize: 28, color: "#8e97ab" }}>
            Decompiled. Recompiled. Verified. You bring your own game.
          </div>
        </div>
        <div style={{ fontSize: 24, color: "#5d667a" }}>recompiled.gg</div>
      </div>
    ),
    size,
  );
}
