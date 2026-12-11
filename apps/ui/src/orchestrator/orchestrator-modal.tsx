import React, { memo, useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  AdaptiveModalSheet,
  AdaptiveTextInput,
  type SheetHeader,
} from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { CheckboxRow } from "@/components/ui/checkbox";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import {
  SelectField,
  type SelectFieldDisplay,
  type SelectFieldOption,
} from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { RoleSkillsEditor } from "./role-skills-editor";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import {
  buildBuiltInOrchestratorPresets,
  buildDefaultOrchestratorConfig,
  getActiveOrchestratorRoles,
  getAllRoleMetas,
  pickPreferredModelForProvider,
  resolveAvailableCliProviders,
  type CliProviderOption,
  type OrchestratorConfig,
  type OrchestratorEffort,
  type OrchestratorPreset,
  type OrchestratorReviewCycles,
  type OrchestratorRoleConfig,
  type OrchestratorRoleMeta,
  type OrchestratorRoleSkill,
} from "./model";
import {
  loadCustomOrchestratorPresets,
  loadCustomOrchestratorRoles,
  loadSelectedOrchestratorPreset,
  saveCustomOrchestratorPresets,
  saveCustomOrchestratorRoles,
  saveSelectedOrchestratorPreset,
} from "./storage";

export interface OrchestratorLaunchPayload {
  config: OrchestratorConfig;
  customRoles: OrchestratorRoleMeta[];
  initialPrompt: string;
}

export interface OrchestratorModalProps {
  visible: boolean;
  mode?: "create" | "edit";
  initialConfig?: OrchestratorConfig | null;
  serverId: string;
  cwd: string | null;
  onClose: () => void;
  onStart: (payload: OrchestratorLaunchPayload) => Promise<void> | void;
}

const EFFORT_OPTIONS: SegmentedControlOption<OrchestratorEffort>[] = [
  { value: "low", label: "Baixo" },
  { value: "medium", label: "Médio" },
  { value: "high", label: "Alto" },
];

const CYCLE_OPTIONS: SegmentedControlOption<string>[] = [
  { value: "1", label: "1x" },
  { value: "2", label: "2x" },
  { value: "3", label: "3x" },
];

function cloneConfig(config: OrchestratorConfig): OrchestratorConfig {
  return JSON.parse(JSON.stringify(config)) as OrchestratorConfig;
}

function findPreset(
  presets: readonly OrchestratorPreset[],
  id: string,
): OrchestratorPreset | undefined {
  return presets.find((preset) => preset.id === id);
}

function resolveProviderGroup(
  providers: readonly CliProviderOption[],
  providerId: string,
): CliProviderOption | null {
  if (providers.length === 0) return null;
  return providers.find((p) => p.provider === providerId) ?? providers[0];
}

function toProviderSelectOptions(
  providers: readonly CliProviderOption[],
): SelectFieldOption<string>[] {
  return providers.map((p) => ({
    id: p.provider,
    value: p.provider,
    label: p.label,
    description: `${p.models.length} modelo${p.models.length === 1 ? "" : "s"}`,
  }));
}

function toProviderModelOptions(group: CliProviderOption | null): SelectFieldOption<string>[] {
  if (!group) return [];
  return group.models.map((m) => ({
    id: m.key,
    value: m.modelId ?? "",
    label: m.modelLabel,
    description: m.modelId ?? undefined,
  }));
}

function resolveSelectedModelForGroup(
  group: CliProviderOption | null,
  modelId: string | null,
): { value: string | null; display: SelectFieldDisplay | null } {
  if (!group || group.models.length === 0) {
    return { value: null, display: null };
  }
  const found = group.models.find((m) => (m.modelId ?? "") === (modelId ?? "")) ?? group.models[0];
  return {
    value: found.modelId ?? "",
    display: { label: found.modelLabel },
  };
}

interface OrchestratorRoleRowProps {
  meta: OrchestratorRoleMeta;
  role: OrchestratorRoleConfig;
  hasBorder: boolean;
  cliProviders: readonly CliProviderOption[];
  providerSelectOptions: SelectFieldOption<string>[];
  onToggle: (roleId: string, enabled: boolean) => void;
  onChangeProvider: (roleId: string, provider: string) => void;
  onChangeModel: (roleId: string, modelId: string) => void;
  onChangeEffort: (roleId: string, effort: OrchestratorEffort) => void;
  onChangePrompt: (roleId: string, prompt: string) => void;
  onChangeSkills: (roleId: string, skills: OrchestratorRoleSkill[]) => void;
}

