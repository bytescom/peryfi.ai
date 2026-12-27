import { PageHeader } from '@/components/design';
import { Button } from '@/components/common/Button';
import { Theme } from '@/constants/theme';
import { recordActivity } from '@/utils/activityLog';
import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { Check, Frown, Laugh, Meh, Smile } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconComponent } from '@/components/glass';

type FeedbackType = 'idea' | 'bug' | 'ui' | 'general';
type Sentiment = 'frustrated' | 'neutral' | 'good' | 'great';

const TYPES: { id: FeedbackType; label: string; placeholder: string }[] = [
  { id: 'idea', label: 'Idea', placeholder: 'What would you love to see, and how would it help?' },
  { id: 'bug', label: 'Bug', placeholder: 'What went wrong? Tell us the screen and what you expected.' },
  { id: 'ui', label: 'Design', placeholder: 'What felt awkward or cluttered, and how could it be cleaner?' },
  { id: 'general', label: 'Other', placeholder: 'Anything else on your mind.' },
];

const SENTIMENTS: { id: Sentiment; icon: IconComponent; label: string }[] = [
  { id: 'frustrated', icon: Frown, label: 'Needs work' },
  { id: 'neutral', icon: Meh, label: 'Okay' },
  { id: 'good', icon: Smile, label: 'Good' },
  { id: 'great', icon: Laugh, label: 'Love it' },
];

const MAX = 600;
const tap = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

