import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import process from "node:process";
import { describe, expect, it } from "vitest";

/*
 * Guardas sobre la CONFIGURACIÓN y el CÓDIGO del repositorio: comprueban lo que
 * ninguna prueba de comportamiento ve (cabeceras de Vercel, plantillas de
 * variables, qué APIs del navegador usa el código del panel…).
 *
 * Se leen archivos desde la RAÍZ del proyecto, que es donde se lanza Vitest
 * (`npm test`).
 */
const RAIZ = process.cwd();
if (
  !existsSync(join(RAIZ, "vercel.json")) ||
  !existsSync(join(RAIZ, "admin.html"))
) {
  throw new Error(
    `Estas pruebas se ejecutan desde la raíz del proyecto (cwd actual: ${RAIZ}).`
  );
}
const leer = (...partes) => readFileSync(join(RAIZ, ...partes), "utf8");
const json = (...partes) => JSON.parse(leer(...partes));

function archivos(directorio, { incluirPruebas = false } = {}) {
  return readdirSync(directorio).flatMap((nombre) => {
    const ruta = join(directorio, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta, { incluirPruebas });
    if (!/\.(js|jsx)$/.test(nombre)) return [];
    if (!incluirPruebas && /\.test\.(js|jsx)$/.test(nombre)) return [];
    return [ruta];
  });
}

