import { MoreVertical, Pause, Pencil, Play, RotateCw, Trash2 } from "lucide-react-native";
import { useCallback, useState, type ReactElement } from "react";
import { Pressable, Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/ui/status-badge";
import { useProviderIcon } from "@/components/provider-icons";
import { isNative } from "@/constants/platform";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Theme } from "@/styles/theme";
import type { ScheduleDerivedState } from "@/schedules/schedule-derivation";
import { getSchedulesCopy } from "@/schedules/copy";
import {
  formatCadence,
  formatNextRun,
  resolveScheduleTitle,
  scheduleProductName,
} from "@/utils/schedule-format";
import { useTimeAgo } from "@/hooks/use-time-ago";
import type { ScheduleSummary } from "@getluna/protocol/schedule/types";

// Themed lucide wrappers — module-scope so only the icon re-renders on theme
// change (never call useUnistyles in render). See docs/unistyles.md.
const ThemedPencil = withUnistyles(Pencil);
const ThemedPause = withUnistyles(Pause);
const ThemedPlay = withUnistyles(Play);
const ThemedRotateCw = withUnistyles(RotateCw);
const ThemedTrash2 = withUnistyles(Trash2);
const ThemedKebab = withUnistyles(MoreVertical);

const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const foregroundColorMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const destructiveColorMapping = (theme: Theme) => ({ color: theme.colors.destructive });

const MENU_ICON_SIZE = 14;
const PROVIDER_ICON_SIZE = 16;

// Pending flags for each action so the parent table can wire a mutation hook
// and the row reflects in-flight state without owning the mutation itself.
export interface ScheduleRowPending {
  pause?: boolean;
  resume?: boolean;
  runNow?: boolean;
  delete?: boolean;
}

export interface ScheduleRowActions {
  onEdit: () => void;
  onPause: () => void;
  onResume: () => void;
  onRunNow: () => void;
  onDelete: () => void;
}

interface ScheduleRowProps extends ScheduleRowActions {
  serverId: string;
  schedule: ScheduleSummary;
  /** Client-derived target line (agent title / project / shortened path). */
  targetLabel: string;
  /** Provider glyph, resolved from the schedule config or the target agent. */
  provider: string | null;
  /** Client-derived state — the single source for the badge and next-run copy. */
  state: ScheduleDerivedState;
  /** Host name, rendered when the list spans more than one host. */
  serverName?: string;
  /** True when only one host exists and the host name would be redundant. */
  singleHost?: boolean;
  pending?: ScheduleRowPending;
  isFirst: boolean;
}

function stateBadge(state: ScheduleDerivedState): {
  label: string;
  variant: "success" | "error" | "muted";
} {
  const copy = getSchedulesCopy();
  switch (state) {
    case "active":
      return { label: copy.badges.active, variant: "success" };
    case "paused":
      return { label: copy.badges.paused, variant: "muted" };
    case "expired":
      return { label: copy.badges.expired, variant: "muted" };
    case "finished":
      return { label: copy.badges.finished, variant: "muted" };
    case "targetGone":
      return { label: copy.badges.targetGone, variant: "error" };
  }
}

// Meta reads left-to-right as identity → history → future: how often, when it
// was created, when it last ran, and (only while it can still run) when it runs
// next. Status lives on the badge, never repeated here.
function buildMeta(input: {
  schedule: ScheduleSummary;
  state: ScheduleDerivedState;
  createdAgo: string;
  lastRunAgo: string;
  serverName: string | undefined;
  singleHost: boolean;
}): string {
  const copy = getSchedulesCopy();
  const { schedule, state, serverName, singleHost } = input;
  const parts = [
    formatCadence(schedule.cadence),
    `${copy.meta.created} ${input.createdAgo}`,
    schedule.lastRunAt ? `${copy.meta.lastRun} ${input.lastRunAgo}` : copy.meta.neverRun,
  ];
  if (state === "active") {
    const next = formatNextRun(schedule.nextRunAt);
    if (next) {
      parts.push(`${copy.meta.nextRun} ${next}`);
    }
  }
  if (serverName && !singleHost) {
    parts.unshift(serverName);
  }
  return parts.join(" · ");
}

