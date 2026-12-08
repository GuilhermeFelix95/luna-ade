import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import { FlatList, Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Layers,
  Pencil,
  Plus,
} from "lucide-react-native";
import type { AgentProvider } from "@getluna/protocol/agent-types";
import {
  AgentProfileGlyph,
  type AgentProfile,
  type AgentProfilePicker,
  type AgentProfilePickerRow,
  type AgentProfileSeed,
} from "@/agent-profiles";
import {
  InlineHeaderView,
  type SheetHeader,
  type SheetKeyboard,
} from "@/components/adaptive-modal-sheet";
import {
  MODEL_PICKER_CARD_HEIGHT,
  MODEL_PICKER_HEADING_HEIGHT,
  MODEL_PICKER_ROW_HEIGHT,
  ModelBrowserLoadingState,
  ModelBrowserRow,
  ModelBrowserSectionHeading,
  ModelProviderGlyph,
  ModelRow,
  ModelSearchNoMatches,
  ProviderErrorEmptyState,
} from "@/components/model-browser";
import { focusedModelBrowserControlOwnsEnter } from "@/components/model-browser-focus";
import {
  computeListEntryLayout,
  groupModelCards,
  resolveRevealTarget,
  type ListEntry,
} from "@/components/model-browser-list-rows";
import {
  createModelPickerState,
  projectModelPicker,
  reduceModelPicker,
  resolveModelPickerHeight,
  resolveModelPickerKey,
  type ModelPickerAction,
  type ModelPickerInput,
  type ModelPickerListItem,
  type ModelPickerPane,
  type ModelPickerProjection,
  type ModelPickerRailItem,
} from "@/components/model-browser-panes-view";
import { groupProfilesByProviderModel } from "@/components/model-browser-view";
import { Button } from "@/components/ui/button";
import { Combobox, type ComboboxDesktopPlacement } from "@/components/ui/combobox";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { PressHighlight } from "@/components/ui/press-highlight";
import {
  useInitialFlatListScroll,
  useRevealActiveFlatListRow,
} from "@/components/ui/scroll-reveal";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import type { KeyboardInputEvent } from "@/keyboard";
import { useCurrentOverlayLayer } from "@/lib/overlay-root";
import type { ModelFoldKind } from "@/provider-selection/model-curation";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { useProviderSettingsStore } from "@/stores/provider-settings-store";
import { ICON_SIZE, type Theme } from "@/styles/theme";

/** Wide enough for two model cards with their meters, whatever the number of providers. */
const PICKER_WIDTH = 560;
/** A card row: the card plus 4pt above and below it. */
const CARD_ROW_HEIGHT = MODEL_PICKER_CARD_HEIGHT + 8;
const PICKER_KEYS = ["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Enter"] as const;
const NO_OPTIONS: never[] = [];

const ThemedAlertTriangle = withUnistyles(AlertTriangle);
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedChevronRight = withUnistyles(ChevronRight);
const ThemedLayers = withUnistyles(Layers);
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const ThemedPlus = withUnistyles(Plus);

const foregroundMutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function noop() {}

type KeyboardHandler = (event: KeyboardInputEvent) => boolean;

export interface ModelPickerActions {
  onSelect: (provider: string, modelId: string) => void;
  onApplyProfile?: (profileId: string) => void;
  onEditProfiles?: () => void;
  onCreateProfile?: (seed: AgentProfileSeed) => Promise<AgentProfile | null> | void;
  onEditProfile?: (profileId: string) => void;
  onRetryProvider?: (provider: AgentProvider) => void;
  isRetryingProvider: boolean;
}

export interface DesktopModelPickerProps extends ModelPickerActions {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchorRef: RefObject<View | null>;
  desktopPlacement?: ComboboxDesktopPlacement;
  providers: ProviderSelectorProvider[];
  selectedProvider: string;
  selectedModel: string;
  profiles: AgentProfilePicker | null;
  serverId: string | null;
}

