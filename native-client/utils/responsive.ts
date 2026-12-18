import { Platform, useWindowDimensions } from 'react-native';

export const BREAKPOINTS = {
  mobile: 640,
  tablet: 1024,
} as const;

export function useResponsive() {
  const { width, height } = useWindowDimensions();

  const isMobile = width < BREAKPOINTS.mobile;
  const isTablet = width >= BREAKPOINTS.mobile && width < BREAKPOINTS.tablet;
  const isDesktop = width >= BREAKPOINTS.tablet;
  const isLandscape = width > height;
  // Desktop layout (top tabs, list beside detail): wide web windows, and Android phones or tablets held sideways.
  const isWide = Platform.OS === 'web' ? isDesktop : isLandscape && !isMobile;

  // A phone held sideways is short: trim the chrome and rows. Tablets keep the regular sizes.
  const isCompact = Platform.OS !== 'web' && isWide && height < 600;

  const r = <T,>(mobile: T, tablet: T, desktop: T): T => {
    if (isDesktop) return desktop;
    if (isTablet) return tablet;
    return mobile;
  };

  const numCols = r(1, 2, 3);
  const contentMaxWidth = 1200;

  return { width, height, isMobile, isTablet, isDesktop, isLandscape, isWide, isCompact, r, numCols, contentMaxWidth };
}
