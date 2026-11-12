import { addDays, addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, parse, startOfMonth, startOfWeek } from "date-fns";
import * as Haptics from "expo-haptics";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Move, X } from "lucide-react-native";
import { useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputInstance } from "react-native";
import { router } from "expo-router";
import { Button, Caption, Checkbox, IconButton, Segmented, Text } from "./ui";
import type { Agenda, AgendaItem } from "~/lib/due-agenda";
import { fonts, useTheme } from "~/lib/theme";

/** A due moment as tasks store it: `yyyy-MM-dd` and `HH:mm`, or "". */
export type Due = { date: string; time: string };

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const key = (date: Date) => format(date, "yyyy-MM-dd");
const fromKey = (value: string) => parse(value, "yyyy-MM-dd", new Date());

/**
 * The month calendar in a card in the middle of the screen, as in the To-do app.
 * With an `agenda`, days with something else due carry a dot, and the day
 * tapped lists what's due on it, each movable to another day or off the
 * calendar; the tapped day is kept with Done.
 */
export function CalendarDialog({
  open,
  value,
  agenda,
  onPick,
  onClose,
}: {
  open: boolean;
  value: string;
  agenda?: Agenda;
  onPick: (date: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={open} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {/* Behind the card, not around it: a touchable around the card would
            take the touches its scrolling agenda needs. */}
        <Pressable accessibilityLabel="Close the calendar" onPress={onClose} style={StyleSheet.absoluteFill} />
        {/* Keyed so each opening starts on the chosen day's month. */}
        {open && <Month key={value} value={value} agenda={agenda} onPick={onPick} onClose={onClose} />}
      </View>
    </Modal>
  );
}

function Month({ value, agenda, onPick, onClose }: { value: string; agenda?: Agenda; onPick: (date: string) => void; onClose: () => void }) {
  const theme = useTheme();
  const today = key(new Date());
  const [month, setMonth] = useState(() => (value ? fromKey(value) : new Date()));
  // The day picked so far; with an agenda it's kept only on Done.
  const [picked, setPicked] = useState(value);
  // The day whose agenda is listed: the last one tapped.
  const [shown, setShown] = useState(value || today);
  // The agenda item waiting for a new day: the next day tapped moves it.
  const [moving, setMoving] = useState<AgendaItem | null>(null);
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) });
  const weeks = Array.from({ length: days.length / 7 }, (_, index) => days.slice(index * 7, index * 7 + 7));
  const busy = new Set(agenda?.items.map((item) => key(item.date)));
  const listed = agenda?.items.filter((item) => key(item.date) === shown).sort((a, b) => a.date.getTime() - b.date.getTime()) ?? [];
  const shift = (amount: number) => {
    void Haptics.selectionAsync();
    setMonth(addMonths(month, amount));
  };
  const tap = (id: string) => {
    void Haptics.selectionAsync();
    if (!agenda) return onPick(id);
    setShown(id);
    if (!moving) return setPicked(id);
    agenda.onMove(moving, fromKey(id));
    setMoving(null);
  };

  return (
    <View style={[styles.card, { borderColor: theme.hairline, backgroundColor: theme.card }]}>
      <Caption style={{ paddingHorizontal: 20, paddingTop: 20, fontSize: 13 }}>{agenda && picked ? format(fromKey(picked), "EEE d MMM yyyy") : "Pick a date"}</Caption>
      <View style={styles.monthBar}>
        <IconButton icon={ChevronLeft} label="Previous month" onPress={() => shift(-1)} />
        <Text style={{ fontFamily: fonts.sansSemiBold, fontSize: 17 }}>{format(month, "MMMM yyyy")}</Text>
        <IconButton icon={ChevronRight} label="Next month" onPress={() => shift(1)} />
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((day, index) => (
          <Caption key={index} style={{ flex: 1, textAlign: "center", fontFamily: fonts.sansSemiBold }}>
            {day}
          </Caption>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={key(week[0])} style={styles.week}>
          {week.map((day) => {
            const id = key(day);
            const chosen = id === picked;
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityState={{ selected: chosen }}
                accessibilityLabel={`${format(day, "EEEE d MMMM")}${busy.has(id) ? ", something else is due" : ""}`}
                onPress={() => tap(id)}
                style={styles.day}
              >
                <View
                  style={[
                    styles.dayInk,
                    chosen ? { backgroundColor: theme.primary } : id === today ? { borderWidth: 1, borderColor: theme.primary } : null,
                    agenda && !chosen && id === shown && { backgroundColor: theme.muted },
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: fonts.sansMedium,
                      fontSize: 15,
                      color: chosen ? theme.primaryForeground : isSameMonth(day, month) ? theme.foreground : theme.mutedForeground,
                    }}
                  >
                    {format(day, "d")}
                  </Text>
                  {busy.has(id) && <View style={[styles.dot, { backgroundColor: chosen ? theme.primaryForeground : theme.accent }]} />}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
      {agenda && (
        <AgendaList
          items={listed}
          day={fromKey(shown)}
          moving={moving}
          onMove={setMoving}
          onClear={(item) => {
            void Haptics.selectionAsync();
            agenda.onClear(item);
            if (moving?.id === item.id) setMoving(null);
          }}
          onComplete={(item) => {
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            agenda.onComplete(item);
            if (moving?.id === item.id) setMoving(null);
          }}
          onOpen={(item) => {
            // The calendar closes first, so the note opens on top.
            onClose();
            if (item.noteId) router.push({ pathname: "/note/[id]", params: { id: item.noteId } });
          }}
        />
      )}
      <View style={styles.footer}>
        <Button label="Today" variant="ghost" size="sm" onPress={() => tap(today)} />
        <View style={{ flexDirection: "row", gap: 4 }}>
          <Button label="Cancel" variant="ghost" size="sm" onPress={onClose} />
          {agenda && <Button label="Done" size="sm" onPress={() => (picked && picked !== value ? onPick(picked) : onClose())} />}
        </View>
      </View>
    </View>
  );
}

/** What else is due on the day tapped, each movable to another day or off the calendar. */
function AgendaList({
  items,
  day,
  moving,
  onMove,
  onClear,
  onComplete,
  onOpen,
}: {
  items: AgendaItem[];
  day: Date;
  moving: AgendaItem | null;
  onMove: (item: AgendaItem | null) => void;
  onClear: (item: AgendaItem) => void;
  onComplete: (item: AgendaItem) => void;
  onOpen: (item: AgendaItem) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.agenda, { borderTopColor: theme.hairline }]}>
      <Caption accessibilityLiveRegion="polite" numberOfLines={1} style={{ fontSize: 12, paddingHorizontal: 8, paddingBottom: 4 }}>
        {moving ? `Tap a new day for “${moving.title}”.` : `Also due on ${format(day, "EEE d MMM")}`}
      </Caption>
      {items.length ? (
        // Rows share one height, so three fit before the list scrolls.
        <ScrollView style={{ maxHeight: 168 }} nestedScrollEnabled>
          {items.map((item) => {
            const active = moving?.id === item.id;
            return (
              <View key={item.id} style={[styles.agendaRow, active && { backgroundColor: theme.muted }]}>
                {item.accent && <View style={[styles.agendaAccent, { backgroundColor: item.accent }]} />}
                <Checkbox size={20} checked={false} label={`Tick off “${item.title}”`} onChange={() => onComplete(item)} />
                <Pressable
                  disabled={!item.noteId}
                  accessibilityRole={item.noteId ? "link" : undefined}
                  accessibilityHint={item.noteId ? "Opens its note" : undefined}
                  onPress={() => onOpen(item)}
                  style={{ flex: 1, minWidth: 0 }}
                >
                  <Text numberOfLines={1} style={{ fontFamily: fonts.sansMedium, fontSize: 14 }}>
                    {item.title}
                  </Text>
                  <Caption numberOfLines={1} style={{ fontSize: 12 }}>
                    {item.source}
                  </Caption>
                </Pressable>
                {item.hasTime && <Caption style={{ fontSize: 12, fontVariant: ["tabular-nums"] }}>{format(item.date, "HH:mm")}</Caption>}
                <Pressable
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Move “${item.title}” to another day`}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onMove(active ? null : item);
                  }}
                  style={[styles.agendaButton, active && { backgroundColor: theme.card }]}
                >
                  <Move size={16} color={active ? theme.foreground : theme.mutedForeground} />
                </Pressable>
                <Pressable
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove the due date from “${item.title}”`}
                  onPress={() => onClear(item)}
                  style={styles.agendaButton}
                >
                  <X size={16} color={theme.mutedForeground} />
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      ) : (
        <Caption style={{ fontSize: 13, paddingHorizontal: 8, paddingVertical: 8 }}>Nothing else is due that day.</Caption>
      )}
    </View>
  );
}

const QUICK = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "Next week", days: 7 },
];

/** Due date and optional time: quick days, the app's calendar, and a typed time. */
export function DueFields({ value, onChange, disabled, agenda }: { value: Due; onChange: (due: Due) => void; disabled?: boolean; agenda?: Agenda }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const quick = QUICK.find((option) => key(addDays(new Date(), option.days)) === value.date)?.label ?? "";
  return (
    <View style={{ gap: 12 }} pointerEvents={disabled ? "none" : "auto"}>
      <Segmented
        value={quick}
        onChange={(label) => {
          const date = key(addDays(new Date(), QUICK.find((option) => option.label === label)!.days));
          onChange(date === value.date ? { date: "", time: "" } : { ...value, date });
        }}
        options={QUICK.map((option) => ({ value: option.label, label: option.label }))}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setOpen(true)}
          style={({ pressed }) => [styles.control, { borderColor: theme.controlBorder, backgroundColor: theme.card, opacity: pressed ? 0.7 : 1 }]}
        >
          <CalendarDays size={15} color={theme.mutedForeground} />
          <Text style={{ fontFamily: fonts.sansMedium, fontSize: 13 }}>{value.date ? format(fromKey(value.date), "EEE d MMM yyyy") : "Pick a date"}</Text>
        </Pressable>
        {value.date ? <TimeField value={value.time} onChange={(time) => onChange({ ...value, time })} /> : null}
        {value.date ? (
          <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear due date" onPress={() => onChange({ date: "", time: "" })} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <X size={14} color={theme.mutedForeground} />
            <Caption style={{ fontSize: 13 }}>clear</Caption>
          </Pressable>
        ) : null}
      </View>
      <CalendarDialog
        open={open}
        value={value.date}
        agenda={agenda}
        onPick={(date) => {
          setOpen(false);
          onChange({ ...value, date });
        }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

const digits = (raw: string) => raw.replace(/\D/g, "").slice(0, 2);

/** Hour and minutes in their own boxes; saved once both read as a time, cleared when both are empty. */
function TimeField({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  const theme = useTheme();
  const [hh, setHh] = useState(value.slice(0, 2));
  const [mm, setMm] = useState(value.slice(3, 5));
  const [error, setError] = useState("");
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setHh(value.slice(0, 2));
    setMm(value.slice(3, 5));
  }
  const minutes = useRef<TextInputInstance>(null);

  const commit = (h = hh, m = mm) => {
    if (!h && !m) {
      setError("");
      if (value) onChange("");
      return;
    }
    if (!h || !m) return setError("Enter both the hour and the minutes.");
    if (Number(h) > 23) return setError("Hours go from 00 to 23.");
    if (Number(m) > 59) return setError("Minutes go from 00 to 59.");
    setError("");
    const time = `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
    if (time !== value) onChange(time);
  };
  const box = [styles.timeBox, { color: theme.foreground, backgroundColor: theme.card, borderColor: error ? theme.destructive : theme.controlBorder }];
  const shared = {
    placeholderTextColor: theme.mutedForeground,
    selectionColor: theme.accent,
    keyboardType: "number-pad",
    selectTextOnFocus: true,
    maxLength: 2,
    textAlign: "center",
    style: box,
  } as const;

  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Clock size={15} color={theme.mutedForeground} />
        <TextInput
          {...shared}
          value={hh}
          accessibilityLabel="Hour"
          placeholder="HH"
          onChangeText={(text) => {
            const next = digits(text);
            setHh(next);
            setError("");
            if (next.length === 2) minutes.current?.focus();
          }}
          onBlur={() => mm && commit()}
          onSubmitEditing={() => commit()}
        />
        <Text style={{ fontFamily: fonts.sansSemiBold, color: theme.mutedForeground }}>:</Text>
        <TextInput
          {...shared}
          ref={minutes}
          value={mm}
          accessibilityLabel="Minutes"
          placeholder="MM"
          onChangeText={(text) => {
            const next = digits(text);
            setMm(next);
            setError("");
            if (next.length === 2 && hh) commit(hh, next);
          }}
          onBlur={() => commit()}
          onSubmitEditing={() => commit()}
        />
      </View>
      {error ? <Text style={{ fontSize: 12, color: theme.destructive }}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, backgroundColor: "rgba(0,0,0,0.5)" },
  card: { width: "100%", maxWidth: 400, borderRadius: 28, borderWidth: 1, paddingBottom: 12 },
  monthBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  week: { flexDirection: "row", paddingHorizontal: 12, paddingVertical: 2 },
  day: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center" },
  dayInk: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 16 },
  dot: { position: "absolute", bottom: 4, width: 4, height: 4, borderRadius: 2 },
  agenda: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 8, paddingTop: 10, paddingHorizontal: 12 },
  agendaRow: { height: 56, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, paddingLeft: 12, paddingRight: 4 },
  agendaAccent: { position: "absolute", left: 2, top: 10, bottom: 10, width: 3, borderRadius: 2 },
  agendaButton: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingTop: 4 },
  control: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 14, borderWidth: 1, paddingHorizontal: 12 },
  timeBox: { width: 56, height: 48, borderRadius: 14, borderWidth: 1, fontFamily: fonts.sansMedium, fontSize: 15, paddingVertical: 0, includeFontPadding: false },
});