function ScheduleMeta({
  schedule,
  state,
  serverName,
  singleHost,
}: {
  schedule: ScheduleSummary;
  state: ScheduleDerivedState;
  serverName: string | undefined;
  singleHost: boolean;
}) {
  const createdAgo = useTimeAgo(new Date(schedule.createdAt));
  const lastRunAgo = useTimeAgo(schedule.lastRunAt ? new Date(schedule.lastRunAt) : null);
  const meta = buildMeta({ schedule, state, createdAgo, lastRunAgo, serverName, singleHost });
  return (
    <Text style={styles.metaText} numberOfLines={1}>
      {meta}
    </Text>
  );
}

/** Small provider glyph. Reads the icon color off a StyleSheet object so the
 * dynamic component (useProviderIcon) stays compliant without useUnistyles. */
function ProviderGlyph({
  provider,
  serverId,
}: {
  provider: string | null;
  serverId: string;
}): ReactElement | null {
  const Icon = useProviderIcon(provider ?? "", serverId);
  if (!provider) {
    return null;
  }
  return <Icon size={PROVIDER_ICON_SIZE} color={styles.providerIcon.color} />;
}

/**
 * One schedule, rendered as a settings-style card row: provider glyph + title,
 * a muted secondary line (model · cadence · next run), a StatusBadge, and the
 * kebab menu that owns every row action. Tapping the row opens the editor.
 *
 * Hover lives on the outer plain View (docs/hover.md): the inner Pressable owns
 * press, the nested kebab Pressable never fights it, and the row background
 * highlights without reflow.
 */
export function ScheduleRow({
  serverId,
  schedule,
  targetLabel,
  provider,
  state,
  serverName,
  singleHost,
  pending,
  isFirst: _isFirst,
  onEdit,
  onPause,
  onResume,
  onRunNow,
  onDelete,
}: ScheduleRowProps): ReactElement {
  const isCompact = useIsCompactFormFactor();
  const [isHovered, setIsHovered] = useState(false);
  const handlePointerEnter = useCallback(() => setIsHovered(true), []);
  const handlePointerLeave = useCallback(() => setIsHovered(false), []);

  const copy = getSchedulesCopy();
  const title = resolveScheduleTitle(schedule);
  const promptPreview = schedule.prompt.trim();
  const showPromptPreview = Boolean(promptPreview && promptPreview !== title);
  const productName = scheduleProductName(schedule);
  const badge = stateBadge(state);
  const canRun = schedule.target.type === "new-agent" && (state === "active" || state === "paused");
  const isPaused = Boolean(schedule.pausedAt);
  const isTogglePending = isPaused ? pending?.resume : pending?.pause;

  const rowStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.card,
      isHovered && !isCompact && styles.cardHovered,
      pressed && styles.cardPressed,
    ],
    [isHovered, isCompact],
  );

  return (
    <View
      style={styles.rowContainer}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <Pressable
        style={rowStyle}
        onPress={onEdit}
        accessibilityRole="button"
        accessibilityLabel={`Edit ${productName.toLowerCase()} ${title}`}
        testID={`schedule-row-${schedule.id}`}
      >
        <View style={styles.cardHeader}>
          <View style={styles.titleRow}>
            <View style={styles.leading}>
              <ProviderGlyph provider={provider} serverId={serverId} />
            </View>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {title}
            </Text>
            <StatusBadge label={badge.label} variant={badge.variant} />
          </View>

          <View style={styles.trailing}>
            {canRun ? (
              <Pressable
                onPress={onRunNow}
                disabled={pending?.runNow}
                style={quickActionBtnStyle}
                accessibilityRole="button"
                accessibilityLabel={copy.runNowShort}
                testID={`schedule-quick-run-${schedule.id}`}
              >
                <ThemedPlay size={13} uniProps={foregroundColorMapping} />
                {!isCompact ? <Text style={styles.quickActionText}>{copy.runNowShort}</Text> : null}
              </Pressable>
            ) : null}

            {state === "active" || state === "paused" ? (
              <Pressable
                onPress={isPaused ? onResume : onPause}
                disabled={isTogglePending}
                style={quickIconBtnStyle}
                accessibilityRole="button"
                accessibilityLabel={isPaused ? copy.resumeShort : copy.pauseShort}
                testID={`schedule-quick-toggle-${schedule.id}`}
              >
                {isPaused ? (
                  <ThemedRotateCw size={14} uniProps={mutedColorMapping} />
                ) : (
                  <ThemedPause size={14} uniProps={mutedColorMapping} />
                )}
              </Pressable>
            ) : null}

            <ScheduleKebabMenu
              schedule={schedule}
              canRun={canRun}
              pending={pending}
              onEdit={onEdit}
              onPause={onPause}
              onResume={onResume}
              onRunNow={onRunNow}
              onDelete={onDelete}
            />
          </View>
        </View>

        {showPromptPreview ? (
          <Text style={styles.promptPreview} numberOfLines={2}>
            {promptPreview}
          </Text>
        ) : null}

        <View style={styles.metaRow}>
          <Text style={styles.target} numberOfLines={1}>
            {targetLabel}
          </Text>
          <Text style={styles.metaDot}>·</Text>
          <ScheduleMeta
            schedule={schedule}
            state={state}
            serverName={serverName}
            singleHost={singleHost ?? false}
          />
        </View>
      </Pressable>
    </View>
  );
}

