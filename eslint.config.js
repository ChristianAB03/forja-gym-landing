import js from "@eslint/js";
import globals from "globals";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import prettier from "eslint-config-prettier";

export default [
  { ignores: ["dist/**", "node_modules/**", "coverage/**"] },

  js.configs.recommended,

  {
    files: ["**/*.{js,jsx}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.browser, ...globals.es2021 },
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    settings: {
      // Evita que eslint-plugin-react avise por no detectar la versión.
      react: { version: "detect" },
    },
    plugins: {
      react,
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...react.configs.flat.recommended.rules,
      ...react.configs.flat["jsx-runtime"].rules,
      ...reactHooks.configs.recommended.rules,

      // Vite + React Fast Refresh: cada módulo debe exportar solo componentes
      // para que el refresco en caliente conserve el estado.
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],

      // No usamos PropTypes; el proyecto es JS plano y el contrato de props
      // se documenta en los comentarios de cada componente.
      "react/prop-types": "off",
    },
  },

  // Archivos de configuración: se ejecutan en Node, no en el navegador.
  {
    files: ["*.config.js", "eslint.config.js"],
    languageOptions: { globals: { ...globals.node } },
  },

  // Debe ir el último: desactiva las reglas que chocan con Prettier.
  prettier,
];
