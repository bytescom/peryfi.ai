import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ArrowRight,
  Check,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react-native';
import { Button } from '@/components/common/Button';
import { GlassSheet } from '@/components/glass/GlassSheet';
import { GlassSurface } from '@/components/glass/GlassSurface';
import { Theme, withAlpha } from '@/constants/theme';
import { haptics } from '@/utils/haptics';
import type { AIConversationThread, AssistantMode } from '../types';
import { ASSISTANT_MODES, QUICK_PROMPTS } from '../utils/localAssistant';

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
            <Sparkles size={18} color={Theme.colors.primary} strokeWidth={2} />
            <Text style={styles.emptyHistoryText}>
              Your conversations from this session will appear here.
            </Text>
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
                </GlassSurface>
              );
            })}
          </View>
        )}
      </View>
    </GlassSheet>
  );
}

export interface QuickPromptsSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelectPrompt: (prompt: string) => void;
  onAddTransaction: () => void;
}

export function QuickPromptsSheet({
  visible,
  onClose,
  onSelectPrompt,
  onAddTransaction,
}: QuickPromptsSheetProps) {
  return (
    <GlassSheet
      visible={visible}
      onClose={onClose}
      title="Quick Prompts"
      maxHeightRatio={0.75}>
      <View style={styles.promptList}>
        {QUICK_PROMPTS.map((item) => (
          <Pressable
            key={item.prompt}
            onPress={() => {
              haptics.tap();
              onClose();
              onSelectPrompt(item.prompt);
            }}
            accessibilityRole="button"
            accessibilityLabel={item.label}>
            <GlassSurface tone="light" mode="static" radius={16} style={styles.promptRow}>
              <View style={styles.promptLeft}>
                <Sparkles size={15} color={Theme.colors.primary} strokeWidth={2.2} />
                <Text style={styles.promptLabel}>{item.label}</Text>
              </View>
              <ArrowRight size={15} color={Theme.colors.muted} strokeWidth={2.2} />
            </GlassSurface>
          </Pressable>
        ))}
      </View>

      <Pressable
        onPress={() => {
          haptics.tap();
          onClose();
          onAddTransaction();
        }}
        accessibilityRole="button"
        accessibilityLabel="Log a new transaction"
        style={styles.shortcutWrap}>
        <GlassSurface tone="brand" mode="static" radius={16} style={styles.shortcutRow}>
          <View style={styles.promptLeft}>
            <Plus size={16} color={Theme.colors.white} strokeWidth={2.6} />
            <Text style={styles.shortcutText}>Log a new transaction</Text>
          </View>
          <ArrowRight size={15} color={Theme.colors.white} strokeWidth={2.4} />
        </GlassSurface>
      </Pressable>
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
  modeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 16,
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
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 10,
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
  promptList: {
    gap: 8,
    marginBottom: 14,
  },
  promptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 10,
  },
  promptLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  promptLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.primaryDeep,
    flex: 1,
  },
  shortcutWrap: {
    marginBottom: 4,
  },
  shortcutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  shortcutText: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.white,
  },
});
