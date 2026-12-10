import { memo, useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import { addDraftRole, extractRoleDraft } from "./role-draft";
import { loadCustomOrchestratorRoles, saveCustomOrchestratorRoles } from "./storage";

type Outcome = { kind: "saved" } | { kind: "discarded" } | { kind: "error"; message: string };

function closingNote(outcome: Outcome | null): string | null {
  if (outcome?.kind === "saved") {
    return "Papel salvo. Ele já aparece na lista de papéis do Orquestrador.";
  }
  return outcome?.kind === "discarded" ? "Rascunho descartado." : null;
}

/** Shows the role an agent drafted with /luna-orquestrador. Nothing is saved until the user confirms. */
export const RoleDraftCard = memo(function RoleDraftCard({ text }: { text: string }) {
  const draft = useMemo(() => extractRoleDraft(text), [text]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const handleSave = useCallback(async () => {
    if (!draft) return;
    const result = addDraftRole(draft, await loadCustomOrchestratorRoles());
    if (!result.ok) {
      setOutcome({ kind: "error", message: result.reason });
      return;
    }
    await saveCustomOrchestratorRoles(result.roles);
    setOutcome({ kind: "saved" });
  }, [draft]);
  const handleDiscard = useCallback(() => setOutcome({ kind: "discarded" }), []);

  if (!draft) return null;
  return (
    <View style={styles.card} testID="role-draft-card">
      <Text style={styles.kicker}>Rascunho de papel</Text>
      <Text style={styles.name}>
        {draft.name} <Text style={styles.tag}>{draft.tag}</Text>
      </Text>
      <Text style={styles.body}>{draft.description}</Text>
      <Text style={styles.meta}>
        Esforço {draft.effort} · modelo {draft.tier}
      </Text>
      <Text style={styles.prompt}>{draft.prompt}</Text>
      {closingNote(outcome) ? (
        <Text style={styles.meta}>{closingNote(outcome)}</Text>
      ) : (
        <View style={styles.actions}>
          <PressHighlight onPress={handleSave} accessibilityRole="button">
            <Text style={styles.primary}>Salvar papel</Text>
          </PressHighlight>
          <PressHighlight onPress={handleDiscard} accessibilityRole="button">
            <Text style={styles.secondary}>Descartar</Text>
          </PressHighlight>
        </View>
      )}
      {outcome?.kind === "error" ? <Text style={styles.error}>{outcome.message}</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  kicker: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  name: { fontSize: theme.fontSize.base, fontWeight: "600", color: theme.colors.foreground },
  tag: { fontSize: theme.fontSize.sm, fontWeight: "400", color: theme.colors.foregroundMuted },
  body: { fontSize: theme.fontSize.sm, color: theme.colors.foreground },
  meta: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  prompt: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  actions: { flexDirection: "row", gap: theme.spacing[4] },
  primary: { fontSize: theme.fontSize.sm, fontWeight: "600", color: theme.colors.foreground },
  secondary: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  error: { fontSize: theme.fontSize.sm, color: theme.colors.destructive },
}));
