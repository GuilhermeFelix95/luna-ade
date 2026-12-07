import { PluginTranslationProvider, usePluginTranslationRuntime } from "./translations.js";
import { useCallback, type ReactNode } from "react";
import {
  PluginComposerProvider,
  PluginComposersProvider,
  usePluginComposerValue,
  usePluginComposersSource,
} from "./composer.js";
import { PluginClientStateProvider, usePluginClientStateSource } from "./client-state.js";
import { PluginNewWorkspaceProvider, usePluginNewWorkspaceValue } from "./new-workspace.js";
import { LunaApiProvider, useLunaContextValue } from "./luna-context.js";
import { PluginRpcProvider, usePluginRpcContextValue } from "./rpc-context.js";
import {
  PluginWorkspaceLayoutProvider,
  usePluginWorkspaceLayoutSource,
} from "./workspace-layout.js";

export type PluginRuntimeContextBridge = (children: ReactNode) => ReactNode;

/** Rebuilds plugin runtime contexts inside React Native portal hosts. */
export function usePluginRuntimeContextBridge(): PluginRuntimeContextBridge {
  const translations = usePluginTranslationRuntime();
  const luna = useLunaContextValue();
  const rpc = usePluginRpcContextValue();
  const state = usePluginClientStateSource();
  const composer = usePluginComposerValue();
  const composers = usePluginComposersSource();
  const newWorkspace = usePluginNewWorkspaceValue();
  const workspaceLayouts = usePluginWorkspaceLayoutSource();

  if (!luna || !rpc) {
    throw new Error("Plugin UI must run inside a contributed plugin surface");
  }

  return useCallback(
    (children: ReactNode) => {
      const withState = state ? (
        <PluginClientStateProvider source={state}>{children}</PluginClientStateProvider>
      ) : (
        children
      );
      const withComposers = composers ? (
        <PluginComposersProvider source={composers}>{withState}</PluginComposersProvider>
      ) : (
        withState
      );
      const withNewWorkspace = newWorkspace ? (
        <PluginNewWorkspaceProvider newWorkspace={newWorkspace}>
          {withComposers}
        </PluginNewWorkspaceProvider>
      ) : (
        withComposers
      );
      const withWorkspaceLayouts = workspaceLayouts ? (
        <PluginWorkspaceLayoutProvider source={workspaceLayouts}>
          {withNewWorkspace}
        </PluginWorkspaceLayoutProvider>
      ) : (
        withNewWorkspace
      );
      const content = composer ? (
        <PluginComposerProvider composer={composer}>{withWorkspaceLayouts}</PluginComposerProvider>
      ) : (
        withWorkspaceLayouts
      );
      return (
        <LunaApiProvider luna={luna}>
          <PluginRpcProvider invoke={rpc.invoke} subscribe={rpc.subscribe}>
            <PluginTranslationProvider runtime={translations}>{content}</PluginTranslationProvider>
          </PluginRpcProvider>
        </LunaApiProvider>
      );
    },
    [composer, composers, newWorkspace, luna, rpc, state, translations, workspaceLayouts],
  );
}
