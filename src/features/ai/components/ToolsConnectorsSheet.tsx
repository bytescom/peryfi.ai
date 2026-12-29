import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ArrowRight,
  Calendar,
  CalendarDays,
  Check,
  Clock,
  FileSpreadsheet,
  HardDrive,
  Landmark,
  Mail,
  MessageCircle,
  Play,
  Plus,
  Receipt,
  Repeat,
  Smartphone,
  Tags,
  Target,
  Wallet,
} from 'lucide-react-native';
import { GlassSegmented } from '@/components/glass/GlassSegmented';
import { GlassSheet } from '@/components/glass/GlassSheet';
import { GlassSurface } from '@/components/glass/GlassSurface';
import { Theme, withAlpha } from '@/constants/theme';
import {
  AI_CONNECTORS,
  useAiConnectorsStore,
  type AIConnectorId,
} from '@/stores/aiConnectorsStore';
import { haptics } from '@/utils/haptics';

type SheetFilter = 'all' | 'tools' | 'connectors';

const FILTER_OPTIONS: { value: SheetFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'tools', label: 'Money Tools' },
  { value: 'connectors', label: 'Connectors' },
];

const MONEY_TOOLS = [
  { id: 'insights', label: 'All Spending', icon: Receipt, route: '/insights' },
  { id: 'calendar', label: 'Calendar', icon: Calendar, route: '/calendar' },
  { id: 'subscriptions', label: 'Subscriptions', icon: Repeat, route: '/subscriptions' },
  { id: 'goals', label: 'Goals', icon: Target, route: '/goals' },
  { id: 'scheduled', label: 'Scheduled', icon: Clock, route: '/scheduled' },
  { id: 'loans', label: 'Loans', icon: Landmark, route: '/loans' },
  { id: 'accounts', label: 'Accounts', icon: Wallet, route: '/accounts' },
  { id: 'categories', label: 'Categories', icon: Tags, route: '/categories' },
];

function ConnectorIcon({ id, active }: { id: AIConnectorId; active: boolean }) {
  const color = active ? Theme.colors.white : Theme.colors.primary;
  const size = 18;
  const strokeWidth = 2.1;

  switch (id) {
    case 'gmail':
      return <Mail size={size} color={color} strokeWidth={strokeWidth} />;
    case 'google_calendar':
      return <CalendarDays size={size} color={color} strokeWidth={strokeWidth} />;
    case 'google_drive':
      return <HardDrive size={size} color={color} strokeWidth={strokeWidth} />;
    case 'sms_upi':
      return <Smartphone size={size} color={color} strokeWidth={strokeWidth} />;
    case 'bank_statement':
      return <FileSpreadsheet size={size} color={color} strokeWidth={strokeWidth} />;
    case 'whatsapp_receipts':
      return <MessageCircle size={size} color={color} strokeWidth={strokeWidth} />;
  }
}

export interface ToolsConnectorsSheetProps {
  visible: boolean;
  onClose: () => void;
  onOpenRoute: (route: string) => void;
  onRunPrompt: (prompt: string) => void;
}

/**
 * Liquid Glass bottom sheet giving direct access to all Money Tools and
 * essential Connectors (Gmail, Google Calendar, Google Drive, SMS/UPI, etc.)
 * straight from the AI chat experience.
 */
