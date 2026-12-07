import { forwardRef, type Ref } from "react";
import type { ViewProps } from "react-native";

export interface LunaTerminalInputViewHandle {
  focusInput: () => Promise<void>;
  showKeyboard: () => Promise<void>;
  blurInput: () => Promise<void>;
}

export interface LunaTerminalInputKeyEvent {
  key: string;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
}

export interface LunaTerminalInputViewProps extends ViewProps {
  onTerminalInput?: (data: string) => void;
  onTerminalKey?: (event: LunaTerminalInputKeyEvent) => void;
  onFocusChange?: (focused: boolean) => void;
}

export const LunaTerminalInputView = forwardRef<
  LunaTerminalInputViewHandle,
  LunaTerminalInputViewProps
>(function LunaTerminalInputView(
  _props: LunaTerminalInputViewProps,
  _ref: Ref<LunaTerminalInputViewHandle>,
) {
  return null;
});
