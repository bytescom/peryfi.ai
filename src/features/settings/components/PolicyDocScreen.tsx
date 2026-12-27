import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { Theme } from '@/constants/theme';
import { PageHeader } from '@/components/design';

export interface PolicySection {
  heading: string;
  body: string;
}

/**
 * Flat, typography-first document screen for the legal pages (privacy, terms, data deletion).
 * Deliberately card-free: bold headings, generous whitespace, and forest accents carry the
 * hierarchy — the content itself sits directly on the sage canvas.
 */
export function PolicyDocScreen({
  title,
  lastUpdated,
  intro,
  contactEmail,
  children,
  sections,
}: {
  title: string;
  lastUpdated: string;
  intro: string;
  contactEmail?: string;
  children?: React.ReactNode;
  sections: PolicySection[];
}) {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <PageHeader title={title} onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }} />

        <Text style={styles.lastUpdated}>Last updated · {lastUpdated}</Text>
        <Text style={styles.intro}>{intro}</Text>
        {contactEmail ? (
          <Text
            style={styles.contactLink}
            onPress={() => Linking.openURL(`mailto:${contactEmail}`).catch(() => {})}
            accessibilityRole="link">
            Contact us · {contactEmail}
          </Text>
        ) : null}

        {children}

        {sections.map((section) => (
          <View key={section.heading} style={styles.section}>
            <Text style={styles.sectionHeading}>{section.heading}</Text>
            <DocBody text={section.body} />
          </View>
        ))}

        <View style={styles.footer} />
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * Renders a policy body: plain paragraphs sit on the canvas; blocks of "• " lines are lifted
 * into dotted bullet rows so lists read visually instead of as wall-of-text punctuation.
 */
function DocBody({ text }: { text: string }) {
  const paragraphs = text.split('\n\n').filter((para) => para.trim().length > 0);
  return (
    <View>
      {paragraphs.map((para, paraIndex) => {
        const lines = para.split('\n').filter((line) => line.trim().length > 0);
        const isBulletList =
          lines.length > 0 && lines.every((line) => line.trimStart().startsWith('•'));
        if (isBulletList) {
          return (
            <View key={paraIndex} style={styles.bulletList}>
              {lines.map((line, lineIndex) => (
                <View key={lineIndex} style={styles.bulletRow}>
                  <View style={styles.bulletDot} />
                  <Text style={styles.bulletText}>{line.trim().replace(/^•\s*/, '')}</Text>
                </View>
              ))}
            </View>
          );
        }
        return (
          <Text key={paraIndex} style={[styles.body, paraIndex > 0 && styles.paraGap]}>
            {para}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Theme.colors.background },
  content: { paddingHorizontal: 22, paddingTop: 8, paddingBottom: 56 },
  lastUpdated: {
    fontFamily: Theme.font.semibold,
    fontSize: 11,
    color: Theme.colors.textSubtle,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 14,
  },
  intro: {
    fontFamily: Theme.font.semibold,
    fontSize: 15.5,
    lineHeight: 23,
    color: Theme.colors.textDark,
    letterSpacing: -0.1,
  },
  contactLink: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.primary,
    marginTop: 10,
  },
  section: { marginTop: 26 },
  sectionHeading: {
    fontFamily: Theme.font.bold,
    fontSize: 16,
    color: Theme.colors.textDark,
    letterSpacing: -0.3,
    marginBottom: 8,
  },
  body: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    lineHeight: 22,
    color: Theme.colors.textSubtle,
  },
  paraGap: { marginTop: 8 },
  bulletList: { marginTop: 2 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 8, gap: 10 },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Theme.colors.primary,
    marginTop: 8.5,
    flexShrink: 0,
  },
  bulletText: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 14,
    lineHeight: 22,
    color: Theme.colors.textSubtle,
  },
  footer: { height: 24 },
});