export function ToolsConnectorsSheet({
  visible,
  onClose,
  onOpenRoute,
  onRunPrompt,
}: ToolsConnectorsSheetProps) {
  const [filter, setFilter] = useState<SheetFilter>('all');
  const connected = useAiConnectorsStore((s) => s.connected);
  const toggleConnector = useAiConnectorsStore((s) => s.toggleConnector);

  const showTools = filter === 'all' || filter === 'tools';
  const showConnectors = filter === 'all' || filter === 'connectors';

  return (
    <GlassSheet
      visible={visible}
      onClose={onClose}
      title="Tools & Connectors"
      maxHeightRatio={0.86}>
      <View style={styles.segmentWrap}>
        <GlassSegmented<SheetFilter>
          value={filter}
          onChange={setFilter}
          options={FILTER_OPTIONS}
          size="sm"
          accessibilityLabel="Filter tools and connectors"
        />
      </View>

      {showTools ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Money Tools</Text>

          <View style={styles.toolGrid}>
            {MONEY_TOOLS.map((tool) => {
              const Icon = tool.icon;
              return (
                <Pressable
                  key={tool.id}
                  onPress={() => {
                    haptics.tap();
                    onClose();
                    onOpenRoute(tool.route);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${tool.label}`}
                  style={({ pressed }) => [styles.toolGridCell, pressed && styles.pressed]}>
                  <GlassSurface
                    tone="light"
                    mode="static"
                    radius={18}
                    style={styles.toolCard}>
                    <View style={[styles.zLayer, styles.toolCardInner]}>
                      <View style={styles.toolIconBubble}>
                        <Icon size={18} color={Theme.colors.primary} strokeWidth={2.2} />
                      </View>
                      <Text style={styles.toolLabel} numberOfLines={1}>
                        {tool.label}
                      </Text>
                    </View>
                  </GlassSurface>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => {
              haptics.press();
              onClose();
              onOpenRoute('/transactions/new');
            }}
            accessibilityRole="button"
            accessibilityLabel="Log a new transaction"
            style={({ pressed }) => [styles.addTxWrap, pressed && styles.pressed]}>
            <GlassSurface tone="brand" mode="static" radius={18} style={styles.addTxGlass}>
              <View style={[styles.zLayer, styles.addTxInner]}>
                <View style={styles.addTxLeft}>
                  <Plus size={18} color={Theme.colors.white} strokeWidth={2.6} />
                  <Text style={styles.addTxText}>Log a new transaction</Text>
                </View>
                <ArrowRight size={16} color={Theme.colors.white} strokeWidth={2.4} />
              </View>
            </GlassSurface>
          </Pressable>
        </View>
      ) : null}

      {showConnectors ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Connectors</Text>

          <View style={styles.connectorList}>
            {AI_CONNECTORS.map((item) => {
              const isConnected = connected[item.id];
              return (
                <GlassSurface
                  key={item.id}
                  tone="light"
                  mode="static"
                  radius={18}
                  style={[
                    styles.connectorCard,
                    isConnected && styles.connectorCardActive,
                  ]}>
                  <View style={[styles.zLayer, styles.connectorInner]}>
                    <View
                      style={[
                        styles.connectorIconWrap,
                        isConnected && styles.connectorIconWrapActive,
                      ]}>
                      <ConnectorIcon id={item.id} active={isConnected} />
                    </View>

                    <View style={styles.connectorMeta}>
                      <View style={styles.connectorTitleRow}>
                        <Text style={styles.connectorName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <View style={styles.connectorBadge}>
                          <Text style={styles.connectorBadgeText}>{item.badge}</Text>
                        </View>
                      </View>
                      <Text style={styles.connectorDesc} numberOfLines={1}>
                        {item.description}
                      </Text>
                    </View>

                    <View style={styles.connectorActions}>
                      {isConnected ? (
                        <Pressable
                          onPress={() => {
                            haptics.tap();
                            onClose();
                            onRunPrompt(item.actionPrompt);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`Run ${item.name}`}
                          style={({ pressed }) => [styles.runPill, pressed && styles.pressed]}>
                          <Play size={11} color={Theme.colors.primary} strokeWidth={2.4} />
                          <Text style={styles.runPillText}>Run</Text>
                        </Pressable>
                      ) : null}

                      <Pressable
                        onPress={() => toggleConnector(item.id)}
                        accessibilityRole="button"
                        accessibilityLabel={
                          isConnected ? `Disconnect ${item.name}` : `Connect ${item.name}`
                        }
                        style={({ pressed }) => [
                          styles.connectPill,
                          isConnected && styles.connectPillActive,
                          pressed && styles.pressed,
                        ]}>
                        {isConnected ? (
                          <>
                            <Check size={12} color={Theme.colors.white} strokeWidth={2.6} />
                            <Text style={styles.connectPillTextActive}>Connected</Text>
                          </>
                        ) : (
                          <Text style={styles.connectPillText}>Connect</Text>
                        )}
                      </Pressable>
                    </View>
                  </View>
                </GlassSurface>
              );
            })}
          </View>
        </View>
      ) : null}
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  segmentWrap: {
    marginBottom: 16,
  },
  section: {
    marginBottom: 18,
  },
  sectionLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 11.5,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: Theme.colors.muted,
    marginBottom: 10,
    marginLeft: 4,
  },
  zLayer: {
    position: 'relative',
    zIndex: 1,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
  toolGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  toolGridCell: {
    width: '48.5%',
  },
  toolCard: {
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  toolCardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  toolIconBubble: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.85),
  },
  toolLabel: {
    flex: 1,
    fontFamily: Theme.font.bold,
    fontSize: 13.5,
    color: Theme.colors.primaryDeep,
    letterSpacing: -0.2,
  },
  addTxWrap: {
    marginTop: 12,
  },
  addTxGlass: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  addTxInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  addTxLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  addTxText: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.white,
  },
  connectorList: {
    gap: 10,
  },
  connectorCard: {
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  connectorCardActive: {
    borderWidth: 1.2,
    borderColor: withAlpha(Theme.colors.primary, 0.28),
  },
  connectorInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  connectorIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.85),
  },
  connectorIconWrapActive: {
    backgroundColor: Theme.colors.primary,
  },
  connectorMeta: {
    flex: 1,
    minWidth: 0,
  },
  connectorTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  connectorName: {
    fontFamily: Theme.font.bold,
    fontSize: 13.5,
    color: Theme.colors.primaryDeep,
    letterSpacing: -0.15,
    flexShrink: 1,
  },
  connectorBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.growth, 0.14),
  },
  connectorBadgeText: {
    fontFamily: Theme.font.bold,
    fontSize: 9.5,
    color: Theme.colors.primary,
  },
  connectorDesc: {
    fontFamily: Theme.font.regular,
    fontSize: 11.5,
    color: Theme.colors.muted,
    marginTop: 2,
  },
  connectorActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  runPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.primaryLight, 0.9),
  },
  runPillText: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    color: Theme.colors.primary,
  },
  connectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Theme.radii.full,
    backgroundColor: withAlpha(Theme.colors.white, 0.85),
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.primary, 0.2),
  },
  connectPillActive: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
  connectPillText: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    color: Theme.colors.primaryDeep,
  },
  connectPillTextActive: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    color: Theme.colors.white,
  },
});

export default ToolsConnectorsSheet;
