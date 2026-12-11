import { z } from "zod";
export const MEMBER_COLOR_IDS = [
  "ROYAL_BLUE",
  "BURGUNDY",
  "DARK_PURPLE",
  "STRONG_VIOLET",
  "PETROL_BLUE",
  "STRONG_CYAN",
  "TURQUOISE",
  "EMERALD_GREEN",
  "STRONG_GREEN",
  "LIME_GREEN",
  "INDUSTRIAL_YELLOW",
  "STRONG_ORANGE",
  "STRONG_RED",
  "FUCHSIA",
  "MAGENTA",
  "COPPER",
  "INDIGO",
] as const;
export const memberColorSchema = z.enum(MEMBER_COLOR_IDS);
export type MemberColor = z.infer<typeof memberColorSchema>;
// Approved inks from the backend member-color.catalog.ts; identity presentation only.
export const MEMBER_INKS: Readonly<
  Record<MemberColor, Readonly<{ light: string; dark: string }>>
> = {
  ROYAL_BLUE: { light: "#1D4ED8", dark: "#5580FF" },
  BURGUNDY: { light: "#98002E", dark: "#FF4277" },
  DARK_PURPLE: { light: "#6200A3", dark: "#CA65FF" },
  STRONG_VIOLET: { light: "#6D28D9", dark: "#B875FF" },
  PETROL_BLUE: { light: "#005666", dark: "#00C3DB" },
  STRONG_CYAN: { light: "#00637A", dark: "#00D5F5" },
  TURQUOISE: { light: "#006858", dark: "#00D7B1" },
  EMERALD_GREEN: { light: "#006B3D", dark: "#00D47B" },
  STRONG_GREEN: { light: "#22690D", dark: "#54DA28" },
  LIME_GREEN: { light: "#4E6300", dark: "#B6E600" },
  INDUSTRIAL_YELLOW: { light: "#725600", dark: "#FFCC00" },
  STRONG_ORANGE: { light: "#9A3D00", dark: "#FF8B24" },
  STRONG_RED: { light: "#B91C1C", dark: "#FF5353" },
  FUCHSIA: { light: "#9B009F", dark: "#EF42F4" },
  MAGENTA: { light: "#AD0058", dark: "#FF428F" },
  COPPER: { light: "#854014", dark: "#EF934B" },
  INDIGO: { light: "#4030B8", dark: "#8A7EFF" },
};
