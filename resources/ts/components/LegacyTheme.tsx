import React from "react";
import { createMuiTheme, ThemeProvider } from "@material-ui/core/styles";

const theme = createMuiTheme({
  palette: {
    type: "dark",
    primary: { main: "#f8ce68", contrastText: "#2b1b29" },
    secondary: { main: "#9df6f6", contrastText: "#101128" },
    background: { paper: "#1c1b38", default: "#101128" },
    text: { primary: "#fff5df", secondary: "#d5cee8" },
    error: { main: "#ffb9af" },
  },
  typography: { fontFamily: "system-ui, sans-serif" },
});

export function LegacyTheme({ children }: { children: React.ReactNode }) {
  return <ThemeProvider theme={theme}>{children}</ThemeProvider>;
}
