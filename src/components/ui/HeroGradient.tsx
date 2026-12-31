import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet } from "react-native";

import { blue } from "@/theme";

function brandRgba(alpha: number) {
  const hex = blue[500].replace("#", "");
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Brand blue fading out over the first 70% of the banner;
 * the top-right corner stays clear. */
const COLORS = [
  brandRgba(0.99),
  brandRgba(0.9),
  brandRgba(0.8),
  brandRgba(0.6),
  brandRgba(0.4),
  brandRgba(0.25),
  brandRgba(0.1),
  brandRgba(0),
] as const;
const LOCATIONS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7] as const;

/** Blue wash over a hero banner picture, from bottom-left to top-right. */
export function HeroGradient() {
  return (
    <LinearGradient
      pointerEvents="none"
      colors={COLORS}
      locations={LOCATIONS}
      start={{ x: 0, y: 1 }}
      end={{ x: 1, y: 0 }}
      style={StyleSheet.absoluteFill}
    />
  );
}