/**
 * The model picker on wide layouts: a rail of Profiles and providers beside the open entry's
 * models, or one list when there is a single provider and no profiles. The popover keeps one size
 * for as long as it is open.
 */
export function DesktopModelPicker({
  open,
  onOpenChange,
  anchorRef,
  desktopPlacement,
  providers,
  selectedProvider,
  selectedModel,
  profiles,
  serverId,
  ...actions
}: DesktopModelPickerProps) {
  const input = useMemo<ModelPickerInput<AgentProfilePickerRow>>(
    () => ({
      providers,
      profiles: profiles?.rows ?? null,
      canCreateProfile: Boolean(actions.onEditProfiles),
      selectedProvider,
      selectedModel,
    }),
    [actions.onEditProfiles, profiles, providers, selectedModel, selectedProvider],
  );
  const height = useMemo(() => resolveModelPickerHeight(input), [input]);
  const keyboardHandlerRef = useRef<KeyboardHandler | null>(null);
  const keyboard = useMemo<SheetKeyboard>(
    () => ({
      keys: PICKER_KEYS,
      onKeyDown: (event) => keyboardHandlerRef.current?.(event) ?? false,
    }),
    [],
  );

  return (
    <Combobox
      options={NO_OPTIONS}
      value=""
      onSelect={noop}
      open={open}
      onOpenChange={onOpenChange}
      anchorRef={anchorRef}
      desktopPlacement={desktopPlacement}
      desktopMinWidth={PICKER_WIDTH}
      desktopLockWidth
      desktopFixedHeight={height}
      desktopChildrenScrollEnabled={false}
      keyboard={keyboard}
    >
      <ModelPickerBody
        input={input}
        pickerHeight={height}
        serverId={serverId}
        keyboardHandlerRef={keyboardHandlerRef}
        {...actions}
      />
    </Combobox>
  );
}