const editLeading = <ThemedPencil size={MENU_ICON_SIZE} uniProps={mutedColorMapping} />;
const pauseLeading = <ThemedPause size={MENU_ICON_SIZE} uniProps={mutedColorMapping} />;
const resumeLeading = <ThemedPlay size={MENU_ICON_SIZE} uniProps={mutedColorMapping} />;
const runLeading = <ThemedRotateCw size={MENU_ICON_SIZE} uniProps={mutedColorMapping} />;
const deleteLeading = <ThemedTrash2 size={MENU_ICON_SIZE} uniProps={destructiveColorMapping} />;

function ScheduleExecutionMenuItems({
  schedule,
  canRun,
  pending,
  onPause,
  onResume,
  onRunNow,
}: Pick<ScheduleRowProps, "schedule" | "pending" | "onPause" | "onResume" | "onRunNow"> & {
  canRun: boolean;
}): ReactElement | null {
  if (schedule.target.type === "agent") {
    return null;
  }

  const copy = getSchedulesCopy();
  let cadenceAction: ReactElement;
  if (schedule.status === "paused") {
    cadenceAction = (
      <DropdownMenuItem
        leading={resumeLeading}
        disabled={!canRun}
        status={pending?.resume ? "pending" : "idle"}
        pendingLabel={copy.menu.resuming}
        onSelect={onResume}
        testID={`schedule-menu-resume-${schedule.id}`}
      >
        {copy.menu.resume}
      </DropdownMenuItem>
    );
  } else {
    cadenceAction = (
      <DropdownMenuItem
        leading={pauseLeading}
        disabled={schedule.status === "completed" || !canRun}
        status={pending?.pause ? "pending" : "idle"}
        pendingLabel={copy.menu.pausing}
        onSelect={onPause}
        testID={`schedule-menu-pause-${schedule.id}`}
      >
        {copy.menu.pause}
      </DropdownMenuItem>
    );
  }

  return (
    <>
      {cadenceAction}
      <DropdownMenuItem
        leading={runLeading}
        disabled={!canRun}
        status={pending?.runNow ? "pending" : "idle"}
        pendingLabel={copy.menu.starting}
        onSelect={onRunNow}
        testID={`schedule-menu-run-${schedule.id}`}
      >
        {copy.menu.runNow}
      </DropdownMenuItem>
    </>
  );
}

