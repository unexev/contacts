import { Ionicons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import CalendarSkeleton from '../../components/CalendarSkeleton';
import ContactDetailView from '../../components/contact/ContactDetailView';
import { displayName, MONTH_NAMES_EN, MONTH_NAMES_ES, parseBirthdate, toDisplay } from '../../utils/contactUtils';
import { useContacts } from '../../utils/context';
import type { PartnershipAnniversary } from '../../utils/contactsTypes';
import { anniversaryDay } from '../../utils/partnerships';
import { type T, useI18n } from '../../utils/i18n';
import { useResponsive } from '../../utils/responsive';
import { useTheme } from '../../utils/theme';

interface AnniversaryEntry {
  contact_id: string;
  name: string;
  partner: string;
  years: number;
}

interface BirthdayEntry {
  contact_id: string;
  first_name: string;
  middle_name?: string;
  surname: string;
  birthYear: number;
}

const DAY_HEADERS = (t: T['calendar']): string[] => [
  t.dowSun, t.dowMon, t.dowTue, t.dowWed, t.dowThu, t.dowFri, t.dowSat,
];

export default function CalendarScreen() {
  const { lang, t } = useI18n();
  const { contacts, contactsLoading, getAnniversaries, fetchContacts } = useContacts();
  const router = useRouter();
  const { width, height, isDesktop: wideWindow, isTablet: tabletWidth, isWide, r } = useResponsive();
  const isDesktop = wideWindow || isWide;
  const isTablet = tabletWidth && !isWide;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth() + 1);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  // Web/desktop with room: the day's people sit beside the calendar, and a pick swaps them for the contact card.
  const sidePanel = Platform.OS === 'web' && isWide && width >= 1100;
  const [sideContactId, setSideContactId] = useState<string | null>(null);

  const MONTH_NAMES = lang === 'es' ? MONTH_NAMES_ES : MONTH_NAMES_EN;
  const monthLabel = (m: number) => MONTH_NAMES[m - 1].charAt(0).toUpperCase() + MONTH_NAMES[m - 1].slice(1);

  const birthdayMap = useMemo(() => {
    const map = new Map<string, BirthdayEntry[]>();
    for (const c of contacts) {
      if (!c.birthdate) continue;
      const parsed = parseBirthdate(c.birthdate);
      if (!parsed) continue;
      const key = `${parsed.month}-${parsed.day}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push({
        contact_id: c.contact_id,
        first_name: c.first_name,
        middle_name: c.middle_name,
        surname: c.surname,
        birthYear: parsed.year,
      });
    }
    return map;
  }, [contacts]);

  const [anniversaryRows, setAnniversaryRows] = useState<PartnershipAnniversary[]>([]);
  // Tab screens stay mounted: re-read when the screen regains focus so a partner added elsewhere shows up.
  useFocusEffect(useCallback(() => {
    let active = true;
    getAnniversaries(viewMonth).then(rows => { if (active) setAnniversaryRows(rows); });
    return () => { active = false; };
  }, [viewMonth, contacts, getAnniversaries]));

  // Started this year or later: nothing to celebrate yet.
  const anniversaryMap = useMemo(() => {
    const map = new Map<number, AnniversaryEntry[]>();
    for (const a of anniversaryRows) {
      const day = anniversaryDay(a.start_date, viewYear);
      const years = viewYear - Number(a.start_date.slice(0, 4));
      if (day === null || years <= 0) continue;
      if (!map.has(day)) map.set(day, []);
      map.get(day)!.push({ contact_id: a.contact_id, name: `${toDisplay(a.first_name)} ${toDisplay(a.surname)}`.trim(), partner: a.partner_name, years });
    }
    return map;
  }, [anniversaryRows, viewYear]);
  const getAnniversaryEntries = (day: number) => anniversaryMap.get(day) ?? [];

  const getBirthdays = (day: number) => birthdayMap.get(`${viewMonth}-${day}`) ?? [];
  const monthlyBirthdaysTotal = useMemo(
    () => Array.from(birthdayMap.entries())
      .filter(([key]) => key.startsWith(`${viewMonth}-`))
      .reduce((acc, [, entries]) => acc + entries.length, 0),
    [birthdayMap, viewMonth]
  );

  const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
  const firstDow = new Date(viewYear, viewMonth - 1, 1).getDay();

  const prevMonth = () => {
    if (viewMonth === 1) { setViewMonth(12); setViewYear(y => y - 1); }
    else setViewMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 12) { setViewMonth(1); setViewYear(y => y + 1); }
    else setViewMonth(m => m + 1);
  };

  // Container max widths mirror the layout wrapper below; 24 = grid horizontal padding (12 + 12).
  const containerWidth = Math.min(width, isDesktop ? 600 : isTablet ? 680 : width);
  const fitWidth = Math.floor((containerWidth - 24) / 7);
  // A phone held sideways is short: shrink the cells so the whole month fits, but keep them tappable.
  const short = isWide && Platform.OS !== 'web';
  const cellSize = short ? Math.min(fitWidth, Math.max(44, Math.floor((height - 200) / 6))) : fitWidth;

  const cells: (number | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const rows: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));

  const isToday = (day: number) =>
    day === today.getDate() &&
    viewMonth === today.getMonth() + 1 &&
    viewYear === today.getFullYear();

  const openDay = (day: number) => {
    if (getBirthdays(day).length === 0 && getAnniversaryEntries(day).length === 0) return;
    setSelectedDay(day);
    setSideContactId(null);
    if (!sidePanel) setModalVisible(true);
  };

  const selectedBirthdays = selectedDay ? getBirthdays(selectedDay) : [];
  const selectedAnniversaries = selectedDay ? getAnniversaryEntries(selectedDay) : [];

  const dayRows = (onPick: (contactId: string) => void) => (
    <>
    {selectedBirthdays.map(e => {
      const age = viewYear - e.birthYear;
      return (
        <Pressable accessibilityRole="button"
          key={e.contact_id}
          style={[styles.contactRow, { borderBottomColor: colors.separatorFine }]}
          onPress={() => onPick(e.contact_id)}
        >
          <Ionicons name="gift-outline" size={24} color={colors.accent} style={styles.cakeIcon} />
          <View style={styles.contactInfo}>
            <Text style={[styles.contactName, { color: colors.text }]} numberOfLines={1}>{displayName(e)}</Text>
            <Text style={[styles.contactAge, { color: colors.textSecondary }]}>
              {t.calendar.turnsAge(age)}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
        </Pressable>
      );
    })}
    {selectedAnniversaries.map(a => (
      <Pressable accessibilityRole="button"
        key={`ann-${a.contact_id}-${a.partner}`}
        style={[styles.contactRow, { borderBottomColor: colors.separatorFine }]}
        onPress={() => onPick(a.contact_id)}
      >
        <Ionicons name="heart-outline" size={24} color={colors.accent} style={styles.cakeIcon} />
        <View style={styles.contactInfo}>
          <Text style={[styles.contactName, { color: colors.text }]} numberOfLines={2}>{t.calendar.anniversaryOf(a.name, a.partner, a.years)}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
      </Pressable>
    ))}
    </>
  );

  const calendar = (
    <View style={[
      styles.container,
      isTablet && !isDesktop && { maxWidth: 680, alignSelf: 'center' as const, width: '100%' },
      isDesktop && { maxWidth: short ? cellSize * 7 + 24 : 600, alignSelf: 'center' as const, width: '100%' },
      { backgroundColor: colors.bg },
      sidePanel && { alignSelf: 'stretch' as const },
    ]}>
      {/* sideways the tab already says Calendar; the navigator title would cost a week of dates */}
      <Stack.Screen options={{ headerShown: !short }} />
      <View style={[styles.header, short && { paddingVertical: 0 }, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={t.common.prevMonth} onPress={prevMonth} style={styles.navBtn} hitSlop={10}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={[styles.monthTitle, { color: colors.text }]}>{monthLabel(viewMonth)} {viewYear}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t.common.nextMonth} onPress={nextMonth} style={styles.navBtn} hitSlop={10}>
          <Ionicons name="chevron-forward" size={22} color={colors.text} />
        </Pressable>
      </View>

      <View style={[styles.dowRow, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        {DAY_HEADERS(t.calendar).map(d => (
          <View key={d} style={[styles.dowCell, { width: cellSize }]}>
            <Text style={[styles.dowText, { color: colors.textSecondary }]}>{d}</Text>
          </View>
        ))}
      </View>

      {contactsLoading ? <CalendarSkeleton /> : <ScrollView contentContainerStyle={styles.grid}>
        {rows.map((row, ri) => (
          <View key={ri} style={styles.row}>
            {row.map((day, ci) => {
              if (day === null) {
                return <View key={ci} style={[styles.cell, { width: cellSize, height: cellSize }]} />;
              }
              const birthdays = getBirthdays(day);
              const anniversaries = getAnniversaryEntries(day);
              const hasAnn = anniversaries.length > 0;
              const hasBday = birthdays.length > 0 || hasAnn;
              const todayCell = isToday(day);
              return (
                <Pressable accessibilityRole="button" accessibilityLabel={[String(day), birthdays.length ? t.calendar.hasBirthdays(birthdays.length) : '', hasAnn ? t.calendar.hasAnniversaries(anniversaries.length) : ''].filter(Boolean).join(', ')}
                  key={ci}
                  style={[
                    styles.cell,
                    { width: cellSize, height: cellSize },
                    todayCell && { backgroundColor: colors.accentFill },
                    hasBday && !todayCell && { backgroundColor: colors.cardBirthday, borderWidth: 1, borderColor: colors.cardBirthdayBorder },
                  ]}
                  onPress={() => openDay(day)}
                  android_ripple={hasBday ? { color: `${colors.birthdayDot}40`, borderless: true } : undefined}
                >
                  <Text style={[
                    styles.dayNum,
                    isDesktop && { fontSize: 16 },
                    { color: colors.text },
                    todayCell && { color: '#FFFFFF' },
                  ]}>
                    {day}
                  </Text>
                  {hasBday && (
                    <View style={styles.dotsRow}>
                      {birthdays.length > 0 && (
                        <Text style={[styles.countText, isDesktop && { fontSize: 12 }, { color: todayCell ? colors.birthdayDotToday : colors.birthdayDot }]}>{birthdays.length}</Text>
                      )}
                      {hasAnn && <Ionicons name="heart" size={9} color={todayCell ? colors.birthdayDotToday : colors.birthdayDot} />}
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>}

      {monthlyBirthdaysTotal > 0 && (
        <View style={[styles.legend, { borderTopColor: colors.separator, backgroundColor: colors.surface }]}>
          <View style={[styles.legendDot, { backgroundColor: colors.birthdayDot }]} />
          <Text style={[styles.legendText, { color: colors.textSecondary }]}>
            {t.calendar.hasBirthdays(monthlyBirthdaysTotal)}
          </Text>
        </View>
      )}

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <Pressable accessible={false} style={[styles.overlay, (isDesktop || isTablet) && styles.overlayCentered, { backgroundColor: colors.overlay }]} onPress={() => setModalVisible(false)}>
          <Pressable accessible={false} style={[styles.sheet, (isDesktop || isTablet) ? styles.sheetCentered : { paddingBottom: 32 + insets.bottom }, { backgroundColor: colors.surface }]} onPress={e => e.stopPropagation()}>
            <View style={[styles.sheetHandle, { backgroundColor: colors.separator }]} />
            <View style={[styles.sheetHeader, { borderBottomColor: colors.separatorFine }]}>
              <Text style={[styles.sheetTitle, { color: colors.text }]}>
                {selectedDay} {selectedDay ? monthLabel(viewMonth) : ''}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t.common.close} onPress={() => setModalVisible(false)} hitSlop={10}>
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
            <ScrollView>
              {dayRows(id => { setModalVisible(false); router.push(`/contact/${id}`); })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );

  if (!sidePanel) return calendar;

  return (
    <View style={[styles.splitRow, { backgroundColor: colors.bg }]}>
      {calendar}
      <View style={[styles.sidePane, { borderLeftColor: colors.border }]}>
        {sideContactId ? (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel={t.common.back} onPress={() => setSideContactId(null)} style={styles.sideBack} hitSlop={8}>
              <Ionicons name="chevron-back" size={20} color={colors.accent} />
              <Text style={[styles.sideBackText, { color: colors.accent }]}>{selectedDay} {monthLabel(viewMonth)}</Text>
            </Pressable>
            <ContactDetailView
              key={sideContactId}
              contactId={sideContactId}
              embedded
              onSelect={setSideContactId}
              onChanged={fetchContacts}
              onDeleted={() => { setSideContactId(null); fetchContacts(); }}
            />
          </>
        ) : selectedDay && (selectedBirthdays.length > 0 || selectedAnniversaries.length > 0) ? (
          <>
            <Text style={[styles.sideTitle, { color: colors.text }]} accessibilityRole="header">{selectedDay} {monthLabel(viewMonth)}</Text>
            <ScrollView>{dayRows(setSideContactId)}</ScrollView>
          </>
        ) : (
          <View style={styles.sideEmpty}>
            <Text style={{ color: colors.textSecondary }}>{t.calendar.selectDay}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f6f6f6' },
  splitRow: { flex: 1, flexDirection: 'row' },
  sidePane: { flex: 1, borderLeftWidth: StyleSheet.hairlineWidth },
  sideTitle: { fontSize: 20, fontWeight: '700', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12 },
  sideBack: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 16 },
  sideBackText: { fontSize: 15, fontWeight: '600' },
  sideEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14,
    backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#eee',
  },
  navBtn: { padding: 10, minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  monthTitle: { fontSize: 17, fontWeight: '700', color: '#222' },
  dowRow: {
    flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#eee',
  },
  dowCell: { alignItems: 'center' },
  dowText: { fontSize: 12, fontWeight: '600', color: '#999', textTransform: 'uppercase' },
  grid: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 16 },
  row: { flexDirection: 'row' },
  cell: { alignItems: 'center', justifyContent: 'center', borderRadius: 8, marginVertical: 3 },
  cellToday: { backgroundColor: '#1a73e8' },
  cellHasBday: { backgroundColor: '#E8F1FC', borderWidth: 1, borderColor: '#0066CC4D' },
  dayNum: { fontSize: 14, fontWeight: '600', color: '#333' },
  dayNumToday: { color: '#fff' },
  dayNumEmpty: { color: '#ccc', fontWeight: '400' },
  dotsRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 2 },
  countText: { fontSize: 11, fontWeight: '700', lineHeight: 13 },
  dotToday: { backgroundColor: '#fff' },
  legend: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#eee', backgroundColor: '#fff',
  },
  legendDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#0066CC' },
  legendText: { fontSize: 12, color: '#888' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  overlayCentered: { justifyContent: 'center', alignItems: 'center' },
  sheet: {
    backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    maxHeight: '65%', paddingBottom: 32,
  },
  sheetCentered: {
    borderRadius: 14, maxWidth: 480, width: '100%', maxHeight: '60%',
  },
  sheetHandle: {
    width: 36, height: 4, borderRadius: 2, backgroundColor: '#ddd',
    alignSelf: 'center', marginTop: 10, marginBottom: 4,
  },
  sheetHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: '#f0f0f0',
  },
  sheetTitle: { fontSize: 16, fontWeight: '700', color: '#222' },
  contactRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 14, paddingHorizontal: 18,
    borderBottomWidth: 1, borderBottomColor: '#f4f4f4',
  },
  cakeIcon: { marginRight: 14 },
  contactInfo: { flex: 1 },
  contactName: { fontSize: 15, fontWeight: '600', color: '#222' },
  contactAge: { fontSize: 12, color: '#888', marginTop: 2 },
});
