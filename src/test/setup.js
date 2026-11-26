import { cleanup } from "@testing-library/react";
import { afterEach, expect } from "vitest";

afterEach(() => {
  cleanup();

  // Invariante de TODAS las pruebas: ningún código guarda nada en el navegador.
  // La sesión del administrador vive solo en memoria, así que localStorage,
  // sessionStorage y las cookies tienen que seguir vacíos tras cualquier prueba.
  expect(window.localStorage.length, "localStorage no está vacío").toBe(0);
  expect(window.sessionStorage.length, "sessionStorage no está vacío").toBe(0);
  expect(document.cookie, "hay cookies").toBe("");
});
