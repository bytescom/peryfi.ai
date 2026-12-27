import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Check, Moon, Sun, Type, Sparkles } from 'lucide-react-native';
import { SettingsGroup, SettingsPage, SettingsToggle } from '../components';
import { getPreferences, setPreference, type Preferences } from '@/db/queries/preferences';
import { setAnimationsEnabled } from '@/utils/motion';
import { Theme } from '@/constants/theme';

export function ThemeSettingsScreen() {
  const [prefs, setPrefs] = useState<Preferences | null>(null);

  const reload = useCallback(() => {
    getPreferences()
      .then((current) => {
        setPrefs(current);
        setAnimationsEnabled(current.animations);
      })
      .catch(() => {});
  }, []);

  useFocusEffect(reload);

  return (
    <SettingsPage title="Appearance & Theme">
      {/* Theme Selection */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>APP PALETTE</Text>
        <Text style={styles.sectionSub}>Choose your visual presentation theme</Text>
      </View>

      <View style={styles.segmentedGroup}>
        {/* Light Theme Card - Active */}
        <View style={[styles.themeRow, styles.rowFirst, styles.themeRowActive]}>
          <View style={styles.themeRowContent}>
            <View style={styles.themeIconCircle}>
              <Sun size={21} color={Theme.colors.white} strokeWidth={2.2} />
            </View>
            <View style={styles.themeTextCol}>
              <Text style={styles.themeCardTitle}>Light Sage</Text>
              <Text style={styles.themeCardDesc}>
                Crisp forest tones and natural sage canvas crafted for optimal financial clarity.
              </Text>
              <View style={styles.colorPalettePreview}>
                <View style={[styles.colorChip, { backgroundColor: Theme.colors.primaryDeep }]} />
                <View style={[styles.colorChip, { backgroundColor: Theme.colors.primary }]} />
                <View style={[styles.colorChip, { backgroundColor: Theme.colors.card }]} />
                <View style={[styles.colorChip, { backgroundColor: Theme.colors.background }]} />
              </View>
            </View>
            <View style={styles.activeCheckBadge}>
              <Check size={14} color={Theme.colors.white} strokeWidth={2.6} />
            </View>
          </View>
        </View>

        {/* Dark Theme Card - Coming Soon */}
        <View style={[styles.themeRow, styles.rowLast, styles.themeRowDisabled]}>
          <View style={styles.themeRowContent}>
            <View style={[styles.themeIconCircle, { backgroundColor: '#2D3748' }]}>
              <Moon size={21} color="#E2E8F0" strokeWidth={2.2} />
            </View>
            <View style={styles.themeTextCol}>
              <Text style={styles.themeCardTitle}>Midnight Dark</Text>
              <Text style={styles.themeCardDesc}>
                A deep OLED-friendly dark palette for nighttime viewing and battery efficiency.
              </Text>
              <View style={styles.colorPalettePreview}>
                <View style={[styles.colorChip, { backgroundColor: '#1A202C' }]} />
                <View style={[styles.colorChip, { backgroundColor: '#2D3748' }]} />
                <View style={[styles.colorChip, { backgroundColor: '#4A5568' }]} />
                <View style={[styles.colorChip, { backgroundColor: '#718096' }]} />
              </View>
            </View>
            <View style={styles.comingSoonBadge}>
              <Text style={styles.comingSoonText}>Version 2</Text>
            </View>
          </View>
        </View>
      </View>

      {/* Motion & Animations */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Fluid Motion</Text>
        <Text style={styles.sectionSub}>Adjust visual transitions and animated elements</Text>
      </View>

      <SettingsGroup>
        <SettingsToggle
          icon={Sparkles}
          label="Animations & Motion"
          detail="Subtle transitions across cards, modal sheets, and interactive charts."
          value={prefs?.animations ?? true}
          onValueChange={async (next) => {
            const saved = await setPreference('animations', next ? '1' : '0');
            setPrefs(saved);
            setAnimationsEnabled(saved.animations);
          }}
        />
      </SettingsGroup>

      {/* Typography Preview */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Typography & Text Scale</Text>
        <Text style={styles.sectionSub}>peryfi.ai dynamically adapts to your device font scale</Text>
      </View>

      <View style={[styles.previewCard, styles.rowFirst, styles.rowLast]}>
        <View style={styles.previewHeader}>
          <Type size={16} color={Theme.colors.primary} strokeWidth={2.2} />
          <Text style={styles.previewLabel}>Live Typography Preview</Text>
        </View>
        <Text style={styles.previewSampleHeading}>Your money, your clarity</Text>
        <Text style={styles.previewSampleBody}>
          Financial tracking made effortless with offline-first reliability and integer ledger precision.
        </Text>
      </View>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    paddingHorizontal: 4,
    paddingTop: 8,
    paddingBottom: 4,
  },
  sectionTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 12.5,
    color: Theme.colors.textSubtle,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  sectionSub: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.muted,
    marginTop: 2,
    marginBottom: 8,
  },
    segmentedGroup: {
    gap: 2,
    marginBottom: 16,
  },
  rowFirst: {
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
  },
  rowLast: {
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
  },
  rowMiddle: {
    borderRadius: 4,
  },
  themeRow: {
    backgroundColor: Theme.colors.card,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  themeRowActive: {
    backgroundColor: Theme.colors.card,
  },
  themeRowDisabled: {
    opacity: 0.8,
  },
  themeRowContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  themeTextCol: {
    flex: 1,
  },
  themeIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  activeCheckBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  comingSoonBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: Theme.colors.primaryLight,
  },
  comingSoonText: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    color: Theme.colors.primary,
  },
  themeCardTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 15.5,
    color: Theme.colors.textDark,
    letterSpacing: -0.2,
    marginBottom: 3,
  },
  themeCardDesc: {
    fontFamily: Theme.font.medium,
    fontSize: 13,
    color: Theme.colors.textSubtle,
    lineHeight: 18,
    marginBottom: 12,
  },
  colorPalettePreview: {
    flexDirection: 'row',
    gap: 8,
  },
  colorChip: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  previewCard: {
    backgroundColor: Theme.colors.card,
    padding: 16,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  previewLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  previewSampleHeading: {
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.text,
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  previewSampleBody: {
    fontFamily: Theme.font.medium,
    fontSize: 13.5,
    lineHeight: 20,
    color: Theme.colors.muted,
  },
});
