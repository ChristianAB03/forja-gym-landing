import { ConfigError, loadMongoUri } from "../../src/config/env.js";
import { connectDatabase, disconnectDatabase } from "../../src/config/database.js";
import { Admin } from "../../src/models/index.js";
import { createAdminRepository } from "../../src/repositories/admin.repository.js";
import { createAdminService } from "../../src/services/admin.service.js";
import { AppError } from "../../src/utils/AppError.js";
import { describeDatabaseError } from "../../src/utils/describeDatabaseError.js";
import { evaluarPasswordNueva } from "../../src/validators/auth.validator.js";
import {
  MENSAJE_EMAIL_INVALIDO,
  MENSAJE_NOMBRE_INVALIDO,
  esEmailValido,
  esNombrePersonaValido,
  limpiarEspacios,
  normalizarEmail,
} from "../../src/validators/common.js";
import {
  NoTerminalError,
  PromptCancelled,
  createPrompter,
  esTerminalInteractiva,
} from "./prompt.js";

const INTENTOS_POR_DATO = 3;

/** Conexión real a MongoDB. Se inyecta otra en las pruebas. */
const baseDeDatosReal = {
  connect: (uri) => connectDatabase(uri),
  // Garantiza que el índice ÚNICO del correo exista antes de crear nada.
  prepare: () => Admin.init(),
  disconnect: () => disconnectDatabase(),
};

function serviciosReales() {
  const adminRepository = createAdminRepository();
  return { adminRepository, adminService: createAdminService({ adminRepository }) };
}

