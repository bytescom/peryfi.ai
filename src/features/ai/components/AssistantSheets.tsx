import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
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
import { ASSISTANT_MODES } from '../utils/localAssistant';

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