function renderKebabTriggerIcon({ hovered }: { hovered?: boolean }): ReactElement {
  return (
    <ThemedKebab
      size={MENU_ICON_SIZE}
      uniProps={hovered ? foregroundColorMapping : mutedColorMapping}
    />
  );
}

function ScheduleKebabMenu({
  schedule,
  canRun,
  pending,
  onEdit,
  onPause,
  onResume,
  onRunNow,
  onDelete,
}: Pick<
  ScheduleRowProps,
  "schedule" | "pending" | "onEdit" | "onPause" | "onResume" | "onRunNow" | "onDelete"
> & {
  canRun: boolean;
}): ReactElement {
  const copy = getSchedulesCopy();
  const productName = scheduleProductName(schedule);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        hitSlop={8}
        style={kebabTriggerStyle}
        accessibilityRole={isNative ? "button" : undefined}
        accessibilityLabel={`${productName} actions`}
        testID={`schedule-kebab-${schedule.id}`}
      >
        {renderKebabTriggerIcon}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" width={220}>
        <DropdownMenuItem
          leading={editLeading}
          onSelect={onEdit}
          testID={`schedule-menu-edit-${schedule.id}`}
        >
          {copy.menu.edit}
        </DropdownMenuItem>
        <ScheduleExecutionMenuItems
          schedule={schedule}
          canRun={canRun}
          pending={pending}
          onPause={onPause}
          onResume={onResume}
          onRunNow={onRunNow}
        />
        <DropdownMenuSeparator />
        <DropdownMenuItem
          leading={deleteLeading}
          destructive
          status={pending?.delete ? "pending" : "idle"}
          pendingLabel={copy.menu.deleting}
          onSelect={onDelete}
          testID={`schedule-menu-delete-${schedule.id}`}
        >
          {copy.menu.delete}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function quickActionBtnStyle({
  hovered = false,
  pressed = false,
}: PressableStateCallbackType & { hovered?: boolean }) {
  return [
    styles.quickActionBtn,
    hovered && styles.quickActionBtnHovered,
    pressed && styles.quickActionBtnPressed,
  ];
}

function quickIconBtnStyle({
  hovered = false,
  pressed = false,
}: PressableStateCallbackType & { hovered?: boolean }) {
  return [
    styles.quickIconBtn,
    hovered && styles.quickActionBtnHovered,
    pressed && styles.quickActionBtnPressed,
  ];
}

function kebabTriggerStyle({
  hovered = false,
}: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.kebabTrigger, hovered && styles.kebabTriggerHovered];
}

const styles = StyleSheet.create((theme) => ({
  // Static color holder for the dynamic provider icon (compliant idiom).
  providerIcon: {
    color: theme.colors.foregroundMuted,
  },
  rowContainer: {
    position: "relative",
  },
  card: {
    backgroundColor: theme.colors.surface1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.xl,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3.5],
    gap: theme.spacing[2],
  },
  cardHovered: {
    backgroundColor: theme.colors.surface2,
    borderColor: theme.colors.border,
  },
  cardPressed: {
    backgroundColor: theme.colors.surface3,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  titleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  leading: {
    width: PROVIDER_ICON_SIZE,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  promptPreview: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 19,
    paddingLeft: PROVIDER_ICON_SIZE + theme.spacing[2],
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[1.5],
    paddingLeft: PROVIDER_ICON_SIZE + theme.spacing[2],
  },
  target: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  metaDot: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  metaText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
  },
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    flexShrink: 0,
  },
  quickActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  quickIconBtn: {
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing[1.5],
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  quickActionBtnHovered: {
    backgroundColor: theme.colors.surface3,
    borderColor: theme.colors.border,
  },
  quickActionBtnPressed: {
    opacity: 0.85,
  },
  quickActionText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  kebabTrigger: {
    padding: theme.spacing[1],
    borderRadius: theme.borderRadius.base,
  },
  kebabTriggerHovered: {
    backgroundColor: theme.colors.surface2,
  },
}));