/** Mounted only while the popover is open, so every open starts from the current selection. */
function ModelPickerBody({
  input,
  pickerHeight,
  serverId,
  keyboardHandlerRef,
  ...actions
}: ModelPickerActions & {
  input: ModelPickerInput<AgentProfilePickerRow>;
  pickerHeight: number;
  serverId: string | null;
  keyboardHandlerRef: RefObject<KeyboardHandler | null>;
}) {
  const { t } = useTranslation();
  const { onSelect, onApplyProfile, onEditProfiles, onCreateProfile, onEditProfile } = actions;
  const { onRetryProvider, isRetryingProvider } = actions;
  const stableActions = useMemo<ModelPickerActions>(
    () => ({
      onSelect,
      onApplyProfile,
      onEditProfiles,
      onCreateProfile,
      onEditProfile,
      onRetryProvider,
      isRetryingProvider,
    }),
    [
      isRetryingProvider,
      onApplyProfile,
      onCreateProfile,
      onEditProfile,
      onEditProfiles,
      onRetryProvider,
      onSelect,
    ],
  );
  const [state, setState] = useState(() => createModelPickerState(input));
  const [searchResetKey, bumpSearchResetKey] = useReducer((key: number) => key + 1, 0);
  const searchInputRef = useRef<EditingTextInputHandle | null>(null);
  const projection = useMemo(() => projectModelPicker(input, state), [input, state]);

  const focusSearch = useCallback(() => {
    searchInputRef.current?.focus();
  }, []);
  const dispatch = useCallback((action: ModelPickerAction) => {
    setState((current) => reduceModelPicker(current, action));
  }, []);

  const handleKeyDown = useCallback(
    (event: KeyboardInputEvent): boolean => {
      const result = resolveModelPickerKey(input, state, {
        event,
        focusedControlOwnsEnter: focusedModelBrowserControlOwnsEnter(),
      });
      if (!result) return false;
      switch (result.kind) {
        case "state":
          if (result.state.query !== state.query) bumpSearchResetKey();
          setState(result.state);
          focusSearch();
          return true;
        case "selectModel":
          actions.onSelect(result.provider, result.modelId);
          return true;
        case "applyProfile":
          if (!actions.onApplyProfile) return false;
          actions.onApplyProfile(result.profileId);
          return true;
        case "createProfile":
          if (!actions.onEditProfiles) return false;
          actions.onEditProfiles();
          return true;
      }
    },
    [actions, focusSearch, input, state],
  );
  const handleKeyDownRef = useRef(handleKeyDown);
  handleKeyDownRef.current = handleKeyDown;
  useEffect(() => {
    keyboardHandlerRef.current = (event) => handleKeyDownRef.current(event);
    return () => {
      keyboardHandlerRef.current = null;
    };
  }, [keyboardHandlerRef]);

  const header = useMemo<SheetHeader>(
    () => ({
      title: t("modelSelector.models"),
      search: {
        onChange: (query) => dispatch({ kind: "query", query }),
        placeholder:
          input.profiles && input.profiles.length > 0
            ? t("modelSelector.searchModelsAndProfilesPlaceholder")
            : t("modelSelector.searchPlaceholder"),
        autoFocus: true,
        resetKey: searchResetKey,
        inputRef: searchInputRef,
        testID: "model-search-input",
      },
    }),
    [dispatch, input.profiles, searchResetKey, t],
  );

  const handleSelectRail = useCallback(
    (railKey: string) => {
      setState((current) => ({
        ...reduceModelPicker(current, { kind: "selectRail", railKey }),
        focus: "list",
      }));
      focusSearch();
    },
    [focusSearch],
  );
  const handleToggleFold = useCallback(
    (item: Extract<ModelPickerListItem, { kind: "fold" }>) => {
      setState((current) =>
        reduceModelPicker(reduceModelPicker(current, { kind: "activate", key: item.key }), {
          kind: "toggleFold",
          providerId: item.providerId,
          expanded: !item.expanded,
        }),
      );
      focusSearch();
    },
    [focusSearch],
  );
  const handleActivate = useCallback(
    (key: string) => dispatch({ kind: "activate", key }),
    [dispatch],
  );

  const isSearching = projection.pane.kind === "search" || projection.pane.kind === "noMatches";
  let body: ReactNode;
  if (isSearching || projection.layout === "singlePane") {
    body = (
      <ListPane
        projection={projection}
        pickerHeight={pickerHeight}
        query={state.query}
        serverId={serverId}
        input={input}
        onToggleFold={handleToggleFold}
        onActivate={handleActivate}
        actions={stableActions}
      />
    );
  } else {
    body = (
      <>
        <ProviderChips
          projection={projection}
          serverId={serverId}
          onSelectRail={handleSelectRail}
        />
        <ListPane
          projection={projection}
          pickerHeight={pickerHeight}
          query={state.query}
          serverId={serverId}
          input={input}
          onToggleFold={handleToggleFold}
          onActivate={handleActivate}
          actions={stableActions}
        />
      </>
    );
  }

  return (
    <View style={styles.root} testID="model-picker">
      <InlineHeaderView header={header} />
      {body}
    </View>
  );
}

function ProviderChips({
  projection,
  serverId,
  onSelectRail,
}: {
  projection: ModelPickerProjection<AgentProfilePickerRow>;
  serverId: string | null;
  onSelectRail: (railKey: string) => void;
}) {
  return (
    <View style={styles.chipRow} testID="model-picker-rail">
      {projection.rail.map((item) => (
        <ProviderChip
          key={item.key}
          item={item}
          serverId={serverId}
          selected={item.key === projection.railKey}
          onSelect={onSelectRail}
        />
      ))}
    </View>
  );
}

