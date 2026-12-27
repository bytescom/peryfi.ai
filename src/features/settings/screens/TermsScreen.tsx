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

const ACCOUNT: Item[] = [
  { text: 'Keep your sign-in details confidential.' },
  { text: 'Give accurate information when asked.' },
  { text: 'Do not share your account or allow others to access it.' },
  { text: 'You are responsible for all activity under your account.' },
];

const DATA: Item[] = [
  { label: 'On your device', text: 'Your records live mainly on your phone. Device failure, a factory reset or uninstalling the app can erase them.' },
  { label: 'Cloud sync', text: 'When enabled, your data is synced to our cloud provider. We take reasonable precautions, but cannot guarantee it will never be lost or corrupted.' },
  { label: 'Backups', text: 'Encrypted backups are a convenience. Export and store your own copies regularly. We are not responsible for data not covered by a backup.' },
];

const RULES: Item[] = [
  { text: 'Use peryfi.ai for anything unlawful.' },
  { text: 'Access, modify or interfere with another user\'s data.' },
  { text: 'Reverse-engineer or try to extract the app\'s source code.' },
  { text: 'Upload malicious code, harmful content or spam.' },
  { text: 'Impersonate a person or organization.' },
  { text: 'Disrupt the service or its performance.' },
];

const LIABILITY: Item[] = [
  { text: 'peryfi.ai is provided "as is" and "as available", without warranties of any kind.' },
  { text: 'We are not liable for indirect, incidental, special or consequential damages from using or being unable to use the app.' },
  { text: 'Our total liability for any claim is limited to what you paid us in the previous 12 months, or INR 0 if the app was free.' },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{title}</Text>
      {children}
    </View>
  );
}

function Body({ children, gap }: { children: React.ReactNode; gap?: boolean }) {
  return <Text style={[styles.body, gap && styles.gap]}>{children}</Text>;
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

export function TermsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const gutter = Math.min(32, Math.max(20, Math.round(width * 0.06)));

  const Mail = (
    <Text
      style={styles.link}
      accessibilityRole="link"
      onPress={() => Linking.openURL(`mailto:${EMAIL}`)}
    >
      {EMAIL}
    </Text>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}
        showsVerticalScrollIndicator={false}
      >
        <PageHeader title="Terms & Conditions" onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }} />

        <Text style={styles.updated}>Last updated · {LAST_UPDATED}</Text>
        <Text style={styles.title}>Terms of use</Text>
        <Text style={styles.intro}>
          Please read these terms before using peryfi.ai. By using the app, you agree to them.
        </Text>

        <Section title="Agreement">
          <Body>
            By downloading, installing or using peryfi.ai, you agree to these terms. If you do not
            agree, please do not use the app. This is a legal agreement between you and Bytes
            Commerce ({'"we"'}), the publisher of peryfi.ai.
          </Body>
        </Section>

        <Section title="What peryfi.ai is">
          <Body>
            peryfi.ai is a personal finance app for recording transactions, tracking balances, setting
            budgets and savings goals, managing scheduled payments and loans, and optionally
            backing up and syncing your data to the cloud. It is for personal, non-commercial use.
          </Body>
        </Section>

        <Section title="Not financial advice">
          <Body>
            peryfi.ai does not provide investment advice, banking services, loans or guaranteed
            returns. Nothing in the app, including records, projections and calculated figures, is
            financial, investment, tax or legal advice.
          </Body>
          <Body gap>
            You are responsible for the decisions you make using the app. For professional
            guidance, consult a qualified adviser.
          </Body>
        </Section>

        <Section title="Your account">
          <Body>If you create an account, you agree to:</Body>
          <Bullets items={ACCOUNT} />
        </Section>

        <Section title="Accuracy of your records">
          <Body>
            peryfi.ai calculates balances, budgets and projections from what you enter, so results are
            only as accurate as your inputs. Please check your records. We are not liable for
            financial consequences of errors in them.
          </Body>
        </Section>

        <Section title="Your data and backups">
          <Bullets items={DATA} />
        </Section>

        <Section title="Acceptable use">
          <Body>You agree not to:</Body>
          <Bullets items={RULES} />
        </Section>

        <Section title="Changes to the service">
          <Body>
            We may change, suspend or discontinue any feature, or the whole service, with or
            without notice, and may perform maintenance that makes it briefly unavailable. We may
            also update these terms. We will make reasonable efforts to tell you about material
            changes, and continuing to use peryfi.ai means you accept them.
          </Body>
        </Section>

        <Section title="Ownership">
          <Body>
            peryfi.ai, including its design, branding, code and content, is owned by{' '}
            {COMPANY_URL ? (
              <Text style={styles.link} accessibilityRole="link" onPress={() => Linking.openURL(COMPANY_URL)}>
                {COMPANY}
              </Text>
            ) : (
              <Text>{COMPANY}</Text>
            )}
            . All rights reserved. You receive a limited, non-exclusive, non-transferable licence to
            use the app for personal, non-commercial purposes. This gives you no rights to the
            underlying software or intellectual property.
          </Body>
        </Section>

        <Section title="Limitation of liability">
          <Body>To the fullest extent the law allows:</Body>
          <Bullets items={LIABILITY} />
          <Body gap>
            Nothing here limits liability for fraud, gross negligence, or anything the law does not
            allow us to limit.
          </Body>
        </Section>

        <Section title="Governing law">
          <Body>
            These terms are governed by the laws of India, and disputes fall under the exclusive
            jurisdiction of Indian courts. If any part of these terms is unenforceable, the rest
            still applies.
          </Body>
        </Section>

        <Section title="Contact">
          <Body>Questions about these terms: {Mail}</Body>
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