import { Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Theme } from '@/constants/theme';
import { PageHeader } from '@/components/design';
import { AppConfig } from '@/constants/appConfig';
import { DELETION_CONSEQUENCES, DELETION_STEPS } from '../dataManagementCopy';

const EMAIL = AppConfig.contactEmail;
const LAST_UPDATED = '8 November 2026';

const TIMELINE = [
  { day: 'Day 0', desc: 'You submit a request.' },
  { day: 'Day 1', desc: 'We email you to verify it is you.' },
  { day: 'Day 7', desc: 'Your account and cloud data are permanently deleted.' },
  { day: 'Day 30', desc: 'Any records kept for legal reasons are removed.' },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{title}</Text>
      {children}
    </View>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <>
      {items.map((item) => (
        <View key={item} style={styles.bulletRow}>
          <View style={styles.dot} />
          <Text style={styles.bulletText}>{item}</Text>
        </View>
      ))}
    </>
  );
}

function Steps({ items }: { items: string[] }) {
  return (
    <>
      {items.map((item, i) => (
        <View key={item} style={styles.stepRow}>
          <Text style={styles.index}>{String(i + 1).padStart(2, '0')}</Text>
          <Text style={styles.stepText}>{item}</Text>
        </View>
      ))}
    </>
  );
}

export function DataDeletionScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const gutter = Math.min(32, Math.max(20, Math.round(width * 0.06)));

  const openMail = () =>
    Linking.openURL(`mailto:${EMAIL}?subject=${encodeURIComponent('Account Deletion Request')}`);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}
        showsVerticalScrollIndicator={false}
      >
        <PageHeader title="Data Deletion" onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }} />

        <Text style={styles.updated}>Last updated · {LAST_UPDATED}</Text>
        <Text style={styles.title}>Your data belongs to you</Text>
        <Text style={styles.intro}>
          You can delete your peryfi.ai account and all its cloud data at any time, for any reason.
        </Text>

        <Section title="What we delete">
          <Bullets items={DELETION_CONSEQUENCES} />
          <Text style={[styles.body, styles.gap]}>
            Limited records may be kept for up to 30 days where the law requires it, for example
            for fraud prevention or legal disputes.
          </Text>
        </Section>

        <Section title="What is not deleted">
          <Text style={styles.body}>
            Backups you exported to your own storage are yours, and we cannot delete them. The
            in-app deletion flow wipes this device; deleting the app without using that flow does
            not delete your cloud account.
          </Text>
        </Section>

        <Section title="How to delete your account">
          <Text style={styles.method}>In the app</Text>
          <Steps items={DELETION_STEPS} />
          <Text style={[styles.note, styles.gap]}>
            This erases your local and cloud data right away.
          </Text>

          <Text style={[styles.method, styles.methodGap]}>By email</Text>
          <Text style={styles.body}>
            Write to{' '}
            <Text style={styles.link} accessibilityRole="link" onPress={openMail}>
              {EMAIL}
            </Text>{' '}
            with the subject &quot;Account Deletion Request&quot; from the address linked to your
            account. We verify your identity and process it within 7 days.
          </Text>
        </Section>

        <Section title="Email request timeline">
          {TIMELINE.map((row, i) => (
            <View
              key={row.day}
              style={[styles.timelineRow, i < TIMELINE.length - 1 && styles.divider]}
            >
              <Text style={styles.day}>{row.day}</Text>
              <Text style={styles.timelineDesc}>{row.desc}</Text>
            </View>
          ))}
        </Section>

        <Section title="Questions">
          <Text style={styles.body}>
            Contact us at{' '}
            <Text style={styles.link} accessibilityRole="link" onPress={openMail}>
              {EMAIL}
            </Text>{' '}
            about data deletion or your privacy rights.
          </Text>
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Theme.colors.background },
  content: {
    paddingTop: 8,
    paddingBottom: 64,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },

  updated: {
    fontFamily: Theme.font.semibold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: Theme.colors.textSubtle,
    marginTop: 8,
  },
  title: {
    fontFamily: Theme.font.extrabold,
    fontSize: 28,
    letterSpacing: -0.8,
    color: Theme.colors.textDark,
    marginTop: 12,
  },
  intro: {
    fontFamily: Theme.font.regular,
    fontSize: 15.5,
    lineHeight: 25,
    color: Theme.colors.textSteel,
    marginTop: 8,
  },

  section: { marginTop: 32 },
  heading: {
    fontFamily: Theme.font.bold,
    fontSize: 17,
    letterSpacing: -0.3,
    color: Theme.colors.textDark,
    marginBottom: 6,
  },
  body: {
    fontFamily: Theme.font.regular,
    fontSize: 14.5,
    lineHeight: 23,
    color: Theme.colors.textSubtle,
  },
  note: {
    fontFamily: Theme.font.regular,
    fontSize: 13,
    lineHeight: 20,
    color: Theme.colors.textDusk,
  },
  gap: { marginTop: 10 },

  bulletRow: { flexDirection: 'row', gap: 12, marginTop: 8 },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Theme.colors.growth,
    marginTop: 9.5,
  },
  bulletText: {
    flex: 1,
    fontFamily: Theme.font.regular,
    fontSize: 14.5,
    lineHeight: 23,
    color: Theme.colors.textSteel,
  },

  method: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: Theme.colors.growthDeep,
    marginTop: 8,
    marginBottom: 2,
  },
  methodGap: { marginTop: 24 },
  stepRow: { flexDirection: 'row', gap: 14, marginTop: 10 },
  index: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.growth,
    width: 22,
    paddingTop: 2,
  },
  stepText: {
    flex: 1,
    fontFamily: Theme.font.regular,
    fontSize: 14.5,
    lineHeight: 23,
    color: Theme.colors.textSteel,
  },

  timelineRow: { flexDirection: 'row', gap: 16, paddingVertical: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: Theme.colors.border },
  day: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.textDark,
    width: 52,
  },
  timelineDesc: {
    flex: 1,
    fontFamily: Theme.font.regular,
    fontSize: 14.5,
    lineHeight: 22,
    color: Theme.colors.textSubtle,
  },

  link: {
    fontFamily: Theme.font.semibold,
    color: Theme.colors.growthDeep,
    textDecorationLine: 'underline',
  },
});