function ProviderChip({
  item,
  serverId,
  selected,
  onSelect,
}: {
  item: ModelPickerRailItem;
  serverId: string | null;
  selected: boolean;
  onSelect: (railKey: string) => void;
}) {
  const { t } = useTranslation();
  const handlePress = useCallback(() => onSelect(item.key), [item.key, onSelect]);
  const providerId = item.kind === "provider" ? item.providerId : null;
  const muted = item.kind === "provider" && item.status === "error";
  const label = item.kind === "profiles" ? t("modelSelector.profiles") : item.label;
  const leadingSlot = useMemo(
    () =>
      providerId === null ? (
        <ThemedLayers size={ICON_SIZE.sm} uniProps={foregroundMutedMapping} />
      ) : (
        <ModelProviderGlyph provider={providerId} serverId={serverId} size={ICON_SIZE.sm} />
      ),
    [providerId, serverId],
  );
  const chipStyle = useCallback(
    ({ hovered }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.chip,
      selected ? styles.chipSelected : null,
      !selected && Boolean(hovered) ? styles.chipHovered : null,
    ],
    [selected],
  );
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <PressHighlight
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      style={chipStyle}
      highlightStyle={styles.chipPressed}
      testID={
        item.kind === "profiles"
          ? "model-picker-rail-profiles"
          : `model-provider-${item.providerId}`
      }
    >
      {leadingSlot}
      <Text numberOfLines={1} style={chipLabelStyle(selected, muted)}>
        {label}
      </Text>
      <ProviderChipStatus item={item} />
    </PressHighlight>
  );
}

/** A selected chip is filled, so its label takes the fill's foreground. An errored one reads muted. */
function chipLabelStyle(selected: boolean, muted: boolean) {
  if (selected) return styles.chipLabelSelected;
  return muted ? styles.chipLabelMuted : styles.chipLabel;
}

const INLINE_HEADER_HEIGHT = 56;
const PANE_HEADER_HEIGHT = 36;

function ProviderChipStatus({ item }: { item: ModelPickerRailItem }) {
  if (item.kind === "provider" && item.status === "loading") {
    return (
      <View style={styles.chipSpinner}>
        <ThemedLoadingSpinner size={ICON_SIZE.sm} uniProps={foregroundMutedMapping} />
      </View>
    );
  }
  if (item.kind === "provider" && item.status === "error") {
    return <ThemedAlertTriangle size={ICON_SIZE.xs} uniProps={foregroundMutedMapping} />;
  }
  return null;
}

type PickerListEntry = ListEntry<AgentProfilePickerRow>;

function paneHasInlineProfiles(pane: ModelPickerPane<AgentProfilePickerRow>): boolean {
  return (
    (pane.kind === "provider" ||
      pane.kind === "providerLoading" ||
      pane.kind === "providerError") &&
    pane.profiles.length > 0
  );
}

/** Search results and single-pane profiles+models carry section headings; every other pane is flat. */
function useListEntries(pane: ModelPickerPane<AgentProfilePickerRow>): PickerListEntry[] {
  const { t } = useTranslation();
  return useMemo(() => {
    const toEntry = (item: ModelPickerListItem<AgentProfilePickerRow>): PickerListEntry => ({
      kind: "item",
      key: item.key,
      item,
    });
    const recommendedHeading: PickerListEntry = {
      kind: "heading",
      key: "heading:recommended",
      title: t("modelSelector.recommended"),
    };
    // The fold row heads the older models, so only the current ones need a heading of their own.
    const withRecommended = (entries: PickerListEntry[], sectioned: boolean) =>
      sectioned ? [recommendedHeading, ...entries] : entries;
    if (paneHasInlineProfiles(pane)) {
      if (
        pane.kind !== "provider" &&
        pane.kind !== "providerLoading" &&
        pane.kind !== "providerError"
      ) {
        return [];
      }
      return [
        {
          kind: "heading",
          key: "heading:profiles",
          title: t("modelSelector.profiles"),
          action: { kind: "editProfiles" },
        },
        ...pane.profiles.map(toEntry),
        {
          kind: "heading",
          key: `heading:provider:${pane.providerId}`,
          title: pane.label,
          action: {
            kind: "customizeProvider",
            providerId: pane.providerId,
            providerLabel: pane.label,
          },
        },
        ...(pane.kind === "provider"
          ? withRecommended(pane.models.map(toEntry), pane.sectioned)
          : []),
      ];
    }
    if (pane.kind !== "search") {
      const items = pane.items.map(toEntry);
      return pane.kind === "provider" ? withRecommended(items, pane.sectioned) : items;
    }
    const entries: PickerListEntry[] = [];
    if (pane.profiles.length > 0) {
      entries.push({
        kind: "heading",
        key: "heading:profiles",
        title: t("modelSelector.profiles"),
      });
      entries.push(...pane.profiles.map(toEntry));
      if (pane.models.length > 0) {
        entries.push({ kind: "heading", key: "heading:models", title: t("modelSelector.models") });
      }
    }
    entries.push(...pane.models.map(toEntry));
    return entries;
  }, [pane, t]);
}

