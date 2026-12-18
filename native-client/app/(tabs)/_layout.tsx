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
  const { isDesktop, isMobile, isWide, isCompact, width, height } = useResponsive();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const isWeb = Platform.OS === 'web';
  // Big desktop windows get the navigation as a left sidebar; upright tablets get a rail instead of a stretched bottom bar.
  const sideNav = isWide && width >= 1100;
  const rail = sideNav || (!isWide && !isMobile);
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
        headerStyle: { backgroundColor: colors.bg, ...(isCompact && { height: 44 }) },
        // Screens narrower than the window (calendar on desktop) would show the navigator's default white.
        sceneStyle: { backgroundColor: colors.bg },
        headerTitleStyle: { color: colors.text, fontWeight: '700', ...(isCompact && { fontSize: 16 }) },
        // On desktop the content is a centred column, so a left-pinned title sat far from it.
        headerTitleAlign: isWide ? 'center' : undefined,
        // With the tabs on top they already clear the status bar; the header must not add it again.
        ...(isWide && { headerStatusBarHeight: 0 }),
        tabBarPosition: sideNav ? 'left' : isWide ? 'top' : rail ? 'left' : 'bottom',
        // Material rail: icon over label, pill behind the active icon.
        ...(sideNav && { tabBarVariant: 'material' as const, tabBarLabelPosition: 'below-icon' as const }),
        // Labels follow the system font scale; the bar only has a minHeight so it grows with them.
        tabBarAllowFontScaling: true,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: isWide && !sideNav ? {
          ...styles.tabBarTop,
          backgroundColor: colors.surface,
          borderBottomColor: colors.border,
          paddingTop: insets.top,
          ...(isCompact && { height: 40 + insets.top }),
        } : rail ? {
          ...(sideNav && { width: 96, paddingStart: 6, paddingEnd: 6, paddingTop: Math.max(16, height / 2 - 120) }), // items centred vertically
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
        tabBarLabelStyle: sideNav
          ? { fontSize: 12, fontWeight: '500' }
          : isWide
          ? { fontSize: 13, fontWeight: '600' }
          : { fontSize: 12, fontWeight: '500', marginBottom: 2 },
        tabBarIconStyle: isWide ? { marginBottom: 0 } : undefined,
        tabBarItemStyle: isWide ? { paddingVertical: isCompact ? 0 : 8 } : undefined,
        ...(isCompact && { tabBarIconStyle: { marginBottom: 0, transform: [{ scale: 0.85 }] } }),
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
