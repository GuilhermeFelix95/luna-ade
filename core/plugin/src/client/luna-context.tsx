import type { PluginLunaApi } from "./reference-api.js";
import { createContext, useContext, type ReactNode } from "react";

const LunaApiContext = createContext<PluginLunaApi | null>(null);

export function useLunaContextValue(): PluginLunaApi | null {
  return useContext(LunaApiContext);
}

export function LunaApiProvider({
  children,
  luna,
}: {
  children: ReactNode;
  luna: PluginLunaApi;
}) {
  return <LunaApiContext.Provider value={luna}>{children}</LunaApiContext.Provider>;
}

export function useLuna(): PluginLunaApi {
  const luna = useLunaContextValue();
  if (!luna) throw new Error("useLuna must run inside a contributed plugin surface");
  return luna;
}
