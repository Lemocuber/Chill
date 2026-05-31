import { Platform } from "react-native";

export const colors = {
  bg: "#F5F2EA",
  surface: "#FFFDF7",
  ink: "#25312F",
  muted: "#77827D",
  line: "#DED8C8",
  moss: "#61755F",
  leaf: "#DDE8C9",
  clay: "#B2675E",
  amber: "#E7BC73",
  blue: "#6F8FA8",
  quiet: "#ECE7D9"
};

export const font = Platform.select({
  ios: "Avenir Next",
  android: "sans-serif",
  default: "ui-sans-serif"
});

export const shadow = {
  shadowColor: "#25312F",
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.08,
  shadowRadius: 18,
  elevation: 2
};