/** Solo servidor y base de datos de la URI: nunca el usuario ni la contraseña. */
export function describirDestino(uri) {
  try {
    const url = new URL(uri);
    const base = decodeURIComponent(url.pathname.replace(/^\//, ""));
    return `${url.hostname || "(sin host)"} / base de datos «${base || "sin nombre (test)"}»`;
  } catch {
    return "(no se pudo determinar)";
  }
}

/**
 * Procedimiento MANUAL para crear un administrador. Devuelve el código de salida.
 *
 *  - Solo lo ejecuta una persona, desde una terminal interactiva: `npm run admin:create`.
 *    Nada del servidor lo importa ni lo llama; no se ejecuta al arrancar.
 *  - La contraseña se teclea sin que se vea y nunca se acepta por argumentos,
 *    variables de entorno ni redirecciones. No se escribe en ningún archivo,
 *    no se imprime y no se registra; en la base de datos solo queda su hash bcrypt.
 *  - Nunca modifica una cuenta existente: con un correo ya registrado termina sin tocar nada.
 *  - No imprime el hash. Solo necesita MONGODB_URI (de backend/.env, que no está en Git).
 *
 * Todo lo externo se puede inyectar para probarlo sin terminal ni MongoDB reales.
 */
export async function runCreateAdmin({
  input = process.stdin,
  output = process.stdout,
  errorOutput = process.stderr,
  env = process.env,
  database = baseDeDatosReal,
  crearServicios = serviciosReales,
} = {}) {
  const decir = (texto = "") => output.write(`${texto}\n`);
  const fallar = (texto) => errorOutput.write(`\n${texto}\n`);

  if (!esTerminalInteractiva(input)) {
    fallar(new NoTerminalError().message);
    return 1;
  }

  let uri;
  try {
    uri = loadMongoUri(env);
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    fallar(err.message);
    return 1;
  }

  decir("Forja Gym · crear un administrador");
  decir(`Destino: ${describirDestino(uri)}`);
  decir(
    "La contraseña no se muestra al escribirla ni se guarda en ningún archivo."
  );
  decir("(Ctrl+C cancela sin crear nada.)");
  decir();

  try {
    await database.connect(uri);
  } catch (err) {
    fallar(`No se pudo conectar con MongoDB. ${describeDatabaseError(err)}`);
    return 1;
  }

  let prompter;
  try {
    await database.prepare();
    const { adminRepository, adminService } = crearServicios();
    prompter = createPrompter({ input, output });

    const nombre = await pedir(prompter, {
      pregunta: "Nombre completo: ",
      limpiar: limpiarEspacios,
      validar: (valor) => esNombrePersonaValido(valor) || MENSAJE_NOMBRE_INVALIDO,
      decir,
    });

    const email = await pedir(prompter, {
      pregunta: "Correo electrónico (será el usuario): ",
      limpiar: normalizarEmail,
      validar: (valor) => esEmailValido(valor) || MENSAJE_EMAIL_INVALIDO,
      decir,
    });

    // Se avisa YA, antes de pedir una contraseña que no se va a usar.
    if (await adminRepository.existsByEmail(email)) {
      fallar("Ya existe un administrador con ese correo. No se modificó nada.");
      return 1;
    }

    const password = await pedirPassword(prompter, { nombre, email, decir });

    const creado = await adminService.createAdmin({ nombre, email, password });

    decir();
    decir("✔ Administrador creado.");
    decir(`  Nombre: ${creado.nombre}`);
    decir(`  Correo: ${creado.email}`);
    decir(`  Rol:    ${creado.rol}`);
    decir(`  ID:     ${creado.id}`);
    decir();
    decir(
      "Ya puede iniciar sesión en /admin/login con ese correo y la contraseña elegida."
    );
    return 0;
  } catch (err) {
    if (err instanceof PromptCancelled) {
      fallar("Operación cancelada. No se creó ningún administrador.");
    } else if (err instanceof NoTerminalError) {
      fallar(err.message);
    } else if (err instanceof AppError) {
      const detalles = (err.details ?? []).map(
        (d) => `  - ${d.campo}: ${d.mensaje}`
      );
      fallar(
        [`No se creó el administrador: ${err.message}`, ...detalles].join("\n")
      );
    } else {
      fallar(`No se creó el administrador. ${describeDatabaseError(err)}`);
    }
    return 1;
  } finally {
    prompter?.close();
    await database.disconnect().catch(() => {});
  }
}

/** Pregunta un dato visible hasta que sea válido (máximo 3 intentos). */
async function pedir(prompter, { pregunta, limpiar, validar, decir }) {
  for (let intento = 1; intento <= INTENTOS_POR_DATO; intento++) {
    const valor = limpiar(await prompter.ask(pregunta));
    const resultado = validar(valor);
    if (resultado === true) return valor;
    decir(`  ✖ ${resultado}`);
  }
  throw new AppError(422, "Demasiados intentos con datos no válidos.", {
    code: "VALIDATION_ERROR",
  });
}

/**
 * Pide la contraseña dos veces, oculta, y la comprueba contra la política antes
 * de seguir. La política vuelve a aplicarse dentro del servicio: esto solo evita
 * que quien escribe una contraseña débil tenga que repetir también el nombre y el correo.
 */
async function pedirPassword(prompter, { nombre, email, decir }) {
  decir();
  decir(
    "Requisitos: 12 caracteres o más y como máximo 72 bytes (la «ñ» y las tildes"
  );
  decir("ocupan 2). Una frase larga es mejor que una palabra con símbolos.");

  for (let intento = 1; intento <= INTENTOS_POR_DATO; intento++) {
    const password = await prompter.ask("Contraseña: ", { hidden: true });
    const problemas = evaluarPasswordNueva(password, { email, nombre });
    if (problemas.length > 0) {
      for (const problema of problemas) decir(`  ✖ ${problema}`);
      continue;
    }

    const repetida = await prompter.ask("Repite la contraseña: ", { hidden: true });
    if (repetida === password) return password;
    decir("  ✖ Las dos contraseñas no coinciden. Inténtalo de nuevo.");
  }
  throw new AppError(422, "Demasiados intentos con la contraseña.", {
    code: "VALIDATION_ERROR",
  });
}
