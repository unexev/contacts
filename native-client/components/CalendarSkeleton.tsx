import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useI18n } from '../utils/i18n';
import { useTheme } from '../utils/theme';
import { useSkeletonPulse } from './useSkeletonPulse';

/** Placeholder shaped like the month grid while the birthdays load. */
export default function CalendarSkeleton() {
  const { colors } = useTheme();
  const { t } = useI18n();
  const opacity = useSkeletonPulse();

  return (
    <View style={styles.grid} accessible accessibilityRole="progressbar" accessibilityLabel={t.config.loading} importantForAccessibility="yes">
      {[0, 1, 2, 3, 4].map((row) => (
        <Animated.View key={row} style={[styles.row, { opacity }]}>
          {[0, 1, 2, 3, 4, 5, 6].map((day) => (
            <View key={day} style={styles.cell}>
              <View style={[styles.dot, { backgroundColor: colors.border }]} />
            </View>
          ))}
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { paddingHorizontal: 12, paddingTop: 8 },
  row: { flexDirection: 'row' },
  cell: { flex: 1, height: 52, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 32, height: 32, borderRadius: 16 },
});
