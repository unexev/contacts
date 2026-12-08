import React from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../utils/authContext';
import { useSkeletonPulse } from './useSkeletonPulse';
import { useI18n } from '../utils/i18n';
import { useTheme } from '../utils/theme';

const ROWS = [
  [140, 90], [110, 70], [160, 100], [120, 80], [150, 60], [100, 90], [130, 70], [145, 85],
];

/** Placeholder rows shaped like the contact list while it loads; still when motion is reduced. */
export default function ContactListSkeleton() {
  const { colors } = useTheme();
  const { t } = useI18n();
  const opacity = useSkeletonPulse();
  const block = { backgroundColor: colors.border };
  // With an account the only long wait is the first download.
  const { apiSession } = useAuth();
  const message = apiSession ? t.login.firstLoad : null;

  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={message ?? t.config.loading} importantForAccessibility="yes">
      {message && <Text style={[styles.message, { color: colors.textSecondary }]}>{message}</Text>}
      {ROWS.map(([nameWidth, lineWidth], i) => (
        <Animated.View key={i} style={[styles.row, { backgroundColor: colors.surface, opacity }]}>
          <View style={[styles.avatar, block]} />
          <View style={styles.lines}>
            <View style={[styles.line, block, { width: nameWidth }]} />
            <View style={[styles.line, styles.second, block, { width: lineWidth }]} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  message: { fontSize: 14, textAlign: 'center', paddingHorizontal: 24, paddingVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 68 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  lines: { flex: 1, gap: 8 },
  line: { height: 12, borderRadius: 6 },
  second: { height: 10 },
});