const OrchestratorRoleRow = memo(function OrchestratorRoleRow({
  meta,
  role,
  hasBorder,
  cliProviders,
  providerSelectOptions,
  onToggle,
  onChangeProvider,
  onChangeModel,
  onChangeEffort,
  onChangePrompt,
  onChangeSkills,
}: OrchestratorRoleRowProps) {
  const [promptOpen, setPromptOpen] = useState(() => Boolean(role.customPrompt?.trim()));
  const providerGroup = useMemo(
    () => resolveProviderGroup(cliProviders, role.provider),
    [cliProviders, role.provider],
  );
  const providerDisplay = useMemo<SelectFieldDisplay | null>(
    () => (providerGroup ? { label: providerGroup.label } : null),
    [providerGroup],
  );
  const modelOptions = useMemo(() => toProviderModelOptions(providerGroup), [providerGroup]);
  const resolvedModel = useMemo(
    () => resolveSelectedModelForGroup(providerGroup, role.modelId),
    [providerGroup, role.modelId],
  );

  const handleToggle = useCallback((next: boolean) => onToggle(meta.id, next), [meta.id, onToggle]);
  const handleProviderChange = useCallback(
    (provider: string) => onChangeProvider(meta.id, provider),
    [meta.id, onChangeProvider],
  );
  const handleModelChange = useCallback(
    (modelId: string) => onChangeModel(meta.id, modelId),
    [meta.id, onChangeModel],
  );
  const handleEffortChange = useCallback(
    (effort: OrchestratorEffort) => onChangeEffort(meta.id, effort),
    [meta.id, onChangeEffort],
  );
  const handlePromptChange = useCallback(
    (text: string) => onChangePrompt(meta.id, text),
    [meta.id, onChangePrompt],
  );
  const handleTogglePrompt = useCallback(() => setPromptOpen((prev) => !prev), []);
  const handleSkillsChange = useCallback(
    (skills: OrchestratorRoleSkill[]) => onChangeSkills(meta.id, skills),
    [meta.id, onChangeSkills],
  );

  const rowStyle = useMemo(
    () => [
      styles.roleRow,
      hasBorder ? styles.roleRowBorder : null,
      !role.enabled ? styles.roleRowDisabled : null,
    ],
    [hasBorder, role.enabled],
  );

  return (
    <View style={rowStyle}>
      <View style={styles.roleTop}>
        <View style={styles.roleSwitchWrap}>
          <Switch
            value={role.enabled}
            onValueChange={handleToggle}
            accessibilityLabel={`Ativar ${meta.name}`}
            testID={`orchestrator-role-toggle-${meta.id}`}
          />
        </View>
        <View style={styles.roleMeta}>
          <View style={styles.roleNameRow}>
            <Text style={styles.roleName}>{meta.name}</Text>
            <View style={styles.roleTag}>
              <Text style={styles.roleTagText}>{meta.tag}</Text>
            </View>
          </View>
          <Text style={styles.roleDesc} numberOfLines={1}>
            {meta.description}
          </Text>
        </View>
      </View>
      {role.enabled ? (
        <View style={styles.roleControlsWrap}>
          <View style={styles.roleControls}>
            <View style={styles.cliSelectWrap}>
              <SelectField
                label="CLI"
                value={providerGroup?.provider ?? null}
                selectedDisplay={providerDisplay}
                options={providerSelectOptions}
                onChange={handleProviderChange}
                placeholder="CLI"
                emptyText="Nenhuma CLI disponível"
                size="sm"
              />
            </View>
            <View style={styles.roleModelSelect}>
              <SelectField
                label="Modelo"
                value={resolvedModel.value}
                selectedDisplay={resolvedModel.display}
                options={modelOptions}
                onChange={handleModelChange}
                placeholder="Modelo"
                emptyText="Nenhum modelo"
                searchable={modelOptions.length > 6}
                size="sm"
              />
            </View>
            <View style={styles.effortWrap}>
              <Text style={styles.effortLabel}>Esforço</Text>
              <SegmentedControl
                options={EFFORT_OPTIONS}
                value={role.effort}
                onValueChange={handleEffortChange}
                size="sm"
              />
            </View>
            <Button variant="ghost" size="sm" onPress={handleTogglePrompt}>
              {promptOpen ? "Ocultar prompt" : "+ Prompt"}
            </Button>
          </View>
          {promptOpen ? (
            <AdaptiveTextInput
              initialValue={role.customPrompt ?? ""}
              onChangeText={handlePromptChange}
              placeholder={`Instrução extra para ${meta.name} (opcional)...`}
              multiline
              numberOfLines={2}
              style={styles.rolePromptInput}
            />
          ) : null}
          <RoleSkillsEditor
            roleName={meta.name}
            skills={role.skills ?? []}
            onChange={handleSkillsChange}
          />
        </View>
      ) : null}
    </View>
  );
});

