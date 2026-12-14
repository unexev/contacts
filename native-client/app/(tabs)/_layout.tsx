import { Ionicons } from '@expo/vector-icons';
import { Tabs, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { PixelRatio, Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../../utils/i18n';
import { useResponsive } from '../../utils/responsive';
import { useTheme } from '../../utils/theme';

export default function TabsLayout() {
  const { t } = useI18n();
  const { isDesktop, isMobile } = useResponsive();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const isWeb = Platform.OS === 'web';
  const rail = !(isDesktop && isWeb) && !isMobile; // tablets: navigation rail instead of a stretched bottom bar
  const router = useRouter();

  // Desktop: Ctrl/Cmd+1..3 switch tabs.
  useEffect(() => {
    if (!(isDesktop && isWeb) || typeof document === 'undefined') return;
    const routes = ['/', '/calendar', '/menu'] as const;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const target = routes[Number(e.key) - 1];
      if (!target) return;
      e.preventDefault();
      router.navigate(target);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isDesktop, isWeb, router]);

  return (
    <Tabs
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.bg },
        // Screens narrower than the window (calendar on desktop) would show the navigator's default white.
        sceneStyle: { backgroundColor: colors.bg },
        headerTitleStyle: { color: colors.text, fontWeight: '700' },
        // On desktop the content is a centred column, so a left-pinned title sat far from it.
        headerTitleAlign: isDesktop && isWeb ? 'center' : undefined,
        tabBarPosition: isDesktop && isWeb ? 'top' : rail ? 'left' : 'bottom',
        // Labels follow the system font scale; the bar only has a minHeight so it grows with them.
        tabBarAllowFontScaling: true,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: isDesktop && isWeb ? {
          ...styles.tabBarTop,
          backgroundColor: colors.surface,
          borderBottomColor: colors.border,
          paddingTop: insets.top,
        } : rail ? {
          backgroundColor: colors.surface,
          borderRightColor: colors.border,
          borderRightWidth: StyleSheet.hairlineWidth,
        } : {
          ...styles.tabBarBottom,
          // Fixed height ignores the font scale, so the label ran into the gesture bar at large sizes.
          height: Math.round(56 * Math.max(1, PixelRatio.getFontScale())) + insets.bottom,
          paddingBottom: insets.bottom,
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
        tabBarLabelStyle: isDesktop && isWeb
          ? { fontSize: 13, fontWeight: '600' }
          : { fontSize: 12, fontWeight: '500', marginBottom: 2 },
        tabBarIconStyle: isDesktop && isWeb ? { marginBottom: 0 } : undefined,
        tabBarItemStyle: isDesktop && isWeb ? { paddingVertical: 8 } : undefined,
      }}
    >
      <Tabs.Screen name="index" options={{
        headerTitle: t.tabs.contacts,
        tabBarLabel: t.tabs.contacts,
        tabBarIcon: ({ focused, color, size }) => (
          <Ionicons name={focused ? 'person-circle' : 'person-circle-outline'} size={size} color={color} />
        ),
      }} />
      <Tabs.Screen name="calendar" options={{
        headerTitle: t.tabs.calendar,
        tabBarLabel: t.tabs.calendar,
        tabBarIcon: ({ focused, color, size }) => (
          <Ionicons name={focused ? 'calendar' : 'calendar-outline'} size={size} color={color} />
        ),
      }} />
      <Tabs.Screen name="menu" options={{
        headerTitle: t.tabs.menu,
        tabBarLabel: t.tabs.menu,
        tabBarIcon: ({ focused, color, size }) => (
          <Ionicons name={focused ? 'ellipsis-horizontal-circle' : 'ellipsis-horizontal-circle-outline'} size={size} color={color} />
        ),
      }} />
      <Tabs.Screen name="sync" options={{
        href: null,
        headerTitle: t.tabs.sync,
      }} />
      <Tabs.Screen name="config" options={{
        href: null,
        headerTitle: t.config.title,
      }} />
      <Tabs.Screen name="notifications" options={{
        href: null,
        headerTitle: t.tabs.notifications,
      }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBarTop: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(60,60,67,0.2)',
    backgroundColor: '#fff',
  },
  tabBarBottom: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(60,60,67,0.2)',
    backgroundColor: '#fff',
  },
});
