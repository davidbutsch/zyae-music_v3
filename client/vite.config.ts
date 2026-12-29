import react from "@vitejs/plugin-react";
import fs from "fs";
import path from "path";
import { defineConfig } from "vite";
import mkcert from "vite-plugin-mkcert";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), mkcert()],
  base: "/",
  resolve: {
    alias: [
      { find: "@", replacement: path.resolve(__dirname, "./src/") },
      // the menus' drawer: the browser's ResizeObserver, not a ponyfill polling the
      // page's layout every frame (see the file). Only this exact import: the shim
      // itself still reaches the ponyfill through its full path.
      {
        find: /^@juggle\/resize-observer$/,
        replacement: path.resolve(__dirname, "./src/libs/nativeResizeObserver.ts"),
      },
    ],
  },
  server: {
    host: "localhost",
    port: 3000,
    // dev only: in production the backend serves the client, so /api is same-origin
    proxy: {
      "/api": "http://localhost:8000",
    },
  },
});
