import { useCallback, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useShallow } from 'zustand/react/shallow';
import { Theme, withAlpha } from '@/constants/theme';
import { CATEGORY_COLORS } from '@/constants/catalog';
import { AmbientGlow, GlassHeader, GlassSheet, useHeaderInset } from '@/components/glass';
import { Card } from '@/components/Card';
import { CategoryIcon } from '@/components/common/CategoryIcon';
import { IconPickerModal } from '@/components/category/IconPickerModal';
import {
  getDefaultCategoryIcon,
  getDefaultCategoryColor,
} from '@/components/category/defaults';
import { getCategories, type CategoryInput } from '@/db/queries/categories';
import type { Category, CategoryType } from '@/db/types';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { EmptyState } from '@/components/EmptyState';

export function CategoriesScreen() {
  const router = useRouter();
  const { addCategory, editCategory, hideCategory } = useFinanceStore(
    useShallow((state) => ({
      addCategory: state.addCategory,
      editCategory: state.editCategory,
      hideCategory: state.hideCategory,
    }))
  );
  const [rows, setRows] = useState<Category[]>([]);
  const [editor, setEditor] = useState<Category | 'new' | null>(null);
  const [kind, setKind] = useState<CategoryType>('expense');
  const insets = useSafeAreaInsets();
  const headerInset = useHeaderInset(6);

  const refresh = useCallback(async () => {
    setRows(await getCategories(undefined, { includeHidden: true }));
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh().catch(() => {});
    }, [refresh])
  );

  const visible = rows.filter((row) => row.type === kind && !row.hidden);
  const hidden = rows.filter((row) => row.type === kind && row.hidden);

  const save = async (input: CategoryInput) => {
    if (editor === 'new') await addCategory(input);
    else if (editor) await editCategory(editor.id, input);
    setEditor(null);
    await refresh();
  };

  return (
    <View style={styles.safe}>
      <AmbientGlow />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: headerInset, paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.chips}>
          {(['expense', 'income'] as const).map((option) => (
            <TouchableOpacity
              key={option}
              style={[styles.chip, kind === option && styles.chipOn]}
              onPress={() => setKind(option)}
              accessibilityRole="button"
              accessibilityState={{ selected: kind === option }}
              accessibilityLabel={option === 'expense' ? 'Expense' : 'Income'}>
              <Text style={[styles.chipText, kind === option && styles.chipTextOn]}>
                {option === 'expense' ? 'Expense' : 'Income'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={styles.add} activeOpacity={0.8} onPress={() => setEditor('new')} accessibilityRole="button" accessibilityLabel="Add category">
          <Plus size={18} color={Theme.colors.white} />
          <Text style={styles.addText}>Add category</Text>
        </TouchableOpacity>

        {visible.length === 0 ? (
          <EmptyState
            title="No categories here"
            message="Add one so expenses and income have a place to land."
            actionLabel="Add category"
            onAction={() => setEditor('new')}
          />
        ) : null}
        {visible.length > 0 ? (
          <Card style={styles.segmentedList}>
            {visible.map((row, index) => {
              const isFirstItem = index === 0;
              const isLastItem = index === visible.length - 1;

              return (
                <TouchableOpacity
                  key={row.id}
                  activeOpacity={0.8}
                  onPress={() => setEditor(row)}
                  style={[
                    styles.card,
                    styles.segmentedItem,
                    isFirstItem && styles.segmentedItemFirst,
                    isLastItem && styles.segmentedItemLast,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={row.name}>
                  <CategoryIcon iconName={row.icon} color={row.color} />
                  <View style={styles.text}>
                    <Text style={styles.name}>{row.name}</Text>
                    <Text style={styles.meta}>{row.isDefault ? 'Default' : 'Custom'}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </Card>
        ) : null}

        {hidden.length > 0 ? (
          <View style={styles.hiddenBlock}>
            <Text style={styles.section}>Hidden</Text>
            <Card style={styles.segmentedList}>
              {hidden.map((row, index) => {
                const isFirstItem = index === 0;
                const isLastItem = index === hidden.length - 1;

                return (
                  <TouchableOpacity
                    key={row.id}
                    activeOpacity={0.8}
                    onPress={() => {
                      hideCategory(row.id, false)
                        .then(refresh)
                        .catch(() => {});
                    }}
                    style={[
                      styles.card,
                      styles.segmentedItem,
                      isFirstItem && styles.segmentedItemFirst,
                      isLastItem && styles.segmentedItemLast,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Show ${row.name} again`}>
                    <CategoryIcon iconName={row.icon} color={row.color} />
                    <View style={styles.text}>
                      <Text style={styles.name}>{row.name}</Text>
                      <Text style={styles.meta}>Tap to show again</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </Card>
          </View>
        ) : null}
      </ScrollView>
      <GlassHeader
        title="Categories"
        onBack={() => { if (router.canGoBack()) router.back(); else router.replace('/'); }}
      />

      <CategoryEditor
        key={editor === 'new' ? `new-${kind}` : editor?.id ?? 'closed'}
        visible={editor != null}
        category={editor && editor !== 'new' ? editor : null}
        defaultType={kind}
        onClose={() => setEditor(null)}
        onSave={save}
        onHide={
          editor && editor !== 'new'
            ? async () => {
                await hideCategory(editor.id, true);
                setEditor(null);
                await refresh();
              }
            : undefined
        }
      />
    </View>
  );
}

function CategoryEditor({
  visible,
  category,
  defaultType,
  onClose,
  onSave,
  onHide,
}: {
  visible: boolean;
  category: Category | null;
  defaultType: CategoryType;
  onClose: () => void;
  onSave: (input: CategoryInput) => Promise<void>;
  onHide?: () => Promise<void>;
}) {
  const [name, setName] = useState(category?.name ?? '');
  const [type, setType] = useState<CategoryType>(category?.type ?? defaultType);
  const [icon, setIcon] = useState(category?.icon ?? (category?.type === 'income' ? 'salary' : 'food'));
  const [color, setColor] = useState(category?.color ?? CATEGORY_COLORS[0]);
  const [hasManualIcon, setHasManualIcon] = useState(Boolean(category?.icon));
  const [hasManualColor, setHasManualColor] = useState(Boolean(category?.color));
  const [showIconPicker, setShowIconPicker] = useState(false);

  const handleNameChange = (text: string) => {
    setName(text);
    if (!hasManualIcon && text.trim().length > 1) {
      const autoIcon = getDefaultCategoryIcon(text, type);
      if (autoIcon) {
        setIcon(autoIcon);
      }
    }
    if (!hasManualColor && text.trim().length > 1) {
      const autoColor = getDefaultCategoryColor(text, type);
      if (autoColor) {
        setColor(autoColor);
      }
    }
  };

  const handleTypeChange = (newType: CategoryType) => {
    setType(newType);
    if (!hasManualIcon) {
      const autoIcon = getDefaultCategoryIcon(name, newType);
      if (autoIcon) {
        setIcon(autoIcon);
      }
    }
    if (!hasManualColor) {
      const autoColor = getDefaultCategoryColor(name, newType);
      if (autoColor) {
        setColor(autoColor);
      }
    }
  };

  const submit = async () => {
    if (!name.trim()) {
      Alert.alert('Name the category', 'Add a short name.');
      return;
    }
    try {
      await onSave({ name, type, icon, color });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Try that again.';
      Alert.alert('Could not save', message);
    }
  };

  return (
    <>
    <GlassSheet
      visible={visible}
      title={category ? 'Edit category' : 'New category'}
      onClose={onClose}>
          <TextInput
            style={styles.field}
            placeholder="Name (e.g. Groceries, Netflix, Fuel)"
            placeholderTextColor={Theme.colors.muted}
            value={name}
            onChangeText={handleNameChange}
          />
          <View style={styles.chips}>
            {(['expense', 'income'] as const).map((option) => (
              <TouchableOpacity
                key={option}
                style={[styles.chip, type === option && styles.chipOn]}
                onPress={() => handleTypeChange(option)} accessibilityRole="button" accessibilityLabel={option}>
                <Text style={[styles.chipText, type === option && styles.chipTextOn]}>
                  {option === 'expense' ? 'Expense' : 'Income'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Icon Header & Selection */}
          <View style={styles.iconHeaderRow}>
            <Text style={styles.label}>Category Icon</Text>
            <TouchableOpacity
              onPress={() => setShowIconPicker(true)}
              style={styles.browseAllBtn}
              accessibilityRole="button"
              accessibilityLabel="Browse all icons">
              <Text style={styles.browseAllText}>Browse all icons</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.selectedIconCard, { borderColor: color, backgroundColor: `${color}14` }]}
            onPress={() => setShowIconPicker(true)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Open icon picker">
            <CategoryIcon iconName={icon} color={color} size={24} containerSize={48} />
            <View style={styles.selectedIconTextGroup}>
              <Text style={styles.selectedIconLabel}>Tap to change icon</Text>
              <Text style={styles.selectedIconSub}>Explore 60+ categorized & merchant icons</Text>
            </View>
          </TouchableOpacity>

          {/* Quick suggestions row */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickIconsScroll}>
            {['food', 'groceries', 'shopping', 'transport', 'fuel', 'home', 'rent', 'electricity', 'internet', 'mobile', 'healthcare', 'medicines', 'education', 'entertainment', 'subscriptions', 'salary', 'freelance', 'investments'].map((item) => (
              <TouchableOpacity
                key={item}
                onPress={() => {
                  setIcon(item);
                  setHasManualIcon(true);
                }}
                style={[styles.quickIconBtn, icon === item && { borderColor: color, backgroundColor: `${color}20` }]}
                accessibilityRole="button"
                accessibilityLabel={item}>
                <CategoryIcon iconName={item} color={icon === item ? color : Theme.colors.muted} size={18} containerSize={38} />
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={styles.label}>Color</Text>
          <View style={styles.chips}>
            {CATEGORY_COLORS.map((item) => (
              <TouchableOpacity
                key={item}
                style={[styles.swatch, { backgroundColor: item }, color === item && styles.swatchOn]}
                onPress={() => {
                  setColor(item);
                  setHasManualColor(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Color ${item}`}
              />
            ))}
          </View>
          <TouchableOpacity style={styles.add} onPress={submit} accessibilityRole="button" accessibilityLabel="Save">
            <Text style={styles.addText}>Save</Text>
          </TouchableOpacity>
          {onHide ? (
            <TouchableOpacity
              onPress={() => {
                Alert.alert('Hide this category?', 'Past transactions keep it. New ones will not offer it.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Hide', style: 'destructive', onPress: () => onHide().catch(() => {}) },
                ]);
              }} accessibilityRole="button" accessibilityLabel="Hide category">
              <Text style={styles.hide}>Hide category</Text>
            </TouchableOpacity>
          ) : null}
    </GlassSheet>

      <IconPickerModal
        visible={showIconPicker}
        selectedIcon={icon}
        tintColor={color}
        onSelect={(newIcon) => {
          setIcon(newIcon);
          setHasManualIcon(true);
        }}
        onClose={() => setShowIconPicker(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Theme.colors.background },
  glow: {
    position: 'absolute',
    top: -60,
    right: -40,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: Theme.colors.primaryLight,
    opacity: 0.55,
  },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: Theme.colors.white },
  chipOn: { backgroundColor: Theme.colors.primary },
  chipText: { fontFamily: Theme.font.semibold, fontSize: 13, color: Theme.colors.text },
  chipTextOn: { color: Theme.colors.white },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.colors.primary,
    height: 56,
    borderRadius: Theme.radii.full,
    marginBottom: 16,
    ...Theme.shadowStyles.button,
  },
  addText: { fontFamily: Theme.font.bold, fontSize: 16, color: Theme.colors.white },
  segmentedList: {
    backgroundColor: 'transparent',
    padding: 0,
    gap: 2,
    borderWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
  },
  segmentedItem: {
    backgroundColor: Theme.colors.card,
    borderRadius: 4,
    borderBottomWidth: 0,
  },
  segmentedItemFirst: {
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
  },
  segmentedItemLast: {
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: Theme.colors.card,
    borderWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
  },
  text: { flex: 1 },
  name: { fontFamily: Theme.font.bold, fontSize: 16, color: Theme.colors.text },
  meta: { fontFamily: Theme.font.medium, fontSize: 12, color: Theme.colors.muted, marginTop: 2 },
  hiddenBlock: { marginTop: 12 },
  section: { fontFamily: Theme.font.bold, fontSize: 18, color: Theme.colors.text, marginBottom: 8 },
  field: {
    backgroundColor: Theme.colors.white,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: Theme.font.medium,
    fontSize: 16,
    color: Theme.colors.text,
    marginBottom: 12,
  },
  label: { fontFamily: Theme.font.semibold, fontSize: 13, color: Theme.colors.muted, marginBottom: 8 },
  iconOn: { borderWidth: 2, borderColor: Theme.colors.primary, borderRadius: 24 },
  swatch: { width: 28, height: 28, borderRadius: 14 },
  swatchOn: { borderWidth: 2, borderColor: Theme.colors.text },
  hide: { fontFamily: Theme.font.semibold, color: Theme.colors.danger, textAlign: 'center', marginTop: 16, fontSize: 15 },
  iconHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  browseAllBtn: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: withAlpha(Theme.colors.black, 0.05),
  },
  browseAllText: {
    fontFamily: Theme.font.semibold,
    fontSize: 12,
    color: Theme.colors.primary,
  },
  selectedIconCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    marginBottom: 10,
    gap: 12,
  },
  selectedIconTextGroup: {
    flex: 1,
  },
  selectedIconLabel: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.text,
  },
  selectedIconSub: {
    fontFamily: Theme.font.regular,
    fontSize: 12,
    color: Theme.colors.muted,
  },
  quickIconsScroll: {
    gap: 8,
    paddingVertical: 4,
    marginBottom: 12,
  },
  quickIconBtn: {
    borderRadius: 19,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
});
