import * as IntentLauncher from 'expo-intent-launcher';
import { Alert, Linking, Platform } from 'react-native';

/**
 * Both WhatsApp apps answer the same links, so Android silently opens whichever is the default.
 * Naming the package is the only way to reach a chosen one.
 * The packages must also be listed in the manifest queries (plugins/withWhatsAppQueries.js).
 */
export const WHATSAPP_PACKAGES = { whatsapp: 'com.whatsapp', whatsappBusiness: 'com.whatsapp.w4b' } as const;

const NEW_TASK = 0x10000000;

export type WhatsAppApp = keyof typeof WHATSAPP_PACKAGES;

export async function installedWhatsApps(): Promise<WhatsAppApp[]> {
  if (Platform.OS !== 'android') return [];
  const apps = Object.keys(WHATSAPP_PACKAGES) as WhatsAppApp[];
  const found = await Promise.all(apps.map((app) =>
    IntentLauncher.getApplicationIconAsync(WHATSAPP_PACKAGES[app]).then(Boolean, () => false)));
  return apps.filter((_, i) => found[i]);
}

export async function openWhatsAppIn(app: WhatsAppApp, url: string): Promise<void> {
  // NEW_TASK: the launcher starts "for result" and refuses another launch until that result arrives.
  // In its own task WhatsApp answers at once, and does not run stacked inside this app.
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: url, packageName: WHATSAPP_PACKAGES[app], flags: NEW_TASK });
}

interface ChooserText { title: string; whatsapp: string; whatsappBusiness: string; cancel: string; error: string; failed: string }

/** Opens a wa.me link, asking which app to use when both are installed. */
export async function openWhatsApp(url: string, text: ChooserText): Promise<void> {
  const apps = await installedWhatsApps();
  const report = () => Alert.alert(text.error, text.failed);
  if (apps.length === 0) return Linking.openURL(url).catch(report);
  if (apps.length === 1) return openWhatsAppIn(apps[0], url).catch(report);
  Alert.alert(text.title, undefined, [
    { text: text.cancel, style: 'cancel' },
    ...apps.map((app) => ({ text: text[app], onPress: () => { openWhatsAppIn(app, url).catch(report); } })),
  ], { cancelable: true });
}
