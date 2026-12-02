import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Port 5173 is the Cognito callback origin and the API's CORS origin, so it must not drift.
export default defineConfig({
  plugins: [react()],
  // amazon-cognito-identity-js pulls in the `buffer` polyfill, which references Node's `global`.
  // Map it to the browser's globalThis so SRP works without a Node shim.
  define: { global: "globalThis" },
  server: { port: 5173, strictPort: true },
  preview: { port: 5173, strictPort: true },
});