export function FeedbackScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const gutter = Math.min(32, Math.max(20, Math.round(width * 0.06)));

  const [type, setType] = useState<FeedbackType>('idea');
  const [sentiment, setSentiment] = useState<Sentiment | null>(null);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [focus, setFocus] = useState<'message' | 'email' | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const active = useMemo(() => TYPES.find((t) => t.id === type) ?? TYPES[0], [type]);
  const sentimentLabel = SENTIMENTS.find((s) => s.id === sentiment)?.label;
  const canSubmit = message.trim().length >= 3;
  const version = Constants.expoConfig?.version ?? '0.1.0';

  const handleSubmit = () => {
    if (!canSubmit) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

    const details = [
      `Type: ${active.label}`,
      sentiment ? `Sentiment: ${sentiment}` : null,
      email.trim() ? `Contact: ${email.trim()}` : null,
      `App: v${version} (${Platform.OS})`,
      `Note: ${message.trim()}`,
    ]
      .filter(Boolean)
      .join(' | ');

    recordActivity(`Feedback (${active.label})`, details);
    setSubmitted(true);
  };

  const handleReset = () => {
    tap();
    setMessage('');
    setEmail('');
    setType('idea');
    setSentiment(null);
    setSubmitted(false);
  };

  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 16) + 32;
  const contentStyle = [styles.content, { paddingHorizontal: gutter, paddingBottom: bottomPad }];

  if (submitted) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
        <View style={contentStyle}>
          <PageHeader title="Feedback" onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }} />

          <View style={styles.successMark}>
            <Check size={26} color={Theme.colors.growthDeep} strokeWidth={2.6} />
          </View>
          <Text style={styles.title}>Thank you</Text>
          <Text style={styles.intro}>
            Your note was saved to the Activity Log on this device.
          </Text>
          <Text style={styles.meta}>
            {active.label}
            {sentimentLabel ? ` · ${sentimentLabel}` : ''} · v{version}
          </Text>

          <Button
            label="Done"
            fullWidth
            haptic={false}
            style={styles.submitGap}
            onPress={() => { if (router.canGoBack()) router.back(); }}
          />
          <Pressable style={styles.textBtn} onPress={handleReset}>
            <Text style={styles.textBtnLabel}>Send another</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={contentStyle}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <PageHeader title="Feedback" onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }} />

          <Text style={styles.title}>Help us improve</Text>
          <Text style={styles.intro}>What is working, what is broken, or what is missing.</Text>

          {/* Topic */}
          <Text style={styles.label}>Topic</Text>
          <View style={styles.chips}>
            {TYPES.map((t) => {
              const on = t.id === type;
              return (
                <Pressable
                  key={t.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[styles.chip, on && styles.chipOn]}
                  onPress={() => {
                    tap();
                    setType(t.id);
                  }}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {/* Message */}
          <Text style={[styles.label, styles.labelGap]}>Message</Text>
          <TextInput
            style={[styles.textArea, focus === 'message' && styles.inputFocused]}
            multiline
            placeholder={active.placeholder}
            placeholderTextColor={Theme.colors.placeholder}
            value={message}
            onChangeText={setMessage}
            onFocus={() => setFocus('message')}
            onBlur={() => setFocus(null)}
            maxLength={MAX}
            textAlignVertical="top"
            accessibilityLabel="Feedback message"
          />
          <Text style={styles.count}>
            {message.length} / {MAX}
          </Text>

          {/* Experience */}
          <Text style={[styles.label, styles.labelGap]}>
            Experience{' '}
            <Text style={styles.optional}>{sentimentLabel ? `· ${sentimentLabel}` : '· optional'}</Text>
          </Text>
          <View style={styles.moods}>
            {SENTIMENTS.map((s) => {
              const on = s.id === sentiment;
              const MoodIcon = s.icon;
              return (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityLabel={s.label}
                  accessibilityState={{ selected: on }}
                  style={[styles.mood, on && styles.moodOn]}
                  onPress={() => {
                    tap();
                    setSentiment(on ? null : s.id);
                  }}
                >
                  <MoodIcon
                    size={Theme.icons.size.lg + 2}
                    color={on ? Theme.colors.primary : Theme.colors.textSubtle}
                    strokeWidth={Theme.icons.stroke.regular}
                  />
                </Pressable>
              );
            })}
          </View>

          {/* Email */}
          <Text style={[styles.label, styles.labelGap]}>
            Email <Text style={styles.optional}>· optional, if you want a reply</Text>
          </Text>
          <TextInput
            style={[styles.input, focus === 'email' && styles.inputFocused]}
            placeholder="name@example.com"
            placeholderTextColor={Theme.colors.placeholder}
            value={email}
            onChangeText={setEmail}
            onFocus={() => setFocus('email')}
            onBlur={() => setFocus(null)}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Email"
          />

          <Button
            label="Send feedback"
            fullWidth
            haptic={false}
            style={styles.submitGap}
            disabled={!canSubmit}
            onPress={handleSubmit}
          />

          <Text style={styles.fine}>
            Saved to your Activity Log on this device. No balances or transactions are included.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: Theme.colors.background },
  content: {
    paddingTop: 8,
    paddingBottom: 56,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },

  // Header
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

  // Labels
  label: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: Theme.colors.textSubtle,
    marginTop: 32,
    marginBottom: 12,
  },
  labelGap: { marginTop: 28 },
  optional: {
    fontFamily: Theme.font.regular,
    letterSpacing: 0,
    textTransform: 'none',
    color: Theme.colors.textDusk,
  },

  // Topic chips
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 18,
    height: 40,
    borderRadius: Theme.radii.full,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: {
    backgroundColor: Theme.colors.primaryDeep,
    borderColor: Theme.colors.primaryDeep,
  },
  chipText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.textSteel,
  },
  chipTextOn: { color: Theme.colors.white },

  // Inputs
  textArea: {
    minHeight: 140,
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.md,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    padding: 16,
    fontFamily: Theme.font.regular,
    fontSize: 15,
    lineHeight: 23,
    color: Theme.colors.textDark,
  },
  input: {
    height: 52,
    backgroundColor: Theme.colors.card,
    borderRadius: Theme.radii.md,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 16,
    fontFamily: Theme.font.regular,
    fontSize: 15,
    color: Theme.colors.textDark,
  },
  inputFocused: { borderColor: Theme.colors.growthDeep },
  count: {
    alignSelf: 'flex-end',
    fontFamily: Theme.font.regular,
    fontSize: 12,
    color: Theme.colors.textSubtle,
    marginTop: 8,
  },

  // Experience
  moods: { flexDirection: 'row', gap: 8 },
  mood: {
    flex: 1,
    height: 52,
    borderRadius: Theme.radii.md,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moodOn: {
    backgroundColor: Theme.colors.growthTint,
    borderColor: Theme.colors.growth,
  },

  // Buttons — the shared `Button` paints them; this only lifts the primary one off the form.
  submitGap: { marginTop: 36 },
  textBtn: { height: 48, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  textBtnLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 14.5,
    color: Theme.colors.growthDeep,
  },

  fine: {
    fontFamily: Theme.font.regular,
    fontSize: 12,
    lineHeight: 18,
    color: Theme.colors.textDusk,
    textAlign: 'center',
    marginTop: 16,
  },

  // Success
  successMark: {
    width: 56,
    height: 56,
    borderRadius: Theme.radii.full,
    backgroundColor: Theme.colors.growthTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  meta: {
    fontFamily: Theme.font.regular,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    marginTop: 12,
  },
});