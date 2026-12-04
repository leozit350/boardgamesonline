import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

export default defineConfig({
  // GitHub Pages serves the site from /boardgamesonline/; VITE_BASE overrides it (e.g. "/" for another host).
  base: process.env.VITE_BASE || "/boardgamesonline/",
  plugins: [preact()],
  build: { target: "es2022" },
  // The bot worker imports the engine: ES module workers allow code splitting.
  worker: { format: "es" },
});
