import { useCallback, useMemo, useReducer, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { ScheduleCadence } from "@getluna/protocol/schedule/types";
import type { ControlSize } from "@/components/ui/control-geometry";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { getSchedulesCopy } from "@/schedules/copy";
import {
  CADENCE_PRESET_OPTIONS,
  normalizeScheduleFormCadence,
} from "@/schedules/schedule-cadence-options";
import { getDeviceTimeZone } from "@/utils/device-timezone";
import { describeCron, validateCron } from "@/utils/schedule-format";

type CronCadence = Extract<ScheduleCadence, { type: "cron" }>;

type TimedPresetId = "daily-9" | "weekdays-9" | "mondays-9";
type EditorModeId = "every-minute" | "every-hour" | TimedPresetId | "custom";

const QUICK_TIMES = ["08:00", "09:00", "12:00", "18:00"] as const;

const TIMED_PRESET_DOW: Record<TimedPresetId, string> = {
  "daily-9": "*",
  "weekdays-9": "1-5",
  "mondays-9": "1",
};

export interface CadenceEditorProps {
  value: ScheduleCadence;
  onChange: (next: ScheduleCadence) => void;
  error?: string;
  size?: ControlSize;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function parseEditorMode(expression: string): { mode: EditorModeId; timeText: string } {
  const trimmed = expression.trim();
  if (trimmed === "* * * * *") {
    return { mode: "every-minute", timeText: "09:00" };
  }
  if (trimmed === "0 * * * *") {
    return { mode: "every-hour", timeText: "09:00" };
  }
  const match = trimmed.match(/^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+(\*|1-5|1)$/);
  if (match) {
    const minute = Number.parseInt(match[1], 10);
    const hour = Number.parseInt(match[2], 10);
    const dow = match[3];
    if (minute >= 0 && minute <= 59 && hour >= 0 && hour <= 23) {
      const timeText = `${pad2(hour)}:${pad2(minute)}`;
      if (dow === "*") return { mode: "daily-9", timeText };
      if (dow === "1-5") return { mode: "weekdays-9", timeText };
      if (dow === "1") return { mode: "mondays-9", timeText };
    }
  }
  return { mode: "custom", timeText: "09:00" };
}

function parseTimeInput(raw: string): { hour: number; minute: number } | null {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    return null;
  }
  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return { hour, minute };
}

function isTimedPreset(mode: EditorModeId): mode is TimedPresetId {
  return mode === "daily-9" || mode === "weekdays-9" || mode === "mondays-9";
}

function getCronPreview(expression: string, timezone: string, error: string | null): string | null {
  if (error || !expression) {
    return null;
  }
  return describeCron({ type: "cron", expression, timezone }) ?? expression;
}

function buildCronCadence(expression: string, timezone: string): CronCadence {
  return { type: "cron", expression, timezone };
}

export function CadenceEditor({ value, onChange, error, size = "md" }: CadenceEditorProps) {
  const copy = getSchedulesCopy();
  const deviceTimeZone = useMemo(getDeviceTimeZone, []);
  const normalizedValue = normalizeScheduleFormCadence(value, deviceTimeZone);
  const cronTimeZone = normalizedValue.timezone ?? deviceTimeZone;

  const initialParsed = useMemo(
    () => parseEditorMode(normalizedValue.expression),
    [normalizedValue.expression],
  );
  const [cronText, setCronText] = useState(() => normalizedValue.expression);
  const [forceCustom, setForceCustom] = useState(() => initialParsed.mode === "custom");
  const [timeText, setTimeText] = useState(() => initialParsed.timeText);
  const [fieldResetKey, bumpFieldResetKey] = useReducer((key: number) => key + 1, 0);

  const presetOptions = useMemo<SelectFieldOption<string>[]>(
    () => [
      ...CADENCE_PRESET_OPTIONS.map((option) => ({
        id: option.id,
        value: option.id,
        label: copy.presets[option.id] ?? option.label,
        testID: `schedule-cadence-preset-${option.id}`,
      })),
      {
        id: "custom",
        value: "custom",
        label: copy.customCron,
        testID: "schedule-cadence-preset-custom",
      },
    ],
    [copy.customCron, copy.presets],
  );

  const parsedMode = useMemo(() => parseEditorMode(cronText), [cronText]);
  const activeMode: EditorModeId = forceCustom ? "custom" : parsedMode.mode;

  const selectedDisplay = useMemo(() => {
    if (activeMode === "custom") {
      return { label: copy.customCron };
    }
    const presetLabel = copy.presets[activeMode];
    if (presetLabel) {
      return { label: presetLabel };
    }
    return { label: copy.customCron };
  }, [activeMode, copy.customCron, copy.presets]);

  const trimmedCron = cronText.trim();
  const localCronError = trimmedCron ? validateCron(trimmedCron) : null;
  const effectiveError = error ?? localCronError;
  const preview = getCronPreview(trimmedCron, cronTimeZone, effectiveError ?? null);

  const handlePresetChange = useCallback(
    (presetId: string) => {
      if (presetId === "custom") {
        setForceCustom(true);
        bumpFieldResetKey();
        return;
      }
      const preset = CADENCE_PRESET_OPTIONS.find((option) => option.id === presetId);
      if (!preset) {
        return;
      }
      setForceCustom(false);
      let nextExpr = preset.expression;
      if (isTimedPreset(presetId as EditorModeId)) {
        const parsedTime = parseTimeInput(timeText);
        if (parsedTime) {
          nextExpr = `${parsedTime.minute} ${parsedTime.hour} * * ${TIMED_PRESET_DOW[presetId as TimedPresetId]}`;
        } else {
          setTimeText("09:00");
        }
      }
      setCronText(nextExpr);
      bumpFieldResetKey();
      onChange(buildCronCadence(nextExpr, cronTimeZone));
    },
    [cronTimeZone, onChange, timeText],
  );

  const handleTimeChange = useCallback(
    (nextTime: string) => {
      setTimeText(nextTime);
      if (!isTimedPreset(activeMode)) {
        return;
      }
      const parsed = parseTimeInput(nextTime);
      if (!parsed) {
        return;
      }
      const nextExpr = `${parsed.minute} ${parsed.hour} * * ${TIMED_PRESET_DOW[activeMode]}`;
      setCronText(nextExpr);
      onChange(buildCronCadence(nextExpr, cronTimeZone));
    },
    [activeMode, cronTimeZone, onChange],
  );

  const handleCronChange = useCallback(
    (text: string) => {
      setCronText(text);
      onChange(buildCronCadence(text.trim(), cronTimeZone));
    },
    [cronTimeZone, onChange],
  );

  const handleSelectQuickTime = useCallback(
    (presetTime: string) => {
      handleTimeChange(presetTime);
      bumpFieldResetKey();
    },
    [handleTimeChange],
  );

  let feedback: ReactNode = null;
  if (effectiveError) {
    feedback = <Text style={styles.error}>{effectiveError}</Text>;
  } else if (preview) {
    feedback = <Text style={styles.preview}>{preview}</Text>;
  }

  return (
    <Field label={copy.cadenceLabel}>
      <View style={styles.stack}>
        <SelectField
          label={copy.cadenceLabel}
          value={activeMode}
          selectedDisplay={selectedDisplay}
          options={presetOptions}
          onChange={handlePresetChange}
          placeholder={copy.cadencePlaceholder}
          emptyText={copy.noCadencesFound}
          searchable={false}
          title={copy.cadenceLabel}
          size={size}
          triggerTestID="schedule-cadence-preset-trigger"
          field={false}
        />

        {isTimedPreset(activeMode) ? (
          <View style={styles.timeRow}>
            <Text style={styles.timeLabel}>{copy.timeLabel}</Text>
            <View style={styles.timeChips}>
              {QUICK_TIMES.map((presetTime) => (
                <QuickTimeChip
                  key={presetTime}
                  time={presetTime}
                  selected={timeText === presetTime}
                  onSelect={handleSelectQuickTime}
                />
              ))}
            </View>
            <View style={styles.timeInputWrap}>
              <FormTextInput
                size="sm"
                testID="cadence-time-input"
                accessibilityLabel={copy.timeLabel}
                initialValue={timeText}
                resetKey={`cadence-time-${fieldResetKey}`}
                onChangeText={handleTimeChange}
                placeholder="09:00"
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                style={styles.timeInput}
              />
            </View>
          </View>
        ) : null}

        {activeMode === "custom" ? (
          <FormTextInput
            size={size}
            testID="cadence-cron-expression"
            accessibilityLabel={copy.cronExpression}
            initialValue={cronText}
            resetKey={`cadence-cron-${fieldResetKey}`}
            onChangeText={handleCronChange}
            placeholder="0 9 * * *"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            style={styles.cronInput}
          />
        ) : null}

        {feedback}
      </View>
    </Field>
  );
}

function QuickTimeChip({
  time,
  selected,
  onSelect,
}: {
  time: string;
  selected: boolean;
  onSelect: (time: string) => void;
}) {
  const handlePress = useCallback(() => onSelect(time), [onSelect, time]);
  const chipStyle = useMemo(
    () => [styles.timeChip, selected ? styles.timeChipSelected : null],
    [selected],
  );
  return (
    <PressHighlight onPress={handlePress} style={chipStyle} accessibilityRole="button">
      <Text style={[styles.timeChipText, selected ? styles.timeChipTextSelected : null]}>
        {time}
      </Text>
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: {
    gap: theme.spacing[2],
  },
  timeRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  timeLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    marginRight: theme.spacing[1],
  },
  timeChips: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    flexWrap: "wrap",
  },
  timeChip: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  timeChipSelected: {
    borderColor: theme.colors.foreground,
    backgroundColor: theme.colors.surface3,
  },
  timeChipText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  timeChipTextSelected: {
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
  },
  timeInputWrap: {
    width: 76,
  },
  timeInput: {
    fontFamily: theme.fontFamily.mono,
    textAlign: "center",
  },
  cronInput: {
    fontFamily: theme.fontFamily.mono,
  },
  preview: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  error: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.palette.red[300],
  },
}));
