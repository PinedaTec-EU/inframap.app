import { cpSync, readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const {version} = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

export default defineConfig({
  // Never publish the local inventory in a static build or preview.
  publicDir: false,
  define: { __PORTAL_VERSION__: JSON.stringify(version) },
  build: {
    outDir: "dist/client",
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    host: "127.0.0.1",
    fs: {deny:["**/.env*", "**/*.{crt,pem}", "**/.git/**", "**/snapshot.json"]},
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [react(), {
    name: "portal-public-assets",
    apply: "build",
    writeBundle({dir}) {
      for (const asset of ["icons"])
        cpSync("public/" + asset, dir + "/" + asset, {recursive:true});
    },
  }],
});