/** Código sin comentarios (los comentarios explican por qué NO se usa algo y lo nombran). */
function sinComentarios(codigo) {
  return codigo.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const codigoDelPanel = [
  ...archivos(join(RAIZ, "src", "admin")),
  join(RAIZ, "src", "lib", "api.js"),
].map((ruta) => ({
  ruta: relative(RAIZ, ruta).split(sep).join("/"),
  codigo: sinComentarios(readFileSync(ruta, "utf8")),
}));

describe("CSP de Vercel (vercel.json)", () => {
  const vercel = json("vercel.json");
  const csp = vercel.headers
    .flatMap((regla) => regla.headers)
    .find((cabecera) => cabecera.key === "Content-Security-Policy").value;
  const directivas = Object.fromEntries(
    csp.split(";").map((d) => {
      const [nombre, ...valores] = d.trim().split(/\s+/);
      return [nombre, valores];
    })
  );

  it("connect-src permite solo el propio sitio y UN origen https concreto de la API, sin comodines", () => {
    const connect = directivas["connect-src"];
    expect(connect[0]).toBe("'self'");
    const origenes = connect.slice(1);
    expect(origenes).toHaveLength(1);

    for (const origen of connect) {
      expect(origen).not.toContain("*");
      expect(origen).not.toMatch(/^(https?|wss?|data|blob|ws):?$/); // ni esquemas sueltos
    }
    const url = new URL(origenes[0]);
    expect(url.protocol).toBe("https:");
    expect(url.origin).toBe(origenes[0]); // solo origen: sin ruta ni barra final
  });

  it("el origen de la API coincide con el servicio de render.yaml (si se renombra, hay que actualizar uno de los dos)", () => {
    const servicio = leer("render.yaml").match(/name:\s*(forja-gym-api)\b/)?.[1];
    expect(servicio).toBe("forja-gym-api");
    expect(directivas["connect-src"]).toContain(`https://${servicio}.onrender.com`);
  });

  it("el resto de la política sigue siendo estricta", () => {
    expect(directivas["default-src"]).toEqual(["'self'"]);
    expect(directivas["script-src"]).toEqual(["'self'"]); // sin 'unsafe-inline' ni 'unsafe-eval'
    expect(directivas["object-src"]).toEqual(["'none'"]);
    expect(directivas["base-uri"]).toEqual(["'self'"]);
    expect(directivas["form-action"]).toEqual(["'self'"]);
    expect(directivas["frame-ancestors"]).toEqual(["'none'"]);
    expect(csp).not.toMatch(/unsafe-eval|\*/);
  });
});

describe("Vercel: rutas y cabeceras del panel", () => {
  const vercel = json("vercel.json");

  it("/admin y /admin/… se sirven con admin.html, y nada más se reescribe", () => {
    expect(vercel.rewrites).toEqual([
      { source: "/admin", destination: "/admin.html" },
      { source: "/admin/(.*)", destination: "/admin.html" },
    ]);
  });

  it("el panel no se indexa (X-Robots-Tag) y las cabeceras de seguridad globales siguen ahí", () => {
    const regla = vercel.headers.find((r) => r.source === "/admin(.*)");
    expect(regla.headers).toContainEqual({
      key: "X-Robots-Tag",
      value: "noindex, nofollow",
    });

    const global = vercel.headers
      .find((r) => r.source === "/(.*)")
      .headers.map((h) => h.key);
    for (const clave of [
      "Content-Security-Policy",
      "X-Content-Type-Options",
      "Referrer-Policy",
      "Permissions-Policy",
    ]) {
      expect(global).toContain(clave);
    }
  });

  it("robots.txt pide no rastrear /admin y el resto sigue permitido", () => {
    const robots = leer("public", "robots.txt");
    expect(robots).toMatch(/^Disallow: \/admin$/m);
    expect(robots).toMatch(/^Allow: \/$/m);
  });

  it("admin.html está marcada noindex y carga solo la entrada del panel", () => {
    const html = leer("admin.html");
    expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"/);
    expect(html).toContain(
      '<script type="module" src="/src/admin/main.jsx"></script>'
    );
  });
});

describe("el sitio público no conoce el panel", () => {
  it("index.html y main.jsx no lo mencionan ni lo importan", () => {
    for (const archivo of [leer("index.html"), leer("src", "main.jsx")]) {
      expect(archivo).not.toMatch(/admin|react-router/i);
    }
  });

  it("ningún código público importa el panel ni el enrutador", () => {
    const publicos = archivos(join(RAIZ, "src")).filter(
      (ruta) =>
        !relative(RAIZ, ruta).split(sep).join("/").startsWith("src/admin/") &&
        !ruta.endsWith("setup.js")
    );
    for (const ruta of publicos) {
      const codigo = sinComentarios(readFileSync(ruta, "utf8"));
      expect(codigo, ruta).not.toMatch(
        /from\s+["'](@\/admin|\.\.?\/admin|react-router)/
      );
    }
  });

  it("vite.config.js declara las dos páginas", () => {
    const config = leer("vite.config.js");
    expect(config).toContain('"./index.html"');
    expect(config).toContain('"./admin.html"');
  });
});

describe("variables de entorno y secretos", () => {
  it("la plantilla documenta VITE_API_URL y avisa de que es pública", () => {
    const plantilla = leer(".env.example");
    expect(plantilla).toMatch(/^VITE_API_URL=/m);
    expect(plantilla).toMatch(/P[ÚU]BLICA/);
  });

  it("ninguna variable VITE_ (que se incrusta en el navegador) lleva nombre de secreto", () => {
    for (const nombre of leer(".env.example").matchAll(
      /^\s*#?\s*(VITE_[A-Z0-9_]+)=/gm
    )) {
      expect(nombre[1]).not.toMatch(
        /SECRET|PASSWORD|PASS|TOKEN|PRIVATE|KEY|JWT|MONGO/
      );
    }
  });

  it("la plantilla de la raíz no contiene secretos del backend", () => {
    const plantilla = leer(".env.example");
    expect(plantilla).not.toMatch(/^\s*JWT_SECRET\s*=/m);
    expect(plantilla).not.toMatch(/^\s*MONGODB_URI\s*=/m);
  });

  it("el frontend no menciona ningún secreto del backend", () => {
    for (const { ruta, codigo } of codigoDelPanel) {
      expect(codigo, ruta).not.toMatch(/JWT_SECRET|MONGODB_URI|passwordHash/);
    }
  });

  it("el código del panel solo lee VITE_API_URL del entorno", () => {
    for (const { ruta, codigo } of codigoDelPanel) {
      const usadas = [...codigo.matchAll(/import\.meta\.env\.(\w+)/g)].map(
        (m) => m[1]
      );
      expect(
        usadas.filter((nombre) => nombre !== "VITE_API_URL"),
        ruta
      ).toEqual([]);
    }
  });

  it("render.yaml genera JWT_SECRET en Render y no lleva su valor", () => {
    const render = leer("render.yaml");
    expect(render).toMatch(/- key: JWT_SECRET\s*\n\s*generateValue: true/);
    expect(render).not.toMatch(/JWT_SECRET\s*\n\s*value:/);
    expect(render).toMatch(/- key: MONGODB_URI\s*\n\s*sync: false/);
  });
});

describe("el código del panel y del cliente HTTP", () => {
  it("no guarda nada en el navegador: ni localStorage, sessionStorage, IndexedDB, cookies ni window.name", () => {
    for (const { ruta, codigo } of codigoDelPanel) {
      expect(codigo, ruta).not.toMatch(
        /localStorage|sessionStorage|indexedDB|document\.cookie|window\.name|caches\.|serviceWorker/
      );
    }
  });

  it("no escribe en la consola", () => {
    for (const { ruta, codigo } of codigoDelPanel) {
      expect(codigo, ruta).not.toMatch(/\bconsole\s*\./);
    }
  });

  it("no inserta HTML ni ejecuta texto como código", () => {
    for (const { ruta, codigo } of codigoDelPanel) {
      expect(codigo, ruta).not.toMatch(
        /dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new\s+Function\b/
      );
    }
  });

  it("todas las peticiones pasan por el cliente HTTP: nadie más usa fetch ni construye la cabecera Authorization", () => {
    for (const { ruta, codigo } of codigoDelPanel) {
      if (ruta === "src/lib/api.js") continue;
      expect(codigo, ruta).not.toMatch(
        /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/
      );
      expect(codigo, ruta).not.toMatch(/Authorization|Bearer/);
    }
  });

  it("el token nunca se pone en una URL ni se mueve fuera de la memoria", () => {
    for (const { ruta, codigo } of codigoDelPanel) {
      expect(codigo, ruta).not.toMatch(
        /[?&](access_)?token=|history\.(push|replace)State\([^)]*token|location\.(href|search|hash)\s*=/i
      );
      expect(codigo, ruta).not.toMatch(/postMessage|BroadcastChannel/);
    }
  });

  it("no navega a direcciones externas desde código (solo enlaces fijos a «/»)", () => {
    for (const { ruta, codigo } of codigoDelPanel) {
      expect(codigo, ruta).not.toMatch(
        /window\.open|location\.assign|location\.replace/
      );
    }
  });
});

describe("dependencias", () => {
  const paquete = json("package.json");

  it("el enrutador es dependencia de ejecución y las herramientas de prueba, de desarrollo", () => {
    expect(paquete.dependencies["react-router-dom"]).toBeTruthy();
    for (const nombre of [
      "vitest",
      "jsdom",
      "@testing-library/react",
      "@testing-library/user-event",
      "@testing-library/dom",
    ]) {
      expect(paquete.devDependencies[nombre], nombre).toBeTruthy();
      expect(paquete.dependencies[nombre], nombre).toBeUndefined();
    }
  });

  it("hay un script `test` que no queda en modo vigilancia (apto para la CI)", () => {
    expect(paquete.scripts.test).toBe("vitest run");
  });
});
