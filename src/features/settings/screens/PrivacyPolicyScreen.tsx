import { Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Theme } from '@/constants/theme';
import { PageHeader } from '@/components/design';
import { AppConfig } from '@/constants/appConfig';

const EMAIL = AppConfig.contactEmail;
const COMPANY = AppConfig.company;
const COMPANY_URL = AppConfig.companyUrl;
const LAST_UPDATED = '14 October 2026';

type Item = { label?: string; text: string };

const COLLECT: Item[] = [
  { label: 'Account', text: 'Email and name, when you sign in with Google or email.' },
  { label: 'Financial records', text: 'Transactions, accounts, budgets, goals, loans and subscriptions you enter.' },
  { label: 'Receipts', text: 'Images and PDFs you attach to transactions.' },
  { label: 'Preferences', text: 'Currency, locale, theme, notifications and lock settings.' },
  { label: 'Feedback', text: 'Messages you send through the in-app form.' },
  { label: 'Activity log', text: 'Your last 200 app actions, kept on your device for troubleshooting. Uploaded only if you back up.' },
];

const USE: Item[] = [
  { text: 'Save and calculate your transactions, balances, budgets and goals.' },
  { text: 'Sync your records across devices, when cloud sync is on.' },
  { text: 'Show your name and avatar in the app.' },
  { text: 'Store the receipts you attach.' },
  { text: 'Send reminders such as bill due dates. These are local notifications and never leave your device.' },
];

const SECURITY: Item[] = [
  { label: 'Encrypted connections', text: 'All traffic to our servers uses TLS.' },
  { label: 'Private by default', text: 'Row-level security means you can only access your own records and files.' },
  { label: 'App lock', text: 'Optional phone security lock (PIN, pattern, fingerprint, or face unlock).' },
  { label: 'Screenshot protection', text: 'Optional setting that hides the app in screenshots and the app switcher.' },
  { label: 'Encrypted backups', text: 'Exports are encrypted on your device with a key derived from your passphrase.' },
];

const RIGHTS: Item[] = [
  { text: 'Access the data we hold about you.' },
  { text: 'Correct inaccurate data.' },
  { text: 'Delete your account and data.' },
  { text: 'Object to or restrict certain processing.' },
  { text: 'Export your data from Settings → Backup & Export.' },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{title}</Text>
      {children}
    </View>
  );
}

function Body({ children, note, gap }: { children: React.ReactNode; note?: boolean; gap?: boolean }) {
  return <Text style={[note ? styles.note : styles.body, gap && styles.gap]}>{children}</Text>;
}

function Bullets({ items }: { items: Item[] }) {
  return (
    <>
      {items.map((item) => (
        <View key={item.text} style={styles.bulletRow}>
          <View style={styles.dot} />
          <Text style={styles.bulletText}>
            {item.label ? <Text style={styles.bulletLabel}>{item.label}. </Text> : null}
            {item.text}
          </Text>
        </View>
      ))}
    </>
  );
}

export function PrivacyPolicyScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const gutter = Math.min(32, Math.max(20, Math.round(width * 0.06)));

  const openMail = () => Linking.openURL(`mailto:${EMAIL}`);
  const Mail = (
    <Text style={styles.link} accessibilityRole="link" onPress={openMail}>
      {EMAIL}
    </Text>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}
        showsVerticalScrollIndicator={false}
      >
        <PageHeader title="Privacy Policy" onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }} />

        <Text style={styles.updated}>Last updated · {LAST_UPDATED}</Text>
        <Text style={styles.title}>Your privacy, plainly</Text>
        <Text style={styles.intro}>
          peryfi.ai collects only what you choose to enter. No ads, no trackers. Here is what we
          collect, why, and how you stay in control.
        </Text>

        <Section title="Who we are">
          <Body>
            peryfi.ai is a personal finance and budgeting app published by{' '}
            {COMPANY_URL ? (
              <Text style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(COMPANY_URL)}>
                {COMPANY}
              </Text>
            ) : (
              <Text>{COMPANY}</Text>
            )}{' '}
            ({'"we"'}). Privacy questions: {Mail}
          </Body>
        </Section>

        <Section title="What we collect">
          <Bullets items={COLLECT} />
          <Body gap>
            Every user authenticates with Google to ensure your personal financial records are securely
            backed up and preserved. We receive only your basic public profile details (name, email, profile picture).
          </Body>
        </Section>

        <Section title="How we use it">
          <Bullets items={USE} />
          <Body gap>
            We never use your financial data for advertising, profiling or anything other than
            running the features you use.
          </Body>
        </Section>

        <Section title="Where it is stored">
          <Bullets
            items={[
              { label: 'On your device', text: 'Records live in a local database and work fully offline.' },
              { label: 'In the cloud (optional)', text: 'With cloud sync on, records and receipts are stored with Supabase in the Asia-Pacific South region. Receipts sit in a private bucket.' },
            ]}
          />
        </Section>

        <Section title="Third-party services">
          <Bullets
            items={[
              { label: 'Supabase', text: 'Authentication, database and file storage, under its own privacy policy.' },
              { label: 'Google Sign-In', text: 'We receive only your name, email and profile picture to maintain your account.' },
            ]}
          />
          <Body gap>We do not use analytics, advertising or crash-reporting services.</Body>
        </Section>

        <Section title="Security">
          <Bullets items={SECURITY} />
          <Body note gap>
            Phone security lock protects access on your device only. Cloud data is not
            end-to-end encrypted.
          </Body>
        </Section>

        <Section title="How long we keep it">
          <Bullets
            items={[
              { label: 'Active accounts', text: 'Until you delete your account.' },
              { label: 'After deletion', text: 'We delete your account and cloud data within 7 days of a verified request. Limited records may be kept for up to 30 days where the law requires it.' },
            ]}
          />
        </Section>

        <Section title="Your rights">
          <Body>Depending on where you live, you can:</Body>
          <Bullets items={RIGHTS} />
          <Body gap>
            To delete your account, use Settings → Reset & Delete, or
            email {Mail}.
          </Body>
        </Section>

        <Section title="Children">
          <Body>
            peryfi.ai is not for children under 13, and we do not knowingly collect their data. If
            you think a child has given us information, contact us and we will delete it.
          </Body>
        </Section>

        <Section title="Changes to this policy">
          <Body>
            When we add features or change how data is handled, we will update this page and
            show an in-app notice for material changes. Continuing to use peryfi.ai after the
            update means you accept it.
          </Body>
        </Section>

        <Section title="Contact">
          <Body>Questions, requests or complaints: {Mail}</Body>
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
  bulletLabel: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.textDark,
  },

  link: {
    fontFamily: Theme.font.semibold,
    color: Theme.colors.growthDeep,
    textDecorationLine: 'underline',
  },
});