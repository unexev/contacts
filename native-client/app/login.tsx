// Web and desktop (Tauri). The browser also offers Google via Firebase signInWithPopup;
// the desktop app signs in with email + password only.
import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import EmailLoginForm from '../components/EmailLoginForm';
import { GOOGLE_SIGN_IN_ENABLED, useAuth } from '../utils/authContext';
import { isTauri } from '../utils/db';
import { useTheme } from '../utils/theme';
import { useI18n } from '../utils/i18n';

export default function LoginScreen() {
  const { t } = useI18n();
  const { isAuthenticated, loading, signIn, continueAsGuest } = useAuth();
  const router = useRouter();
  const { colors } = useTheme();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const showGoogle = GOOGLE_SIGN_IN_ENABLED && !isTauri();

  useEffect(() => {
    if (!loading && isAuthenticated) router.replace('/');
  }, [isAuthenticated, loading]);

  const handleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await signIn();
    } catch (e: any) {
      setError(e.message ?? t.login.signInError);
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = async () => {
    await continueAsGuest();
  };

  if (loading) {
    return <View style={[styles.center, { backgroundColor: colors.bg }]}><ActivityIndicator size="large" color={colors.accent} /></View>;
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.card, { backgroundColor: colors.surface, shadowOpacity: 0, elevation: 0, borderWidth: 1, borderColor: colors.border }]}>
        <Image source={require('../assets/images/icon.png')} style={styles.brandIcon} accessibilityIgnoresInvertColors />

        <Text style={[styles.title, { color: colors.text }]}>{t.login.title}</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t.login.subtitle}</Text>
        <EmailLoginForm onError={setError} />
        {showGoogle && (
          <>
            <Text style={[styles.googleHint, { color: colors.textSecondary }]}>{t.login.orDivider}</Text>
            <Pressable
              style={[styles.secondaryBtn, { backgroundColor: colors.fill, borderColor: colors.separator }, busy && styles.btnDisabled]}
              onPress={handleSignIn}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={t.login.continueWithGoogle}
              accessibilityState={{ disabled: busy, busy }}
            >
              {busy
                ? <ActivityIndicator color={colors.text} />
                : <Text style={[styles.secondaryBtnText, { color: colors.text }]}>{t.login.continueWithGoogle}</Text>}
            </Pressable>
            <Text style={[styles.googleHint, { color: colors.textSecondary }]}>{t.login.enableBackup}</Text>
          </>
        )}
        {!showGoogle && (
          <View style={styles.dividerRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={[styles.dividerLine, { backgroundColor: colors.separator }]} />
            <Text style={[styles.dividerText, { color: colors.textSecondary }]}>{t.login.orDivider}</Text>
            <View style={[styles.dividerLine, { backgroundColor: colors.separator }]} />
          </View>
        )}
        <Pressable style={[styles.guestBtn, { borderColor: colors.separator }]} onPress={handleGuest} accessibilityRole="button">
          <Text style={[styles.guestBtnText, { color: colors.accent }]}>{t.login.continueAsGuest}</Text>
        </Pressable>
        {error && <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[styles.error, { color: colors.destructiveText }]}>{error}</Text>}
      </View>
      <Text style={[styles.disclaimer, { color: colors.textSecondary }]}>{t.login.disclaimer}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: {
    backgroundColor: '#fff', borderRadius: 16, padding: 32,
    width: '100%', maxWidth: 400, alignItems: 'center',
  },
  brandIcon: { width: 64, height: 64, borderRadius: 14, marginBottom: 14 },
  title: { fontSize: 24, fontWeight: '700', color: '#000', marginBottom: 6 },
  subtitle: { fontSize: 14, color: '#6C6C70', textAlign: 'center', marginBottom: 24 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%', marginVertical: 10 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerText: { fontSize: 12 },
  secondaryBtn: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 14, paddingHorizontal: 24, width: '100%', alignItems: 'center', marginBottom: 6, minHeight: 44, justifyContent: 'center' },
  btnDisabled: { opacity: 0.6 },
  secondaryBtnText: { fontSize: 16, fontWeight: '600' },
  googleHint: { fontSize: 12, color: '#6C6C70', textAlign: 'center', marginBottom: 16 },
  guestBtn: { width: '100%', alignItems: 'center', borderWidth: 1, borderRadius: 10, minHeight: 48, justifyContent: 'center', marginTop: 4 },
  guestBtnText: { color: '#0066D6', fontSize: 15, fontWeight: '600' },
  error: { color: '#FF3B30', fontSize: 13, textAlign: 'center', marginBottom: 12 },
  disclaimer: { fontSize: 12, color: '#6C6C70', textAlign: 'center', marginTop: 16, maxWidth: 400 },
});
