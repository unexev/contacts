import React from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { useI18n } from '../utils/i18n';
import { useTheme } from '../utils/theme';
import { useSkeletonPulse } from './useSkeletonPulse';

/** Placeholder shaped like the contact detail (name, three cards) while it loads. */
export default function ContactDetailSkeleton() {
  const { colors } = useTheme();
  const { t } = useI18n();
  const opacity = useSkeletonPulse();
  const block = { backgroundColor: colors.border };

  return (
    <ScrollView
      scrollEnabled={false}
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={styles.content}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t.config.loading}
      importantForAccessibility="yes"
    >
      <Animated.View style={[styles.header, { opacity }]}>
        <View style={[styles.name, block]} />
      </Animated.View>
      {[0, 1, 2].map((i) => (
        <Animated.View key={i} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, opacity }]}>
          <View style={[styles.line, block, { width: '40%', marginBottom: 14 }]} />
          <View style={[styles.line, block, { width: '75%', marginBottom: 10 }]} />
          <View style={[styles.line, block, { width: '60%' }]} />
        </Animated.View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16 },
  header: { alignItems: 'center', paddingVertical: 16 },
  name: { width: 180, height: 24, borderRadius: 8 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16 },
  line: { height: 12, borderRadius: 6 },
});
