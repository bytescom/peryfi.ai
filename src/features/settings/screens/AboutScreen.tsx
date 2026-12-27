import { Image, Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { Info, Copyright } from 'lucide-react-native';
import { Theme } from '@/constants/theme';
import { PageHeader } from '@/components/design';
import { AppConfig } from '@/constants/appConfig';

const MADE_BY = AppConfig.company;
const MADE_BY_URL = AppConfig.companyUrl;
const WEB_URL = AppConfig.webUrl;
const APP_ICON = require('../../../../assets/bg-free-icon.png');

const FEATURES = [
  { title: 'Track every transaction', desc: 'Log income and expenses, and sort them into categories.' },
  { title: 'Stay on budget', desc: 'Set limits per category and see how you are pacing.' },
  { title: 'Reach your goals', desc: 'Create savings goals and watch your progress build.' },
  { title: 'All accounts, one view', desc: 'Keep your accounts and balances together in one place.' },
  { title: 'Works offline', desc: 'Record transactions anywhere. Sync when you are connected.' },
];

export function AboutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const version = Constants.expoConfig?.version ?? '0.1.0';

  // 6% of screen width, clamped: 20px on small phones, up to 32px on large ones.
  const gutter = Math.min(32, Math.max(20, Math.round(width * 0.06)));

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: gutter, paddingBottom: 40 + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <PageHeader title="About" onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }} />

        <Image
          source={APP_ICON}
          style={styles.logoImage}
          resizeMode="contain"
          accessibilityLabel="peryfi.ai app icon"
        />
        <Text style={styles.name}>peryfi.ai</Text>
        <Text style={styles.motto}>Your money. Your clarity.</Text>
        <Text style={styles.version}>Version {version}</Text>

        <Text style={styles.intro}>
          peryfi.ai helps you track spending, stay on budget and save towards what matters, simply and
          without clutter.
        </Text>

        <Text style={styles.heading}>What you can do</Text>
        {FEATURES.map((f, i) => (
          <View key={f.title} style={[styles.row, i < FEATURES.length - 1 && styles.rowDivider]}>
            <Text style={styles.index}>{String(i + 1).padStart(2, '0')}</Text>
            <View style={styles.rowText}>
              <Text style={styles.featureTitle}>{f.title}</Text>
              <Text style={styles.featureDesc}>{f.desc}</Text>
            </View>
          </View>
        ))}

        <View style={styles.legal}>
          <View style={styles.noteRow}>
            <Info size={16} color={Theme.colors.textDusk} style={styles.noteIcon} />
            <Text style={styles.disclaimer}>
              peryfi.ai is a budgeting and tracking tool. It does not provide investment advice, banking
              services or loans.
            </Text>
          </View>

          <View style={styles.footerRow}>
            <Copyright size={13} color={Theme.colors.textSubtle} />
            <Text style={styles.footer}>
              {new Date().getFullYear()}{' '}
              {WEB_URL ? (
                <Text
                  style={styles.link}
                  accessibilityRole="link"
                  onPress={() => Linking.openURL(WEB_URL)}
                >
                  peryfi.ai
                </Text>
              ) : (
                <Text style={styles.footerStrong}>peryfi.ai</Text>
              )}
              {' and '}
              {MADE_BY_URL ? (
                <Text
                  style={styles.link}
                  accessibilityRole="link"
                  onPress={() => Linking.openURL(MADE_BY_URL)}
                >
                  {MADE_BY}
                </Text>
              ) : (
                <Text style={styles.footerStrong}>{MADE_BY}</Text>
              )}
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Theme.colors.background },
  content: {
    paddingTop: 8,
    paddingBottom: 40, // overridden inline with + insets.bottom
    width: '100%',
    maxWidth: 560, // keeps line length readable on tablets / foldables
    alignSelf: 'center',
  },

  logoImage: {
    width: 90,
    height: 90,
    marginTop: 8,
    marginLeft: -10,
    marginBottom: -6,
  },

  // Dark, heavy: brand name
  name: {
    fontFamily: Theme.font.extrabold,
    fontSize: 34,
    letterSpacing: -1,
    color: Theme.colors.primary,
    marginTop: 8,
  },
  // Accent: tagline
  motto: {
    fontFamily: Theme.font.semibold,
    fontSize: 15,
    color: Theme.colors.growthDeep,
    marginTop: 2,
  },
  // Muted, light: metadata
  version: {
    fontFamily: Theme.font.regular,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    marginTop: 6,
  },

  // Normal body: regular weight, softer than titles
  intro: {
    fontFamily: Theme.font.regular,
    fontSize: 15.5,
    lineHeight: 25,
    color: Theme.colors.textSteel,
    marginTop: 24,
  },

  // Small caps label
  heading: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: Theme.colors.textSubtle,
    marginTop: 32,
    marginBottom: 4,
  },
  row: { flexDirection: 'row', gap: 16, paddingVertical: 16 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: Theme.colors.border },
  index: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.growth,
    width: 22,
    paddingTop: 2,
  },
  rowText: { flex: 1 },
  // Dark: item titles
  featureTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.textDark,
  },
  // Normal: item descriptions (darker for contrast)
  featureDesc: {
    fontFamily: Theme.font.regular,
    fontSize: 13.5,
    lineHeight: 21,
    color: Theme.colors.textSteel,
    marginTop: 3,
  },

  // Legal block: divider on top, notes + copyright inside
  legal: {
    marginTop: 12,
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: Theme.colors.border,
    gap: 12,
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  noteIcon: {
    marginTop: 1.5,
  },
  disclaimer: {
    flex: 1,
    fontFamily: Theme.font.regular,
    fontSize: 12,
    lineHeight: 18,
    color: Theme.colors.textDusk,
  },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  footer: {
    fontFamily: Theme.font.regular,
    fontSize: 11.5,
    color: Theme.colors.textSubtle,
  },
  footerStrong: { fontFamily: Theme.font.semibold, color: Theme.colors.textInk },
  // Link: accent green, semibold, underlined
  link: {
    fontFamily: Theme.font.semibold,
    color: Theme.colors.growthDeep,
    textDecorationLine: 'underline',
  },
});