function getListEntryKey(entry: PickerListEntry): string {
  return entry.key;
}

function paneShowsHeader(pane: ModelPickerPane<AgentProfilePickerRow>): boolean {
  if (pane.kind === "search" || pane.kind === "noMatches") return false;
  if (paneHasInlineProfiles(pane)) return false;
  return true;
}

function ListPane({
  projection,
  pickerHeight,
  query,
  input,
  serverId,
  onToggleFold,
  onActivate,
  actions,
}: {
  projection: ModelPickerProjection<AgentProfilePickerRow>;
  pickerHeight: number;
  /** Each query is a new result list, which opens at its top. */
  query: string;
  input: ModelPickerInput<AgentProfilePickerRow>;
  serverId: string | null;
  onToggleFold: (item: Extract<ModelPickerListItem, { kind: "fold" }>) => void;
  onActivate: (key: string) => void;
  actions: ModelPickerActions;
}) {
  const { pane, activeKey } = projection;
  const paneEntries = useListEntries(pane);
  const entries = useMemo(() => groupModelCards(paneEntries), [paneEntries]);
  const profiledLookup = useMemo(
    () => groupProfilesByProviderModel(input.profiles ?? []),
    [input.profiles],
  );
  const inSearch = pane.kind === "search";
  const { selectedProvider, selectedModel } = input;
  const hasPaneHeader = paneShowsHeader(pane);
  const visibleCount = Math.max(
    1,
    Math.floor(
      (pickerHeight - INLINE_HEADER_HEIGHT - (hasPaneHeader ? PANE_HEADER_HEIGHT : 0)) /
        MODEL_PICKER_ROW_HEIGHT,
    ),
  );
  // Keyed per browse pane so switching providers in the rail opens at the new provider's initial
  // scroll position instead of flashing the previous provider's scroll offset for a frame.
  const paneListKey = inSearch ? "search" : `${pane.kind}:${projection.railKey}`;

  const renderEntry = useCallback(
    ({ item: entry }: { item: PickerListEntry }) => {
      if (entry.kind === "heading") {
        let headingAction: ReactNode = null;
        if (entry.action?.kind === "editProfiles" && actions.onEditProfiles) {
          headingAction = <EditProfilesButton onPress={actions.onEditProfiles} />;
        } else if (entry.action?.kind === "customizeProvider" && serverId) {
          headingAction = (
            <CustomizeProviderButton
              serverId={serverId}
              providerId={entry.action.providerId}
              providerLabel={entry.action.providerLabel}
            />
          );
        }
        return <ModelBrowserSectionHeading title={entry.title} action={headingAction} />;
      }
      const renderItem = (
        item: ModelPickerListItem<AgentProfilePickerRow>,
        variant: "row" | "card",
      ) => (
        <ModelPickerItemRow
          key={item.key}
          item={item}
          variant={variant}
          active={item.key === activeKey}
          selected={
            item.kind === "model" &&
            item.row.provider === selectedProvider &&
            item.row.modelId === selectedModel
          }
          inSearch={inSearch}
          serverId={serverId}
          profiledLookup={profiledLookup}
          onToggleFold={onToggleFold}
          onActivate={onActivate}
          actions={actions}
        />
      );
      if (entry.kind === "cards") {
        return (
          <View style={styles.cardRow}>
            {entry.items.map((item) => renderItem(item, "card"))}
            {entry.items.length === 1 ? <View style={styles.cardSpacer} /> : null}
          </View>
        );
      }
      return renderItem(entry.item, "row");
    },
    [
      actions,
      activeKey,
      inSearch,
      onActivate,
      onToggleFold,
      profiledLookup,
      selectedModel,
      selectedProvider,
      serverId,
    ],
  );

  const inlineStateFooter = useMemo(
    () => (entries.length > 0 ? <PaneState pane={pane} actions={actions} /> : null),
    [actions, entries.length, pane],
  );

  return (
    <View style={styles.listPane} testID="model-picker-list">
      <ListPaneHeader pane={pane} serverId={serverId} onEditProfiles={actions.onEditProfiles} />
      {entries.length > 0 ? (
        <PaneFlatList
          key={paneListKey}
          entries={entries}
          activeKey={activeKey}
          listKey={inSearch ? query : paneListKey}
          visibleCount={visibleCount}
          renderEntry={renderEntry}
          listFooter={inlineStateFooter}
        />
      ) : (
        <PaneState pane={pane} actions={actions} />
      )}
    </View>
  );
}

