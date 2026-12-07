import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { registerConfirmDialogPresenter, type ConfirmDialogInput } from "@/utils/confirm-dialog";

interface PendingConfirmRequest {
  input: ConfirmDialogInput;
  resolve: (confirmed: boolean) => void;
}

/**
 * Renders in-app confirmation modals for `confirmDialog(...)` on web and desktop,
 * replacing native OS/browser dialogs with Luna's themed modal sheet.
 */
export function ConfirmDialogHost() {
  const { t } = useTranslation();
  const [queue, setQueue] = useState<PendingConfirmRequest[]>([]);
  const queueRef = useRef<PendingConfirmRequest[]>([]);
  queueRef.current = queue;

  const activeRequest = queue[0] ?? null;

  useEffect(() => {
    const unregister = registerConfirmDialogPresenter((input) => {
      return new Promise<boolean>((resolve) => {
        setQueue((prev) => [...prev, { input, resolve }]);
      });
    });

    return () => {
      unregister();
      for (const pending of queueRef.current) {
        pending.resolve(false);
      }
    };
  }, []);

  const settleCurrent = useCallback((confirmed: boolean) => {
    setQueue((prev) => {
      const [current, ...rest] = prev;
      if (current) {
        queueMicrotask(() => current.resolve(confirmed));
      }
      return rest;
    });
  }, []);

  const handleCancel = useCallback(() => {
    settleCurrent(false);
  }, [settleCurrent]);

  const handleConfirm = useCallback(() => {
    settleCurrent(true);
  }, [settleCurrent]);

  const sheetHeader = useMemo<SheetHeader | undefined>(() => {
    if (!activeRequest) return undefined;
    return {
      title: activeRequest.input.title,
      titleTestID: "confirm-dialog-title",
    };
  }, [activeRequest]);

  return (
    <AdaptiveModalSheet
      visible={activeRequest !== null}
      onClose={handleCancel}
      header={sheetHeader}
      testID="confirm-dialog-modal"
    >
      {activeRequest ? (
        <View style={styles.body}>
          <Text style={styles.message} testID="confirm-dialog-message">
            {activeRequest.input.message}
          </Text>
          <View style={styles.actions}>
            <Button
              variant="secondary"
              style={styles.actionButton}
              onPress={handleCancel}
              testID="confirm-dialog-cancel"
            >
              {activeRequest.input.cancelLabel ?? t("common.actions.cancel")}
            </Button>
            <Button
              variant={activeRequest.input.destructive ? "destructive" : "default"}
              style={styles.actionButton}
              onPress={handleConfirm}
              testID="confirm-dialog-confirm"
            >
              {activeRequest.input.confirmLabel ?? t("common.actions.confirm")}
            </Button>
          </View>
        </View>
      ) : null}
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: {
    gap: theme.spacing[4],
    paddingBottom: theme.spacing[2],
  },
  message: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: 20,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  actionButton: {
    flex: 1,
  },
}));
