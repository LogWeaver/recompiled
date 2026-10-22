import { ImageResponse } from "next/og";
import { BRAND } from "@/components/logo";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: `linear-gradient(135deg, ${BRAND.gradientFrom}, ${BRAND.gradientTo})`,
        }}
      >
        <svg width="140" height="140" viewBox="0 0 32 32">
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
    ),
    size,
  );
}
