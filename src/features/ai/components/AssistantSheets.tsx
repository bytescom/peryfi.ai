import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import {
  Check,
  Cpu,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react-native';
import { Button } from '@/components/common/Button';
import { GlassSheet } from '@/components/glass/GlassSheet';
import { GlassSurface } from '@/components/glass/GlassSurface';
import { Theme, withAlpha } from '@/constants/theme';
import type { SarvamModelCategory } from '@/lib/aiClient';
import { useAiChatStore } from '@/stores/aiChatStore';
import { haptics } from '@/utils/haptics';
import type { AIConversationThread, AssistantMode } from '../types';
import { ASSISTANT_MODES } from '../utils/localAssistant';

const CATEGORY_META: Record<
  SarvamModelCategory,
  { label: string; bg: string; fg: string; border: string }
> = {
  voice: {
    label: 'Voice',
    bg: withAlpha(Theme.colors.chartTeal, 0.12),
    fg: Theme.colors.chartTealInk,
    border: withAlpha(Theme.colors.chartTeal, 0.28),
  },
  reasoning: {
    label: 'Reasoning',
    bg: withAlpha(Theme.colors.primary, 0.09),
    fg: Theme.colors.primary,
    border: withAlpha(Theme.colors.primary, 0.22),
  },
  fast: {
    label: 'Fast',
    bg: withAlpha(Theme.colors.amber, 0.14),
    fg: Theme.colors.chartAmberInk,
    border: withAlpha(Theme.colors.amber, 0.3),
  },
  agent: {
    label: 'Agent',
    bg: withAlpha(Theme.colors.chartIndigo, 0.11),
    fg: Theme.colors.chartIndigoDeep,
    border: withAlpha(Theme.colors.chartIndigo, 0.25),
  },
  vision: {
    label: 'Vision',
    bg: withAlpha(Theme.colors.statusBlue, 0.1),
    fg: Theme.colors.statusBlue,
    border: withAlpha(Theme.colors.statusBlue, 0.24),
  },
};

function formatContextWindow(tokens: number): string {
  if (tokens >= 1024) {
    return `${Math.round(tokens / 1024)}K`;
  }
  return String(tokens);
}

export interface AssistantModeHistorySheetProps {
  visible: boolean;
  onClose: () => void;
  activeMode: AssistantMode;
  threads: AIConversationThread[];
  activeThreadId: string | null;
  onSelectMode: (mode: AssistantMode) => void;
  onNewChat: () => void;
  onSelectThread: (threadId: string) => void;
  onDeleteThread: (threadId: string) => void;
}

export function AssistantModeHistorySheet({
  visible,
  onClose,
  activeMode,
  threads,
  activeThreadId,
  onSelectMode,
  onNewChat,
  onSelectThread,
  onDeleteThread,
}: AssistantModeHistorySheetProps) {
  const {
    selectedModel,
    availableModels,
    sarvamConfigured,
    setSelectedModel,
    refreshAvailableModels,
  } = useAiChatStore(
    useShallow((s) => ({
      selectedModel: s.selectedModel,
      availableModels: s.availableModels,
      sarvamConfigured: s.sarvamConfigured,
      setSelectedModel: s.setSelectedModel,
      refreshAvailableModels: s.refreshAvailableModels,
    }))
  );

  const refreshedForOpenRef = useRef(false);
  useEffect(() => {
    if (visible && !refreshedForOpenRef.current) {
      refreshedForOpenRef.current = true;
      void refreshAvailableModels();
    } else if (!visible) {
      refreshedForOpenRef.current = false;
    }
  }, [visible, refreshAvailableModels]);

  const isLive = sarvamConfigured === true;

  return (
    <GlassSheet
      visible={visible}
      onClose={onClose}
      title="Assistant & History"
      maxHeightRatio={0.82}>
      <View style={styles.sheetSection}>
        <Text style={styles.sectionLabel}>Choose focus</Text>
        <View style={styles.modeList}>
          {ASSISTANT_MODES.map((mode) => {
            const selected = mode.id === activeMode;
            return (
              <Pressable
                key={mode.id}
                onPress={() => {
                  haptics.selection();
                  onSelectMode(mode.id);
                  onClose();
                }}
                accessibilityRole="button"
                accessibilityLabel={mode.label}
                accessibilityState={{ selected }}>
                <GlassSurface
                  tone="light"
                  mode="static"
                  radius={18}
                  style={[styles.modeCard, selected && styles.modeCardSelected]}>
                  <View style={[styles.zLayer, styles.modeRowInner]}>
                    <View style={styles.modeTextWrap}>
                      <Text style={styles.modeTitle}>{mode.label}</Text>
                      <Text style={styles.modeSubtitle} numberOfLines={2}>
                        {mode.subtitle}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.modeCheck,
                        selected ? styles.modeCheckActive : styles.modeCheckIdle,
                      ]}>
                      {selected ? (
                        <Check size={14} color={Theme.colors.white} strokeWidth={2.6} />
                      ) : null}
                    </View>
                  </View>
                </GlassSurface>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.sheetSection}>
        <View style={styles.modelHeaderWrap}>
          <View style={styles.modelHeadingRow}>
            <Cpu size={13.5} color={Theme.colors.primary} strokeWidth={2.2} />
            <Text style={[styles.sectionLabel, styles.sectionLabelInline]}>
              Sarvam Token Factory Model
            </Text>
          </View>
          <View
            style={[
              styles.statusBadge,
              isLive ? styles.statusBadgeLive : styles.statusBadgeFallback,
            ]}>
            <View
              style={[
                styles.statusDot,
                isLive ? styles.statusDotLive : styles.statusDotFallback,
              ]}
            />
            <Text
              style={[
                styles.statusBadgeText,
                isLive ? styles.statusBadgeTextLive : styles.statusBadgeTextFallback,
              ]}>
              {isLive
                ? 'Sarvam Cloud Live'
                : 'Local Fallback · Add SARVAM_API_KEY in backend/.env'}
            </Text>
          </View>
        </View>

        <View style={styles.modeList}>
          {availableModels.map((model) => {
            const selected = model.id === selectedModel;
            const cat = CATEGORY_META[model.category] ?? CATEGORY_META.reasoning;
            return (
              <Pressable
                key={model.id}
                onPress={() => {
                  haptics.selection();
                  setSelectedModel(model.id);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${model.label} by ${model.provider}, ${cat.label}, ${formatContextWindow(model.contextWindow)} context`}
                accessibilityState={{ selected }}>
                <GlassSurface
                  tone="light"
                  mode="static"
                  radius={18}
                  style={[styles.modeCard, selected && styles.modeCardSelected]}>
                  <View style={[styles.zLayer, styles.modeRowInner]}>
                    <View style={styles.modeTextWrap}>
                      <View style={styles.modelTitleRow}>
                        <Text style={styles.modeTitle}>{model.label}</Text>
                        <Text style={styles.modelProvider}>· {model.provider}</Text>
                      </View>
                      <View style={styles.modelMetaRow}>
                        <View
                          style={[
                            styles.metaPill,
                            { backgroundColor: cat.bg, borderColor: cat.border },
                          ]}>
                          <Text style={[styles.metaPillText, { color: cat.fg }]}>
                            {cat.label}
                          </Text>
                        </View>
                        <View style={styles.contextPill}>
                          <Text style={styles.contextPillText}>
                            {formatContextWindow(model.contextWindow)} ctx
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.modeSubtitle} numberOfLines={2}>
                        {model.description}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.modeCheck,
                        selected ? styles.modeCheckActive : styles.modeCheckIdle,
                      ]}>
                      {selected ? (
                        <Check size={14} color={Theme.colors.white} strokeWidth={2.6} />
                      ) : null}
                    </View>
                  </View>
                </GlassSurface>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Button
        label="Start a new chat"
        icon={<Plus size={16} color={Theme.colors.white} strokeWidth={2.5} />}
        fullWidth
        onPress={() => {
          haptics.tap();
          onNewChat();
          onClose();
        }}
        style={styles.newChatBtn}
      />

      <View style={styles.sheetSection}>
        <Text style={styles.sectionLabel}>Recent chats</Text>
        {threads.length === 0 ? (
          <GlassSurface tone="light" mode="static" radius={18} style={styles.emptyHistory}>
            <View style={[styles.zLayer, styles.emptyHistoryInner]}>
              <Sparkles size={18} color={Theme.colors.primary} strokeWidth={2} />
              <Text style={styles.emptyHistoryText}>
                Your conversations from this session will appear here.
              </Text>
            </View>
          </GlassSurface>
        ) : (
          <View style={styles.threadList}>
            {threads.map((thread) => {
              const isCurrent = thread.id === activeThreadId;
              const count = thread.messages.length;
              return (
                <GlassSurface
                  key={thread.id}
                  tone="light"
                  mode="static"
                  radius={16}
                  style={[styles.threadRow, isCurrent && styles.modeCardSelected]}>
                  <View style={[styles.zLayer, styles.threadRowInner]}>
                    <Pressable
                      onPress={() => {
                        haptics.tap();
                        onSelectThread(thread.id);
                        onClose();
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Open conversation ${thread.title}`}
                      style={styles.threadMain}>
                      <View style={styles.threadIconWrap}>
                        <MessageSquare
                          size={15}
                          color={isCurrent ? Theme.colors.primary : Theme.colors.muted}
                          strokeWidth={2}
                        />
                      </View>
                      <View style={styles.threadCopy}>
                        <Text style={styles.threadTitle} numberOfLines={1}>
                          {thread.title}
                        </Text>
                        <Text style={styles.threadMeta}>
                          {count} {count === 1 ? 'message' : 'messages'}
                        </Text>
                      </View>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        haptics.tap();
                        onDeleteThread(thread.id);
                      }}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete conversation ${thread.title}`}
                      style={styles.trashBtn}>
                      <Trash2 size={15} color={Theme.colors.muted} strokeWidth={2} />
                    </Pressable>
                  </View>
                </GlassSurface>
              );
            })}
          </View>
        )}
      </View>
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  sheetSection: {
    marginBottom: 18,
  },
  sectionLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: Theme.colors.muted,
    marginBottom: 10,
    marginLeft: 4,
  },
  modeList: {
    gap: 8,
  },
  modelHeaderWrap: {
    gap: 7,
    marginBottom: 10,
  },
  modelHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 4,
  },
  sectionLabelInline: {
    marginBottom: 0,
    marginLeft: 0,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Theme.radii.full,
    borderWidth: 1,
    marginLeft: 2,
  },
  statusBadgeLive: {
    backgroundColor: withAlpha(Theme.colors.growth, 0.14),
    borderColor: withAlpha(Theme.colors.growth, 0.34),
  },
  statusBadgeFallback: {
    backgroundColor: withAlpha(Theme.colors.amber, 0.14),
    borderColor: withAlpha(Theme.colors.amber, 0.34),
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusDotLive: {
    backgroundColor: Theme.colors.growth,
  },
  statusDotFallback: {
    backgroundColor: Theme.colors.chartAmberDeep,
  },
  statusBadgeText: {
    fontFamily: Theme.font.semibold,
    fontSize: 11.5,
    flexShrink: 1,
  },
  statusBadgeTextLive: {
    color: Theme.colors.growthDeep,
  },
  statusBadgeTextFallback: {
    color: Theme.colors.chartAmberInk,
  },
  modelTitleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 5,
  },
  modelProvider: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
  },
  modelMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginVertical: 2,
  },
  metaPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Theme.radii.full,
    borderWidth: 1,
  },
  metaPillText: {
    fontFamily: Theme.font.bold,
    fontSize: 10.5,
    letterSpacing: 0.2,
  },
  contextPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.primaryDeep, 0.06),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primaryDeep, 0.1),
  },
  contextPillText: {
    fontFamily: Theme.font.semibold,
    fontSize: 10.5,
    color: Theme.colors.textCharcoal,
  },
  zLayer: {
    position: 'relative',
    zIndex: 1,
  },
  modeCard: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  modeRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  modeCardSelected: {
    borderWidth: 1.5,
    borderColor: withAlpha(Theme.colors.primary, 0.35),
  },
  modeTextWrap: {
    flex: 1,
    gap: 2,
  },
  modeTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 14.5,
    color: Theme.colors.primaryDeep,
  },
  modeSubtitle: {
    fontFamily: Theme.font.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: Theme.colors.muted,
  },
  modeCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeCheckActive: {
    backgroundColor: Theme.colors.primary,
  },
  modeCheckIdle: {
    borderWidth: 1.5,
    borderColor: withAlpha(Theme.colors.primaryDeep, 0.16),
  },
  newChatBtn: {
    marginBottom: 20,
  },
  emptyHistory: {
    paddingHorizontal: 14,
    paddingVertical: 16,
  },
  emptyHistoryInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  emptyHistoryText: {
    flex: 1,
    fontFamily: Theme.font.regular,
    fontSize: 13,
    lineHeight: 18,
    color: Theme.colors.muted,
  },
  threadList: {
    gap: 8,
  },
  threadRow: {
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 10,
  },
  threadRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  threadMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  threadIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: withAlpha(Theme.colors.primary, 0.08),
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadCopy: {
    flex: 1,
    gap: 1,
  },
  threadTitle: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.primaryDeep,
  },
  threadMeta: {
    fontFamily: Theme.font.regular,
    fontSize: 12,
    color: Theme.colors.muted,
  },
  trashBtn: {
    padding: 8,
  },
});