function PaneFlatList({
  entries,
  activeKey,
  listKey,
  visibleCount,
  renderEntry,
  listFooter,
}: {
  entries: PickerListEntry[];
  activeKey: string | null;
  listKey: string;
  visibleCount: number;
  renderEntry: ({ item }: { item: PickerListEntry }) => React.ReactElement;
  listFooter?: ReactElement | null;
}) {
  const listRef = useRef<FlatList<PickerListEntry>>(null);
  const entryLayout = useMemo(
    () =>
      computeListEntryLayout(entries, {
        heading: MODEL_PICKER_HEADING_HEIGHT,
        row: MODEL_PICKER_ROW_HEIGHT,
        cards: CARD_ROW_HEIGHT,
      }),
    [entries],
  );
  const getItemLayout = useCallback(
    (_data: ArrayLike<PickerListEntry> | null | undefined, index: number) => ({
      length: entryLayout.lengths[index] ?? MODEL_PICKER_ROW_HEIGHT,
      offset: entryLayout.offsets[index] ?? index * MODEL_PICKER_ROW_HEIGHT,
      index,
    }),
    [entryLayout],
  );
  const offsetForIndex = useCallback(
    (index: number) => entryLayout.offsets[index] ?? index * MODEL_PICKER_ROW_HEIGHT,
    [entryLayout],
  );
  const revealTarget = resolveRevealTarget(entries, activeKey);
  const { initialScrollIndex, contentOffset, initialVisibleRange } = useInitialFlatListScroll({
    listRef,
    selectedIndex: typeof revealTarget === "number" ? revealTarget : null,
    itemCount: entries.length,
    visibleCount,
    offsetForIndex,
  });

  const reveal = useRevealActiveFlatListRow({
    listRef,
    itemCount: entries.length,
    activeIndex: revealTarget,
    initialVisibleRange,
    listKey,
  });

  return (
    <FlatList
      ref={listRef}
      data={entries}
      extraData={activeKey}
      renderItem={renderEntry}
      keyExtractor={getListEntryKey}
      getItemLayout={getItemLayout}
      initialScrollIndex={initialScrollIndex}
      contentOffset={contentOffset}
      ListFooterComponent={listFooter}
      onScrollToIndexFailed={reveal.onScrollToIndexFailed}
      onViewableItemsChanged={reveal.onViewableItemsChanged}
      viewabilityConfig={reveal.viewabilityConfig}
      onContentSizeChange={reveal.onContentSizeChange}
      onLayout={reveal.onLayout}
      style={styles.scroll}
      contentContainerStyle={styles.listContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      testID="model-picker-model-list"
    />
  );
}

function ListPaneHeader({
  pane,
  serverId,
  onEditProfiles,
}: {
  pane: ModelPickerPane<AgentProfilePickerRow>;
  serverId: string | null;
  onEditProfiles?: () => void;
}) {
  const { t } = useTranslation();
  if (!paneShowsHeader(pane)) return null;
  if (pane.kind === "profiles") {
    return (
      <View style={styles.paneHeader}>
        <Text style={styles.paneTitle} numberOfLines={1}>
          {t("modelSelector.profiles")}
        </Text>
        {onEditProfiles ? <EditProfilesButton onPress={onEditProfiles} /> : null}
      </View>
    );
  }
  if (pane.kind === "search" || pane.kind === "noMatches") return null;
  return (
    <View style={styles.paneHeader}>
      <Text style={styles.paneTitle} numberOfLines={1}>
        {pane.label}
      </Text>
      {serverId ? (
        <CustomizeProviderButton
          serverId={serverId}
          providerId={pane.providerId}
          providerLabel={pane.label}
        />
      ) : null}
    </View>
  );
}

export function EditProfilesButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Button
      variant="ghost"
      size="sm"
      leftIcon={Pencil}
      onPress={onPress}
      accessibilityLabel={t("modelSelector.editProfilesLabel")}
      testID="model-profiles-edit"
    />
  );
}

