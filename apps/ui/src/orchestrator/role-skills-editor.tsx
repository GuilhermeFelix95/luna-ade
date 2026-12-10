import { memo, useCallback, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { AdaptiveTextInput } from "@/components/adaptive-modal-sheet";
import type { OrchestratorRoleSkill } from "./model";
import { addRoleSkill, removeRoleSkill } from "./role-skill-list";

interface RoleSkillsEditorProps {
  roleName: string;
  skills: readonly OrchestratorRoleSkill[];
  onChange: (skills: OrchestratorRoleSkill[]) => void;
}

function SkillChip({
  skill,
  onRemove,
}: {
  skill: OrchestratorRoleSkill;
  onRemove: (name: string) => void;
}) {
  const handleRemove = useCallback(() => onRemove(skill.name), [onRemove, skill.name]);
  return (
    <View style={styles.chip}>
      <Text style={styles.chipText} numberOfLines={1}>
        {skill.name}
      </Text>
      <Button variant="ghost" size="sm" onPress={handleRemove}>
        Remover
      </Button>
    </View>
  );
}

/** The skills only this role's worker receives. Adding one never touches the other roles. */
export const RoleSkillsEditor = memo(function RoleSkillsEditor({
  roleName,
  skills,
  onChange,
}: RoleSkillsEditorProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const draft = useRef({ name: "", instructions: "" });

  const handleToggle = useCallback(() => setOpen((prev) => !prev), []);
  const handleName = useCallback((text: string) => {
    draft.current.name = text;
  }, []);
  const handleInstructions = useCallback((text: string) => {
    draft.current.instructions = text;
  }, []);
  const handleAdd = useCallback(() => {
    const result = addRoleSkill(skills, draft.current);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onChange(result.skills);
    draft.current = { name: "", instructions: "" };
    setError(null);
    setFormKey((key) => key + 1);
  }, [onChange, skills]);
  const handleRemove = useCallback(
    (name: string) => onChange(removeRoleSkill(skills, name)),
    [onChange, skills],
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>
          Skills de {roleName}
          {skills.length > 0 ? ` · ${skills.length}` : ""}
        </Text>
        <Button variant="ghost" size="sm" onPress={handleToggle}>
          {open ? "Fechar" : "+ Skill"}
        </Button>
      </View>
      {skills.length > 0 ? (
        <View style={styles.chips}>
          {skills.map((skill) => (
            <SkillChip key={skill.name} skill={skill} onRemove={handleRemove} />
          ))}
        </View>
      ) : null}
      {open ? (
        <View key={formKey} style={styles.form}>
          <Text style={styles.hint}>
            Só o worker deste papel recebe estas instruções, dentro do próprio prompt.
          </Text>
          <AdaptiveTextInput
            initialValue=""
            onChangeText={handleName}
            placeholder="Nome da skill"
            style={styles.input}
          />
          <AdaptiveTextInput
            initialValue=""
            onChangeText={handleInstructions}
            placeholder="Instruções da skill (cole o conteúdo do SKILL.md)"
            multiline
            numberOfLines={4}
            style={[styles.input, styles.instructions]}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button variant="secondary" size="sm" onPress={handleAdd}>
            Adicionar skill
          </Button>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[2] },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  title: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    flexShrink: 1,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[1.5] },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.full,
    paddingLeft: theme.spacing[3],
  },
  chipText: { fontSize: theme.fontSize.sm, color: theme.colors.foreground, maxWidth: 160 },
  form: { gap: theme.spacing[2] },
  hint: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  input: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    fontSize: theme.fontSize.sm,
  },
  instructions: { minHeight: 80, textAlignVertical: "top" },
  error: { fontSize: theme.fontSize.sm, color: theme.colors.destructive },
}));