export function OrchestratorModal({
  visible,
  mode = "create",
  initialConfig,
  serverId,
  cwd,
  onClose,
  onStart,
}: OrchestratorModalProps): ReactElement | null {
  const { entries, isLoading: isProvidersLoading } = useProvidersSnapshot(serverId, {
    enabled: visible,
    cwd,
  });

  const cliProviders = useMemo(() => resolveAvailableCliProviders(entries), [entries]);
  const providerSelectOptions = useMemo(
    () => toProviderSelectOptions(cliProviders),
    [cliProviders],
  );

  const [customRoles, setCustomRoles] = useState<OrchestratorRoleMeta[]>([]);
  const [customPresets, setCustomPresets] = useState<OrchestratorPreset[]>([]);
  const [presetsLoading, setPresetsLoading] = useState(true);
  const [selectedPresetId, setSelectedPresetId] = useState<string>("builtin:padrao");
  const [config, setConfig] = useState<OrchestratorConfig>(() =>
    initialConfig ? cloneConfig(initialConfig) : buildDefaultOrchestratorConfig(entries),
  );
  const [initialPrompt, setInitialPrompt] = useState("");
  const [roleSearch, setRoleSearch] = useState("");
  const [coordPromptOpen, setCoordPromptOpen] = useState(false);

  const [isSavingPreset, setIsSavingPreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");

  const [isAddingRole, setIsAddingRole] = useState(false);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleTag, setNewRoleTag] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setPresetsLoading(true);
    setErrorMessage(null);
    setIsSavingPreset(false);
    setNewPresetName("");
    setIsAddingRole(false);
    setNewRoleName("");
    setNewRoleTag("");
    setNewRoleDesc("");
    setRoleSearch("");
    let cancelled = false;
    void loadCustomOrchestratorRoles().then((loadedRoles) => {
      if (cancelled) return undefined;
      setCustomRoles(loadedRoles);
      const fallback = buildDefaultOrchestratorConfig(entries, loadedRoles);
      if (mode === "edit" && initialConfig) {
        const cloned = cloneConfig(initialConfig);
        for (const r of loadedRoles) {
          if (!cloned.roles[r.id]) {
            cloned.roles[r.id] = fallback.roles[r.id];
          }
        }
        setConfig(cloned);
        setCoordPromptOpen(Boolean(cloned.coordinator.customPrompt?.trim()));
      } else {
        setConfig(fallback);
        setSelectedPresetId("builtin:padrao");
        setCoordPromptOpen(false);
      }
      return Promise.all([
        loadCustomOrchestratorPresets(fallback),
        loadSelectedOrchestratorPreset(),
      ]).then(([loadedPresets, selectedId]) => {
        if (cancelled) return undefined;
        setCustomPresets(loadedPresets);
        setPresetsLoading(false);
        if (mode !== "edit" && selectedId) {
          const preset = findPreset(
            [...buildBuiltInOrchestratorPresets(entries, loadedRoles), ...loadedPresets],
            selectedId,
          );
          if (preset) {
            setSelectedPresetId(preset.id);
            setConfig(cloneConfig(preset.config));
          }
        }
        return undefined;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [visible, entries, mode, initialConfig]);

  const builtInPresets = useMemo(
    () => buildBuiltInOrchestratorPresets(entries, customRoles),
    [entries, customRoles],
  );

  const allPresets = useMemo(
    () => [...builtInPresets, ...customPresets],
    [builtInPresets, customPresets],
  );

  const presetOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      allPresets.map((preset) => ({
        id: preset.id,
        value: preset.id,
        label: preset.name,
        description: preset.description ?? (preset.builtIn ? "Preset padrão" : "Preset salvo"),
      })),
    [allPresets],
  );

  const activePreset = useMemo(
    () => allPresets.find((p) => p.id === selectedPresetId) ?? allPresets[0],
    [allPresets, selectedPresetId],
  );
  const activePresetDisplay = useMemo<SelectFieldDisplay | null>(
    () => (activePreset ? { label: activePreset.name } : null),
    [activePreset],
  );

  const allRoleMetas = useMemo(() => getAllRoleMetas(customRoles), [customRoles]);
  const filteredRoleMetas = useMemo(() => {
    const query = roleSearch.trim().toLowerCase();
    if (!query) return allRoleMetas;
    return allRoleMetas.filter(
      (meta) =>
        meta.name.toLowerCase().includes(query) ||
        meta.tag.toLowerCase().includes(query) ||
        meta.description.toLowerCase().includes(query),
    );
  }, [allRoleMetas, roleSearch]);

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      const found = allPresets.find((p) => p.id === presetId);
      if (!found) return;
      setSelectedPresetId(presetId);
      setConfig(cloneConfig(found.config));
      void saveSelectedOrchestratorPreset(presetId).catch(() => {
        setErrorMessage("Não foi possível salvar a seleção do preset.");
      });
    },
    [allPresets],
  );

  const handleSavePreset = useCallback(async () => {
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    const created: OrchestratorPreset = {
      id: `custom:${Date.now()}`,
      name: trimmed,
      description: `${getActiveOrchestratorRoles(config, customRoles).length} papéis ativos`,
      builtIn: false,
      config: cloneConfig(config),
    };
    const next = [...customPresets, created];
    setCustomPresets(next);
    setSelectedPresetId(created.id);
    setNewPresetName("");
    setIsSavingPreset(false);
    await saveCustomOrchestratorPresets(next);
    await saveSelectedOrchestratorPreset(created.id);
  }, [config, customPresets, customRoles, newPresetName]);

  const handleCreateCustomRole = useCallback(async () => {
    const name = newRoleName.trim();
    if (!name) return;
    const id = `custom:${Date.now()}`;
    const tag = newRoleTag.trim() || "custom";
    const description = newRoleDesc.trim() || "Papel customizado definido pelo usuário";
    const meta: OrchestratorRoleMeta = {
      id,
      name,
      tag,
      description,
      defaultEnabled: true,
      defaultEffort: "medium",
      preferredTier: "balanced",
      responsibility: description,
      isCustom: true,
    };
    const nextCustomRoles = [...customRoles, meta];
    setCustomRoles(nextCustomRoles);
    const defaultProvider = cliProviders[0]?.provider ?? "claude";
    const defaultModel = pickPreferredModelForProvider(cliProviders, defaultProvider, "balanced");
    setConfig((prev) => ({
      ...prev,
      roles: {
        ...prev.roles,
        [id]: {
          id,
          enabled: true,
          provider: defaultProvider,
          modelId: defaultModel,
          effort: "medium",
        },
      },
    }));
    setNewRoleName("");
    setNewRoleTag("");
    setNewRoleDesc("");
    setIsAddingRole(false);
    await saveCustomOrchestratorRoles(nextCustomRoles);
  }, [cliProviders, customRoles, newRoleDesc, newRoleName, newRoleTag]);

  const handleOpenSavePreset = useCallback(() => setIsSavingPreset(true), []);
  const handleCancelSavePreset = useCallback(() => setIsSavingPreset(false), []);
  const handleOpenAddRole = useCallback(() => setIsAddingRole(true), []);
  const handleCancelAddRole = useCallback(() => setIsAddingRole(false), []);
  const handleToggleCoordPrompt = useCallback(() => setCoordPromptOpen((prev) => !prev), []);

  const updateCoordinatorProvider = useCallback(
    (provider: string) => {
      const nextModelId = pickPreferredModelForProvider(cliProviders, provider, "balanced");
      setConfig((prev) => ({
        ...prev,
        coordinator: { ...prev.coordinator, provider, modelId: nextModelId },
      }));
    },
    [cliProviders],
  );

  const updateCoordinatorModel = useCallback((modelId: string) => {
    setConfig((prev) => ({
      ...prev,
      coordinator: { ...prev.coordinator, modelId: modelId || null },
    }));
  }, []);

  const updateCoordinatorEffort = useCallback((effort: OrchestratorEffort) => {
    setConfig((prev) => ({
      ...prev,
      coordinator: { ...prev.coordinator, effort },
    }));
  }, []);

  const updateCoordinatorPrompt = useCallback((customPrompt: string) => {
    setConfig((prev) => ({
      ...prev,
      coordinator: { ...prev.coordinator, customPrompt },
    }));
  }, []);

  const toggleRole = useCallback((roleId: string, enabled: boolean) => {
    setConfig((prev) => {
      const current = prev.roles[roleId];
      if (!current) return prev;
      return {
        ...prev,
        roles: { ...prev.roles, [roleId]: { ...current, enabled } },
      };
    });
  }, []);

  const updateRoleProvider = useCallback(
    (roleId: string, provider: string) => {
      const meta = allRoleMetas.find((m) => m.id === roleId);
      const nextModelId = pickPreferredModelForProvider(
        cliProviders,
        provider,
        meta?.preferredTier ?? "balanced",
      );
      setConfig((prev) => {
        const current = prev.roles[roleId];
        if (!current) return prev;
        return {
          ...prev,
          roles: {
            ...prev.roles,
            [roleId]: { ...current, provider, modelId: nextModelId },
          },
        };
      });
    },
    [allRoleMetas, cliProviders],
  );

  const updateRoleModel = useCallback((roleId: string, modelId: string) => {
    setConfig((prev) => {
      const current = prev.roles[roleId];
      if (!current) return prev;
      return {
        ...prev,
        roles: { ...prev.roles, [roleId]: { ...current, modelId: modelId || null } },
      };
    });
  }, []);

  const updateRoleEffort = useCallback((roleId: string, effort: OrchestratorEffort) => {
    setConfig((prev) => {
      const current = prev.roles[roleId];
      if (!current) return prev;
      return {
        ...prev,
        roles: { ...prev.roles, [roleId]: { ...current, effort } },
      };
    });
  }, []);

  const updateRolePrompt = useCallback((roleId: string, customPrompt: string) => {
    setConfig((prev) => {
      const current = prev.roles[roleId];
      if (!current) return prev;
      return {
        ...prev,
        roles: { ...prev.roles, [roleId]: { ...current, customPrompt } },
      };
    });
  }, []);

  const updateRoleSkills = useCallback((roleId: string, skills: OrchestratorRoleSkill[]) => {
    setConfig((prev) => {
      const current = prev.roles[roleId];
      if (!current) return prev;
      return {
        ...prev,
        roles: { ...prev.roles, [roleId]: { ...current, skills } },
      };
    });
  }, []);

  const handleToggleApproval = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      approvePlanBeforeExecute: !prev.approvePlanBeforeExecute,
    }));
  }, []);

  const handleCycleChange = useCallback((val: string) => {
    const parsed = Number(val) as OrchestratorReviewCycles;
    if (parsed === 1 || parsed === 2 || parsed === 3) {
      setConfig((prev) => ({ ...prev, maxReviewCycles: parsed }));
    }
  }, []);

  const handleStart = useCallback(async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await onStart({ config, customRoles, initialPrompt: initialPrompt.trim() });
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Não foi possível salvar/iniciar o Orquestrador.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }, [config, customRoles, initialPrompt, isSubmitting, onClose, onStart]);

  const activeRoles = useMemo(
    () => getActiveOrchestratorRoles(config, customRoles),
    [config, customRoles],
  );
  const plannerEnabled = config.roles.planner?.enabled === true;

  const coordProviderGroup = useMemo(
    () => resolveProviderGroup(cliProviders, config.coordinator.provider),
    [cliProviders, config.coordinator.provider],
  );
  const coordProviderDisplay = useMemo<SelectFieldDisplay | null>(
    () => (coordProviderGroup ? { label: coordProviderGroup.label } : null),
    [coordProviderGroup],
  );
  const coordModelOptions = useMemo(
    () => toProviderModelOptions(coordProviderGroup),
    [coordProviderGroup],
  );
  const coordResolvedModel = useMemo(
    () => resolveSelectedModelForGroup(coordProviderGroup, config.coordinator.modelId),
    [coordProviderGroup, config.coordinator.modelId],
  );

  const header = useMemo<SheetHeader>(
    () => ({
      title: mode === "edit" ? "Editar Orquestrador atual" : "Orquestrador",
      subtitle: (
        <Text style={styles.headerSubtitle}>
          Contexto isolado: cada papel recebe apenas o objetivo, o handoff estruturado (≤1.5k
          tokens) e os arquivos relevantes.
        </Text>
      ),
    }),
    [mode],
  );

  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Text style={styles.footerStats}>
          {activeRoles.length} papéis ativos ·{" "}
          {config.approvePlanBeforeExecute ? "Aprovação de plano ligada" : "Execução direta"}
        </Text>
        <View style={styles.footerActions}>
          <Button variant="ghost" onPress={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button
            variant="default"
            onPress={handleStart}
            loading={isSubmitting}
            testID="orchestrator-start-button"
          >
            {mode === "edit" ? "Atualizar orquestrador" : "Iniciar no workspace"}
          </Button>
        </View>
      </View>
    ),
    [activeRoles.length, config.approvePlanBeforeExecute, handleStart, isSubmitting, mode, onClose],
  );

  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      desktopMaxWidth={880}
      scrollable
      testID="orchestrator-modal"
      footer={footer}
    >
      <View style={styles.body}>
        <View style={styles.presetRow}>
          <View style={styles.presetPicker}>
            <SelectField
              label="Preset de equipe"
              value={selectedPresetId}
              selectedDisplay={activePresetDisplay}
              options={presetOptions}
              onChange={handleSelectPreset}
              placeholder="Selecionar preset"
              emptyText="Nenhum preset disponível"
              disabled={presetsLoading}
              size="sm"
            />
          </View>
          {isSavingPreset ? (
            <View style={styles.savePresetInline}>
              <AdaptiveTextInput
                initialValue={newPresetName}
                onChangeText={setNewPresetName}
                placeholder="Nome do preset..."
                style={styles.presetNameInput}
                autoFocus
              />
              <Button variant="secondary" size="sm" onPress={handleSavePreset}>
                Salvar
              </Button>
              <Button variant="ghost" size="sm" onPress={handleCancelSavePreset}>
                Cancelar
              </Button>
            </View>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onPress={handleOpenSavePreset}
              disabled={presetsLoading}
              style={styles.savePresetBtn}
            >
              Salvar preset
            </Button>
          )}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionLabel}>COORDENADOR</Text>
            <Text style={styles.sectionHint}>
              {plannerEnabled
                ? "Planejador ativo: delega o plano e coordena a execução"
                : "Planejador desativado: o Orquestrador cria o plano direto"}
            </Text>
          </View>
          <View style={styles.coordinatorCard}>
            <View style={styles.coordTitleRow}>
              <View style={styles.coordTitleLeft}>
                <View style={styles.statusDot} />
                <Text style={styles.coordName}>Orquestrador principal</Text>
              </View>
              <Button variant="ghost" size="sm" onPress={handleToggleCoordPrompt}>
                {coordPromptOpen ? "Ocultar prompt" : "+ Prompt"}
              </Button>
            </View>
            <View style={styles.coordControls}>
              <View style={styles.cliSelectWrap}>
                <SelectField
                  label="CLI"
                  value={coordProviderGroup?.provider ?? null}
                  selectedDisplay={coordProviderDisplay}
                  options={providerSelectOptions}
                  onChange={updateCoordinatorProvider}
                  placeholder="Selecionar CLI"
                  emptyText="Nenhuma CLI disponível"
                  loading={isProvidersLoading}
                  size="sm"
                />
              </View>
              <View style={styles.modelSelectWrap}>
                <SelectField
                  label="Modelo"
                  value={coordResolvedModel.value}
                  selectedDisplay={coordResolvedModel.display}
                  options={coordModelOptions}
                  onChange={updateCoordinatorModel}
                  placeholder="Selecionar modelo"
                  emptyText="Nenhum modelo"
                  loading={isProvidersLoading}
                  searchable={coordModelOptions.length > 6}
                  size="sm"
                />
              </View>
              <View style={styles.effortWrap}>
                <Text style={styles.effortLabel}>Esforço</Text>
                <SegmentedControl
                  options={EFFORT_OPTIONS}
                  value={config.coordinator.effort}
                  onValueChange={updateCoordinatorEffort}
                  size="sm"
                />
              </View>
            </View>
            {coordPromptOpen ? (
              <AdaptiveTextInput
                initialValue={config.coordinator.customPrompt ?? ""}
                onChangeText={updateCoordinatorPrompt}
                placeholder="Instruções extras para o Orquestrador principal (opcional)..."
                multiline
                numberOfLines={2}
                style={styles.rolePromptInput}
              />
            ) : null}
          </View>
        </View>

        <View style={styles.pipelineStrip}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionLabel}>FLUXO ATIVO DE HANDOFF</Text>
            <Text style={styles.sectionHint}>Máx. ~1.5k tokens/etapa · sem histórico bruto</Text>
          </View>
          <View style={styles.pipelineFlow}>
            <View style={[styles.pipeNode, styles.pipeNodeCoordinator]}>
              <Text style={styles.pipeNodeText}>Orquestrador</Text>
            </View>
            {activeRoles.map((role) => {
              const meta = allRoleMetas.find((m) => m.id === role.id);
              return (
                <React.Fragment key={role.id}>
                  <Text style={styles.pipeArrow}>→</Text>
                  <View style={styles.pipeNode}>
                    <Text style={styles.pipeNodeText}>{meta?.name ?? role.id}</Text>
                  </View>
                </React.Fragment>
              );
            })}
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionLabel}>
              PAPÉIS ({allRoleMetas.length} DISPONÍVEIS · BUSCA E CRIAÇÃO)
            </Text>
            <Button variant="secondary" size="sm" onPress={handleOpenAddRole}>
              + Criar papel
            </Button>
          </View>

          {isAddingRole ? (
            <View style={styles.addRoleCard}>
              <View style={styles.addRoleFields}>
                <AdaptiveTextInput
                  initialValue={newRoleName}
                  onChangeText={setNewRoleName}
                  placeholder="Nome do papel (ex.: Revisor SQL)"
                  style={styles.presetNameInput}
                  autoFocus
                />
                <AdaptiveTextInput
                  initialValue={newRoleTag}
                  onChangeText={setNewRoleTag}
                  placeholder="Tag curta (ex.: sql)"
                  style={styles.tagInput}
                />
              </View>
              <AdaptiveTextInput
                initialValue={newRoleDesc}
                onChangeText={setNewRoleDesc}
                placeholder="O que esse papel faz e o que deve devolver no handoff..."
                style={styles.presetNameInput}
              />
              <View style={styles.addRoleActions}>
                <Button variant="ghost" size="sm" onPress={handleCancelAddRole}>
                  Cancelar
                </Button>
                <Button variant="default" size="sm" onPress={handleCreateCustomRole}>
                  Adicionar papel
                </Button>
              </View>
            </View>
          ) : null}

          <AdaptiveTextInput
            initialValue={roleSearch}
            onChangeText={setRoleSearch}
            placeholder="Buscar papel por nome, tag ou função..."
            style={styles.searchInput}
          />

          <View style={styles.rolesList}>
            {filteredRoleMetas.map((meta, index) => {
              const role = config.roles[meta.id];
              if (!role) return null;
              return (
                <OrchestratorRoleRow
                  key={meta.id}
                  meta={meta}
                  role={role}
                  hasBorder={index > 0}
                  cliProviders={cliProviders}
                  providerSelectOptions={providerSelectOptions}
                  onToggle={toggleRole}
                  onChangeProvider={updateRoleProvider}
                  onChangeModel={updateRoleModel}
                  onChangeEffort={updateRoleEffort}
                  onChangePrompt={updateRolePrompt}
                  onChangeSkills={updateRoleSkills}
                />
              );
            })}
          </View>
        </View>

        <View style={styles.guardrails}>
          <CheckboxRow
            checked={config.approvePlanBeforeExecute}
            onToggle={handleToggleApproval}
            accessibilityLabel="Aprovar plano antes de disparar Executores"
          >
            <Text style={styles.guardLabel}>Aprovar plano antes de disparar Executores</Text>
          </CheckboxRow>
          <View style={styles.cyclesWrap}>
            <Text style={styles.guardLabel}>Limite Executor ↔ Revisor:</Text>
            <SegmentedControl
              options={CYCLE_OPTIONS}
              value={String(config.maxReviewCycles)}
              onValueChange={handleCycleChange}
              size="sm"
            />
          </View>
        </View>

        {mode === "create" ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>OBJETIVO INICIAL (OPCIONAL)</Text>
            <AdaptiveTextInput
              initialValue={initialPrompt}
              onChangeText={setInitialPrompt}
              placeholder="Ex.: Refatorar fluxo de autenticação mantendo retrocompatibilidade... (ou deixe vazio para digitar na aba)"
              multiline
              numberOfLines={2}
              style={styles.promptInput}
            />
          </View>
        ) : null}

        {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  headerSubtitle: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  body: {
    gap: theme.spacing[4],
    paddingTop: theme.spacing[1],
    paddingBottom: theme.spacing[3],
  },
  presetRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: theme.spacing[3],
    flexWrap: "wrap",
  },
  presetPicker: {
    flex: 1,
    minWidth: 260,
  },
  savePresetBtn: {
    marginBottom: 2,
  },
  savePresetInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flex: 1,
    minWidth: 260,
  },
  presetNameInput: {
    flex: 1,
    height: 34,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    paddingHorizontal: theme.spacing[3],
    fontSize: theme.fontSize.sm,
  },
  tagInput: {
    width: 140,
    height: 34,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    paddingHorizontal: theme.spacing[3],
    fontSize: theme.fontSize.sm,
  },
  searchInput: {
    height: 34,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    paddingHorizontal: theme.spacing[3],
    fontSize: theme.fontSize.sm,
  },
  addRoleCard: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
  },
  addRoleFields: {
    flexDirection: "row",
    gap: theme.spacing[2],
  },
  addRoleActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  section: {
    gap: theme.spacing[2],
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    flexWrap: "wrap",
  },
  sectionLabel: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 10.5,
    letterSpacing: 0.6,
    color: theme.colors.foregroundExtraMuted,
  },
  sectionHint: {
    fontSize: 11.5,
    color: theme.colors.foregroundMuted,
  },
  coordinatorCard: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[4],
    gap: theme.spacing[3],
  },
  coordTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  coordTitleLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.statusSuccess,
  },
  coordName: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  coordControls: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: theme.spacing[3],
    flexWrap: "wrap",
  },
  cliSelectWrap: {
    width: 170,
    minWidth: 150,
  },
  modelSelectWrap: {
    flex: 1,
    minWidth: 220,
  },
  effortWrap: {
    gap: theme.spacing[1],
  },
  effortLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  pipelineStrip: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    gap: theme.spacing[2],
  },
  pipelineFlow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  pipeNode: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.sm,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  pipeNodeCoordinator: {
    borderColor: theme.colors.foregroundMuted,
  },
  pipeNodeText: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 11,
    color: theme.colors.foreground,
  },
  pipeArrow: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 11,
    color: theme.colors.foregroundExtraMuted,
  },
  rolesList: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    overflow: "hidden",
  },
  roleRow: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    gap: theme.spacing[3],
  },
  roleRowBorder: {
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  roleRowDisabled: {
    opacity: 0.55,
  },
  roleTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  roleSwitchWrap: {
    flexShrink: 0,
  },
  roleMeta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  roleNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  roleName: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  roleTag: {
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.sm,
    paddingHorizontal: theme.spacing[1.5],
    paddingVertical: 1,
  },
  roleTagText: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 10,
    color: theme.colors.foregroundExtraMuted,
  },
  roleDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  roleControlsWrap: {
    gap: theme.spacing[2],
    paddingLeft: 44,
  },
  roleControls: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: theme.spacing[3],
    flexWrap: "wrap",
  },
  roleModelSelect: {
    flex: 1,
    minWidth: 200,
  },
  rolePromptInput: {
    minHeight: 48,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    fontSize: theme.fontSize.sm,
    textAlignVertical: "top",
  },
  guardrails: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[3],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  guardLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  cyclesWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  promptInput: {
    minHeight: 64,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
    color: theme.colors.foreground,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    fontSize: theme.fontSize.sm,
    textAlignVertical: "top",
  },
  errorText: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    flexWrap: "wrap",
  },
  footerStats: {
    fontFamily: theme.fontFamily.mono,
    fontSize: 11,
    color: theme.colors.foregroundMuted,
  },
  footerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
}));
