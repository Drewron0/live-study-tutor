import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "web",
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: { "/api": `http://127.0.0.1:${process.env.API_PORT || 8787}` },
  },
  build: { outDir: "../dist", emptyOutDir: true },
  test: { root: ".", include: ["web/src/**/*.test.ts", "server/**/*.test.ts"] },
} as any);
