import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { esRutaAdmin } from "./src/admin/rutas.js";

/**
 * El panel de administración es una SEGUNDA PÁGINA (admin.html) con su propio
 * enrutador en el navegador: el sitio público no carga nada de él. Sus rutas
 * (/admin, /admin/login…) no son archivos, así que el servidor de desarrollo y
 * el de vista previa deben responder admin.html a cualquiera de ellas. En Vercel
 * lo hace el `rewrite` de vercel.json.
 */
function paginaDelPanel() {
  const servirPanel = (req, _res, next) => {
    const url = req.url ?? "";
    const corte = url.indexOf("?");
    const ruta = corte === -1 ? url : url.slice(0, corte);
    if (esRutaAdmin(ruta)) {
      req.url = `/admin.html${corte === -1 ? "" : url.slice(corte)}`;
    }
    next();
  };

  return {
    name: "forja-pagina-del-panel",
    configureServer(server) {
      server.middlewares.use(servirPanel);
    },
    configurePreviewServer(server) {
      server.middlewares.use(servirPanel);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), paginaDelPanel()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: { host: true, port: 5173 },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        admin: fileURLToPath(new URL("./admin.html", import.meta.url)),
      },
      output: {
        // Separa las dependencias grandes para que se cacheen entre despliegues:
        // React por un lado (lo usan las dos páginas) y framer-motion por otro
        // (solo el sitio público). Con la forma de objeto el núcleo de React y
        // `jsx-runtime` acababan DENTRO del chunk de framer-motion, y el panel
        // —que no usa animaciones— lo descargaba entero (~43 kB gzip) solo para
        // obtener React.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
            return "react";
          }
          if (
            /[\\/]node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/.test(
              id
            )
          ) {
            return "motion";
          }
          return undefined;
        },
      },
    },
  },
});
