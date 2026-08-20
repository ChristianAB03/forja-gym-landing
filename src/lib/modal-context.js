import { createContext, useContext } from "react";

/**
 * Contexto de los modales, separado del componente a propósito.
 *
 * Si el contexto y el hook vivieran junto a `ModalProvider`, ese módulo
 * exportaría a la vez componentes y no-componentes, y React Fast Refresh
 * dejaría de conservar el estado al editarlo en desarrollo.
 */
export const ModalCtx = createContext({
  active: null,
  hasOpened: false,
  open: () => {},
  close: () => {},
});

export const useModal = () => useContext(ModalCtx);
