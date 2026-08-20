import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: { host: true, port: 5173 },
  build: {
    rollupOptions: {
      output: {
        // Separa las dependencias grandes para que se cacheen entre despliegues.
        manualChunks: {
          react: ["react", "react-dom"],
          motion: ["framer-motion"],
          swiper: ["swiper", "swiper/react", "swiper/modules"],
        },
      },
    },
  },
});
