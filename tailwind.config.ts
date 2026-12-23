import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bch: { DEFAULT: "#8b5cf6", dark: "#7c3aed" },
        purze: {
          50: "#f5f3ff",
          100: "#ede9fe",
          400: "#a78bfa",
          500: "#8b5cf6",
          600: "#7c3aed",
          700: "#6d28d9",
          900: "#241b4b",
          950: "#120d2a",
        },
      },
      boxShadow: {
        purze: "0 12px 30px -18px rgba(124, 58, 237, 0.55)",
      },
    },
  },
  plugins: [],
};
export default config;
