import React, { useState, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, X, Check } from 'lucide-react-native';
import { Theme, withAlpha } from '@/constants/theme';
import type { IconGroup, IconDefinition } from './types';
import { ALL_ICON_DEFINITIONS, resolveIconDefinition } from './registry';
import { FinanceIcon } from './FinanceIcon';

export interface IconPickerModalProps {
  visible: boolean;
  selectedIcon?: string | null;
  tintColor?: string;
  onSelect: (iconId: string) => void;
  onClose: () => void;
}

type TabFilter = 'all' | IconGroup;

const TABS: { id: TabFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'expense', label: 'Expenses' },
  { id: 'income', label: 'Income' },
  { id: 'finance', label: 'Finance' },
  { id: 'merchant', label: 'Merchants' },
];

export const IconPickerModal: React.FC<IconPickerModalProps> = ({
  visible,
  selectedIcon,
  tintColor = Theme.colors.primary,
  onSelect,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<TabFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Canonicalize selected ID in case it was a legacy alias
  const currentDef = resolveIconDefinition(selectedIcon);
  const activeIconId = currentDef ? currentDef.id : selectedIcon;

  const filteredIcons = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return ALL_ICON_DEFINITIONS.filter((item: IconDefinition) => {
      // 1. Group filter
      if (activeTab !== 'all' && item.group !== activeTab) {
        return false;
      }

      // 2. Search query filter
      if (!query) return true;

      if (item.id.toLowerCase().includes(query)) return true;
      if (item.name.toLowerCase().includes(query)) return true;
      if (item.keywords.some((k) => k.toLowerCase().includes(query))) return true;

      return false;
    });
  }, [activeTab, searchQuery]);

  const handlePick = (id: string) => {
    onSelect(id);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerTextGroup}>
            <Text style={styles.headerTitle}>Select an Icon</Text>
            <Text style={styles.headerSubtitle}>
              {filteredIcons.length} available icons for your finances
            </Text>
          </View>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close icon picker">
            <X size={20} color={Theme.colors.text} />
          </TouchableOpacity>
        </View>

        {/* Search Bar */}
        <View style={styles.searchContainer}>
          <Search size={18} color={Theme.colors.muted} />
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search icons (e.g. food, uber, rent, pet)..."
            placeholderTextColor={Theme.colors.muted}
            clearButtonMode="while-editing"
            autoCorrect={false}
          />
          {searchQuery.length > 0 && Platform.OS !== 'ios' ? (
            <TouchableOpacity onPress={() => setSearchQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
              <X size={16} color={Theme.colors.muted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Filter Tabs */}
        <View style={styles.tabsContainer}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabsScroll}>
            {TABS.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  style={[styles.tabChip, isSelected && styles.tabChipActive]}
                  onPress={() => setActiveTab(tab.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Filter by ${tab.label}`}>
                  <Text
                    style={[styles.tabChipText, isSelected && styles.tabChipTextActive]}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Icons Grid */}
        <ScrollView
          contentContainerStyle={styles.gridContainer}
          keyboardShouldPersistTaps="handled">
          {filteredIcons.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>No matching icons</Text>
              <Text style={styles.emptySubtitle}>
                {'Try searching for another keyword like "coffee", "car", "salary", or "netflix"'}
              </Text>
            </View>
          ) : (
            <View style={styles.grid}>
              {filteredIcons.map((item) => {
                const isSelected = activeIconId === item.id;
                const iconColor = isSelected
                  ? tintColor
                  : item.isBrand && item.brandColor
                  ? item.brandColor
                  : Theme.colors.text;

                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.iconCell,
                      isSelected && {
                        borderColor: tintColor,
                        backgroundColor: `${tintColor}15`,
                      },
                    ]}
                    onPress={() => handlePick(item.id)}
                    accessibilityRole="button"
                    accessibilityLabel={item.name}>
                    <View
                      style={[
                        styles.iconBadge,
                        {
                          backgroundColor: isSelected
                            ? `${tintColor}22`
                            : withAlpha(Theme.colors.black, 0.04),
                        },
                      ]}>
                      <FinanceIcon
                        name={item.id}
                        size={24}
                        color={iconColor}
                        preserveBrandColor
                      />
                    </View>
                    <Text
                      style={[
                        styles.iconLabel,
                        isSelected && { color: tintColor, fontFamily: Theme.font.bold },
                      ]}
                      numberOfLines={1}>
                      {item.name}
                    </Text>
                    {isSelected ? (
                      <View style={[styles.checkCircle, { backgroundColor: tintColor }]}>
                        <Check size={10} color={Theme.colors.white} strokeWidth={3} />
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  headerTextGroup: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 20,
    fontFamily: Theme.font.bold,
    color: Theme.colors.text,
  },
  headerSubtitle: {
    fontSize: 13,
    fontFamily: Theme.font.regular,
    color: Theme.colors.muted,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
    ...Theme.shadowStyles.soft,
    elevation: 2,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.card,
    marginHorizontal: 20,
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: withAlpha(Theme.colors.black, 0.06),
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: Theme.font.medium,
    color: Theme.colors.text,
    padding: 0,
  },
  tabsContainer: {
    marginTop: 12,
    marginBottom: 8,
  },
  tabsScroll: {
    paddingHorizontal: 20,
    gap: 8,
  },
  tabChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: withAlpha(Theme.colors.black, 0.05),
  },
  tabChipActive: {
    backgroundColor: Theme.colors.primaryDeep,
  },
  tabChipText: {
    fontSize: 13,
    fontFamily: Theme.font.semibold,
    color: Theme.colors.muted,
  },
  tabChipTextActive: {
    color: Theme.colors.white,
  },
  gridContainer: {
    paddingHorizontal: 16,
    paddingBottom: 40,
    paddingTop: 8,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  iconCell: {
    width: '22.8%', // 4 per row nicely spaced
    aspectRatio: 0.95,
    backgroundColor: Theme.colors.card,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
    borderWidth: 1.5,
    borderColor: 'transparent',
    position: 'relative',
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  iconLabel: {
    fontSize: 11,
    fontFamily: Theme.font.medium,
    color: Theme.colors.text,
    textAlign: 'center',
    width: '100%',
  },
  checkCircle: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 30,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: Theme.font.bold,
    color: Theme.colors.text,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    fontFamily: Theme.font.regular,
    color: Theme.colors.muted,
    textAlign: 'center',
    lineHeight: 18,
  },
});
