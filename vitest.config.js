import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

// Configuración propia de las pruebas (Vitest la prefiere a vite.config.js): no
// hace falta Tailwind ni el servidor del panel para probar componentes y lógica.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.js"],
    include: ["src/**/*.test.{js,jsx}"],
    // Las pruebas no dependen del `.env` de cada desarrollador: Vite lo carga también
    // al probar, y con `VITE_API_URL` definida (lo normal para trabajar en local) las
    // pruebas del cliente HTTP que parten de «la API no está configurada» fallarían.
    // Las pruebas que necesitan una dirección la pasan ellas mismas.
    env: { VITE_API_URL: "" },
    // Cada prueba empieza limpia: sin espías, variables ni globales falsas de la anterior.
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