export function CustomizeProviderButton({
  serverId,
  providerId,
  providerLabel,
}: {
  serverId: string;
  providerId: string;
  providerLabel: string;
}) {
  const { t } = useTranslation();
  const overlayParentLayer = useCurrentOverlayLayer();
  const handlePress = useCallback(() => {
    useProviderSettingsStore
      .getState()
      .open({ serverId, provider: providerId, overlayParentLayer });
  }, [overlayParentLayer, providerId, serverId]);
  return (
    <Button
      variant="ghost"
      size="sm"
      leftIcon={Pencil}
      onPress={handlePress}
      accessibilityLabel={t("modelSelector.openProviderSettings", { provider: providerLabel })}
      testID={`selector-header-settings-${providerId}`}
    />
  );
}

function PaneState({
  pane,
  actions,
}: {
  pane: ModelPickerPane<AgentProfilePickerRow>;
  actions: ModelPickerActions;
}) {
  const { onRetryProvider, isRetryingProvider } = actions;
  if (pane.kind === "providerLoading") return <ModelBrowserLoadingState />;
  if (pane.kind === "providerError") {
    return (
      <ProviderErrorEmptyState
        providerId={pane.providerId}
        message={pane.message}
        onRetryProvider={onRetryProvider}
        isRetryingProvider={isRetryingProvider}
      />
    );
  }
  if (pane.kind === "noMatches") return <ModelSearchNoMatches query={pane.query} />;
  return null;
}

function useFoldTag(tag: ModelFoldKind): string | undefined {
  const { t } = useTranslation();
  if (tag === "older") return t("modelSelector.olderTag");
  if (tag === "all") return t("modelSelector.allModelsTag");
  return undefined;
}

