import { requireNativeView } from "expo";
import { forwardRef, useCallback, type Ref } from "react";
import type { ViewProps } from "react-native";
import type {
  LunaTerminalInputKeyEvent,
  LunaTerminalInputViewHandle,
  LunaTerminalInputViewProps,
} from "./terminal-input-view";

export type {
  LunaTerminalInputKeyEvent,
  LunaTerminalInputViewHandle,
  LunaTerminalInputViewProps,
};

interface NativeLunaTerminalInputViewProps extends ViewProps {
  ref?: Ref<LunaTerminalInputViewHandle>;
  onTerminalInput?: (event: { nativeEvent: { data: string } }) => void;
  onTerminalKey?: (event: { nativeEvent: LunaTerminalInputKeyEvent }) => void;
  onFocusChange?: (event: { nativeEvent: { focused: boolean } }) => void;
}

const NativeLunaTerminalInputView = requireNativeView<NativeLunaTerminalInputViewProps>(
  "LunaTerminal",
  "LunaTerminalInputView",
);

export const LunaTerminalInputView = forwardRef<
  LunaTerminalInputViewHandle,
  LunaTerminalInputViewProps
>(function LunaTerminalInputView(
  { onTerminalInput, onTerminalKey, onFocusChange, ...props },
  ref,
) {
  const handleTerminalInput = useCallback(
    (event: { nativeEvent: { data: string } }) => onTerminalInput?.(event.nativeEvent.data),
    [onTerminalInput],
  );
  const handleTerminalKey = useCallback(
    (event: { nativeEvent: LunaTerminalInputKeyEvent }) => onTerminalKey?.(event.nativeEvent),
    [onTerminalKey],
  );
  const handleFocusChange = useCallback(
    (event: { nativeEvent: { focused: boolean } }) => onFocusChange?.(event.nativeEvent.focused),
    [onFocusChange],
  );

  return (
    <NativeLunaTerminalInputView
      {...props}
      ref={ref}
      onTerminalInput={handleTerminalInput}
      onTerminalKey={handleTerminalKey}
      onFocusChange={handleFocusChange}
    />
  );
});