/** One row of a picker list: a model, a fold, a profile, or the create-profile entry. */
export function ModelPickerItemRow({
  item,
  variant = "row",
  active,
  selected,
  inSearch,
  serverId,
  profiledLookup,
  onToggleFold,
  onActivate,
  actions,
}: {
  item: ModelPickerListItem<AgentProfilePickerRow>;
  /** A model is a card in the grid, or a row when it stands alone. */
  variant?: "row" | "card";
  active: boolean;
  selected: boolean;
  inSearch: boolean;
  serverId: string | null;
  profiledLookup: Map<string, AgentProfilePickerRow[]>;
  onToggleFold: (item: Extract<ModelPickerListItem, { kind: "fold" }>) => void;
  onActivate: (key: string) => void;
  actions: ModelPickerActions;
}) {
  const { onSelect, onApplyProfile, onEditProfiles, onCreateProfile, onEditProfile } = actions;
  const { t } = useTranslation();
  const tag = useFoldTag(item.kind === "model" ? item.tag : null);
  const leadingSlot = useMemo(() => {
    switch (item.kind) {
      case "profile":
        return (
          <AgentProfileGlyph
            icon={item.profile.icon}
            color={item.profile.color}
            provider={item.profile.provider}
            serverId={serverId}
            size={ICON_SIZE.sm}
          />
        );
      case "createProfile":
        return <ThemedPlus size={ICON_SIZE.sm} uniProps={foregroundMutedMapping} />;
      case "fold": {
        const Chevron = item.expanded ? ThemedChevronDown : ThemedChevronRight;
        return <Chevron size={ICON_SIZE.sm} uniProps={foregroundMutedMapping} />;
      }
      case "model":
        return null;
    }
  }, [item, serverId]);
  const handleFocus = useCallback(() => onActivate(item.key), [item.key, onActivate]);
  const handlePress = useCallback(() => {
    switch (item.kind) {
      case "model":
        onSelect(item.row.provider, item.row.modelId);
        return;
      case "profile":
        onApplyProfile?.(item.profile.id);
        return;
      case "createProfile":
        onEditProfiles?.();
        return;
      case "fold":
        onToggleFold(item);
    }
  }, [item, onApplyProfile, onEditProfiles, onSelect, onToggleFold]);

  if (item.kind === "model") {
    return (
      <ModelRow
        row={item.row}
        serverId={serverId}
        isSelected={selected}
        isActive={active}
        showProviderLabel={inSearch}
        tag={tag}
        variant={variant}
        onPress={handlePress}
        onFocus={handleFocus}
        profiledRows={profiledLookup.get(`${item.row.provider}:${item.row.modelId}`) ?? []}
        onCreateProfile={onCreateProfile}
        onEditProfile={onEditProfile}
        onEditProfiles={onEditProfiles}
      />
    );
  }
  if (item.kind === "profile") {
    return (
      <ModelBrowserRow
        label={item.profile.name}
        description={item.profile.summary}
        active={active}
        onPress={handlePress}
        onFocus={handleFocus}
        leadingSlot={leadingSlot}
        testID={`model-profile-row-${item.profile.id}`}
      />
    );
  }
  if (item.kind === "createProfile") {
    return (
      <ModelBrowserRow
        label={t("modelSelector.createProfile")}
        labelMuted
        active={active}
        onPress={handlePress}
        onFocus={handleFocus}
        leadingSlot={leadingSlot}
        testID="model-profiles-empty"
      />
    );
  }
  return (
    <ModelBrowserRow
      label={t(
        item.foldKind === "older" ? "modelSelector.olderModels" : "modelSelector.allModels",
        {
          count: item.count,
        },
      )}
      labelMuted
      active={active}
      onPress={handlePress}
      onFocus={handleFocus}
      leadingSlot={leadingSlot}
      testID={`model-fold-${item.providerId}`}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    minHeight: 0,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1.5],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  chip: {
    height: 28,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface1,
  },
  chipHovered: {
    backgroundColor: theme.colors.surface2,
  },
  chipPressed: {
    backgroundColor: theme.colors.surface3,
  },
  chipSelected: {
    backgroundColor: theme.colors.brandRose,
  },
  chipLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
    flexShrink: 1,
  },
  // An errored provider stays listed, drawn quieter. Solid color, not opacity.
  chipLabelMuted: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    flexShrink: 1,
  },
  chipLabelSelected: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.brandRoseForeground,
    flexShrink: 1,
  },
  chipSpinner: {
    transform: [{ scale: 0.7 }],
  },
  cardRow: {
    flexDirection: "row",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
  },
  cardSpacer: {
    flex: 1,
  },
  listPane: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
  },
  scroll: {
    flex: 1,
  },
  listContent: {
    paddingBottom: theme.spacing[2],
  },
  paneHeader: {
    height: PANE_HEADER_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingLeft: theme.spacing[3],
    paddingRight: theme.spacing[1],
  },
  paneTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
}));
