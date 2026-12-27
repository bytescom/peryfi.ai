import { ActionModal } from '@/components/ActionModal';
import {
    FinanceIcon,
    getAccountColor,
    getAccountIconName,
    getDefaultCategoryColor,
    getDefaultCategoryIcon,
    IconPickerModal,
} from '@/components/category';
import {
    matchTransactionIcon,
    suggestCategoryForMerchant,
} from '@/components/category/matcher';
import { CategoryIcon } from '@/components/common/CategoryIcon';
import { Button } from '@/components/common/Button';
import { AmbientGlow, GlassCircleButton, GlassOverlay, GlassSurface } from '@/components/glass';
import { CATEGORY_COLORS, CATEGORY_ICONS } from '@/constants/catalog';
import { Theme, withAlpha } from '@/constants/theme';
import {
    deleteAttachment,
    getAttachmentsForTransaction,
    saveAttachment,
} from '@/db/queries/attachments';
import { getGoals } from '@/db/queries/goals';
import { getTransactionById, type EnrichedTransaction } from '@/db/queries/transactions';
import type { Goal, TransactionAttachment } from '@/db/types';
import { getPreferences } from '@/db/queries/preferences';
import { documentStorageService } from '@/lib/storage/documentStorageService';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { localDateISO } from '@/utils/dates';
import {
    formatFileSize,
    isImageDocument,
    isPdfDocument,
    processDocument,
    type ProcessedDocument,
} from '@/utils/documentOptimizer';
import { currencySymbol, formatCurrency, formatRawCurrency } from '@/utils/formatters';
import {
  getBaseCurrency,
  resolveBaseAmountForSave,
  toBaseAmount,
  toDisplayAmountInput,
} from '@/utils/currencyPreference';
import { performSync } from '@/utils/syncManager';
import {
  saveTransactionDraft,
  loadTransactionDraft,
  clearTransactionDraft,
} from '@/utils/transactionDraft';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import {
    ArrowDownLeft,
    ArrowLeft,
    ArrowLeftRight,
    ArrowRight,
    ArrowUpRight,
    Calendar,
    Check,
    ChevronRight,
    FileText,
    FileUp,
    Image as ImageIcon,
    Info,
    Pencil,
    Plus,
    Receipt,
    Search,
    Target,
    Trash2,
    Type,
    X,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Image,
    KeyboardAvoidingView,
    Linking,
    Modal,
    Platform,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { useShallow } from 'zustand/react/shallow';
import {
    DatePickerModal,
    TimePickerModal,
    DEFAULT_EXPENSE_CATEGORIES,
    DEFAULT_INCOME_CATEGORIES,
    QUICK_EXPENSE_ITEMS,
    QUICK_INCOME_ITEMS,
    TRANSFER_CHIPS,
    TransferAccountPickerModal,
} from '../components';
import { styles } from './transactionEditorStyles';

function cleanNoteText(rawNote?: string | null, categoryName?: string | null): string {
  if (!rawNote) return '';
  let raw = rawNote;
  // Strip leading bracket tag if it matches category name, 'Default', or a known transfer tag
  const bracketMatch = raw.match(/^\[(.*?)\]\s*/);
  if (bracketMatch) {
    const tagContent = bracketMatch[1];
    if (
      (categoryName && tagContent.toLowerCase() === categoryName.toLowerCase()) ||
      tagContent === 'Default' ||
      TRANSFER_CHIPS.some((c) => c.name.toLowerCase() === tagContent.toLowerCase())
    ) {
      raw = raw.replace(/^\[(.*?)\]\s*/, '');
    }
  }
  // Also remove duplicate category bracket prefixes if already present (e.g. "[Food & Dining] [Food & Dining]")
  if (categoryName) {
    const escaped = categoryName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const catRegex = new RegExp(`^\\[${escaped}\\]\\s*`, 'i');
    while (catRegex.test(raw)) {
      raw = raw.replace(catRegex, '');
    }
  }
  // Strip goal marker since goal has its own picker
  raw = raw.replace(/\s*\(Goal:\s*.*?\)/, '');
  // Strip receipt marker since receipt has its own picker
  raw = raw.replace(/\s*\[Receipt:\s*.*?\]/, '');
  return raw.trim();
}

const goalFromNote = (note?: string | null) =>
  note?.match(/\(Goal:\s*(.*?)\)/)?.[1] ?? 'No Goal';

const receiptFromNote = (note?: string | null) =>
  note?.match(/\[Receipt:\s*(.*?)\]/i)?.[1] ?? null;

const transferTagFromNote = (note?: string | null) =>
  note?.match(/^\[(?!Receipt:)(.*?)\]/i)?.[1] || 'Internal Transfer';

/** Row label for the picked transaction date: relative when possible, else a real date. */
function formatTransactionDate(d: Date): string {
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/**
 * Local date (YYYY-MM-DD) of the most recently saved transaction in this session.
 * A fresh entry seeds its date from it so back-dated bulk entry does not have to
 * re-navigate the picker to the same month for every record.
 */
let lastUsedTxDateISO: string | null = null;

export function TransactionEditorScreen() {
  const router = useRouter();
  const { id, mode, initialReceipt: paramReceipt, type: paramType } = useLocalSearchParams<{
    id?: string;
    mode?: string;
    initialReceipt?: string;
    type?: string;
  }>();
  const insets = useSafeAreaInsets();
  const {
    accounts,
    categories,
    transactions,
    currencyCode,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    addCategory,
  } = useFinanceStore(
    useShallow((state) => ({
      accounts: state.accounts,
      categories: state.categories,
      transactions: state.transactions,
      currencyCode: state.currencyCode,
      addTransaction: state.addTransaction,
      updateTransaction: state.updateTransaction,
      deleteTransaction: state.deleteTransaction,
      addCategory: state.addCategory,
    }))
  );

  const storeTx = useMemo(() => {
    return id ? transactions.find((t) => t.id === id) : undefined;
  }, [id, transactions]);

  // The store only keeps the most recent page of history; older rows are fetched on demand so
  // deep links and list taps still open the right transaction.
  const [fetchedTx, setFetchedTx] = useState<EnrichedTransaction | null>(null);
  useEffect(() => {
    if (!id || storeTx) return;
    let cancelled = false;
    getTransactionById(id)
      .then((tx) => {
        if (!cancelled) setFetchedTx(tx);
      })
      .catch(() => {
        if (!cancelled) setFetchedTx(null);
      });
    return () => {
      cancelled = true;
    };
  }, [id, storeTx]);

  const targetTx = storeTx ?? fetchedTx ?? undefined;

  const [currentMode, setCurrentMode] = useState<'create' | 'view' | 'edit'>(() => {
    if (id) {
      return mode === 'edit' ? 'edit' : 'view';
    }
    return 'create';
  });

  const isReadOnly = currentMode === 'view';

  // Core Transaction Type
  const [txType, setTxType] = useState<'expense' | 'income' | 'transfer'>(() => {
    if (targetTx?.type) return targetTx.type;
    if (paramType === 'expense' || paramType === 'income' || paramType === 'transfer') return paramType;
    return 'expense';
  });

  // Start amount blank on create so user must enter an amount; preserve for view/edit
  const [amount, setAmount] = useState<string>(() =>
    targetTx ? toDisplayAmountInput(Math.abs(targetTx.amount)) : ''
  );
  // Distinguishes an untouched prefill from a user-typed value so saving cannot drift the ledger.
  const [amountEdited, setAmountEdited] = useState(false);

  // Expense / Income Category State
  const [selectedCategoryName, setSelectedCategoryName] = useState<string>(() => {
    if (targetTx?.categoryName) return targetTx.categoryName;
    return paramType === 'income' ? 'Salary' : 'Groceries';
  });
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(() => targetTx?.categoryId || null);

  useEffect(() => {
    if (!id && !paramType) {
      getPreferences()
        .then((prefs) => {
          if (prefs.defaultType && (prefs.defaultType === 'expense' || prefs.defaultType === 'income')) {
            setTxType(prefs.defaultType);
            if (prefs.defaultType === 'income') {
              setSelectedCategoryName('Salary');
            }
          }
        })
        .catch(() => {});
    }
  }, [id, paramType]);

  // Active resolved category with canonical icon and default color
  const activeCategory = useMemo(() => {
    const matched = categories.find(
      (c) =>
        (selectedCategoryId && c.id === selectedCategoryId) ||
        c.name.toLowerCase() === selectedCategoryName.toLowerCase()
    );
    if (matched) {
      return {
        id: matched.id,
        name: matched.name,
        icon: matched.icon || getDefaultCategoryIcon(matched.name, txType),
        color: matched.color || getDefaultCategoryColor(matched.name, txType),
      };
    }
    return {
      id: selectedCategoryId,
      name: selectedCategoryName,
      icon: getDefaultCategoryIcon(selectedCategoryName, txType),
      color: getDefaultCategoryColor(selectedCategoryName, txType),
    };
  }, [categories, selectedCategoryId, selectedCategoryName, txType]);

  // Transfer Accounts State (From & To) - Derived strictly from user's configured accounts
  const [fromAccountName, setFromAccountName] = useState<string>(() => {
    if (targetTx?.type === 'transfer' && targetTx.accountName) return targetTx.accountName;
    return accounts[0]?.name || 'Cash';
  });
  const [toAccountName, setToAccountName] = useState<string>(() => {
    if (targetTx?.type === 'transfer' && targetTx.toAccountName) return targetTx.toAccountName;
    return accounts[1]?.name || '';
  });
  const [isPickingTransferTarget, setIsPickingTransferTarget] = useState<'from' | 'to' | null>(null);

  // Account State for Expense / Income
  const [selectedAccountName, setSelectedAccountName] = useState<string>(() => {
    if (targetTx?.accountName) return targetTx.accountName;
    return accounts[0]?.name || 'Cash';
  });

  // Receipt / Attachment State (Supabase Storage & Offline-First)
  const initialReceipt = useMemo(() => {
    if (paramReceipt) return paramReceipt;
    if (targetTx?.note) {
      const match = targetTx.note.match(/\[Receipt:\s*(.*?)\]/i);
      if (match) return match[1];
    }
    return null;
  }, [paramReceipt, targetTx]);
  const [receiptAttached, setReceiptAttached] = useState<string | null>(initialReceipt);
  const [pendingDoc, setPendingDoc] = useState<ProcessedDocument | null>(null);
  const [loadedAttachment, setLoadedAttachment] = useState<TransactionAttachment | null>(null);
  const [hasRemovedAttachment, setHasRemovedAttachment] = useState(false);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [signedPreviewUrl, setSignedPreviewUrl] = useState<string | null>(null);

  // Load existing SQLite attachment on edit/view
  useEffect(() => {
    let isMounted = true;
    if (targetTx?.id) {
      getAttachmentsForTransaction(targetTx.id).then((atts) => {
        if (isMounted && atts.length > 0) {
          const att = atts[0];
          setLoadedAttachment(att);
          setReceiptAttached(att.localUri || att.storagePath || att.fileName);
        }
      });
    }
    return () => {
      isMounted = false;
    };
  }, [targetTx?.id]);

  const prevParamReceiptRef = useRef(paramReceipt);
  if (paramReceipt !== prevParamReceiptRef.current) {
    prevParamReceiptRef.current = paramReceipt;
    if (paramReceipt) {
      setReceiptAttached(paramReceipt);
    }
  }

  const isImageReceipt = useMemo(() => {
    if (!receiptAttached) return false;
    if (pendingDoc) return pendingDoc.kind === 'image';
    if (loadedAttachment) return isImageDocument(loadedAttachment.fileName, loadedAttachment.contentType);
    return isImageDocument(receiptAttached);
  }, [receiptAttached, pendingDoc, loadedAttachment]);

  const isPdfReceipt = useMemo(() => {
    if (!receiptAttached) return false;
    if (pendingDoc) return pendingDoc.kind === 'pdf';
    if (loadedAttachment) return isPdfDocument(loadedAttachment.fileName, loadedAttachment.contentType);
    return isPdfDocument(receiptAttached);
  }, [receiptAttached, pendingDoc, loadedAttachment]);

  const currentFileSize = pendingDoc?.fileSize || loadedAttachment?.fileSize || 0;
  const currentFileName =
    pendingDoc?.fileName ||
    loadedAttachment?.fileName ||
    (receiptAttached ? receiptAttached.split('/').pop()?.split('?')[0] || 'Attachment' : '');

  const isAttachmentSynced = Boolean(loadedAttachment?.syncStatus === 'synced');

  const getReceiptDisplayName = (val: string) => {
    if (currentFileName) {
      return currentFileName.length > 25
        ? `${currentFileName.slice(0, 18)}...${currentFileName.slice(-6)}`
        : currentFileName;
    }
    if (val.startsWith('file:') || val.startsWith('content:') || val.startsWith('http')) {
      const rawName = val.split('/').pop()?.split('?')[0] || 'Receipt';
      return rawName.length > 25 ? `Receipt (${rawName.slice(-8)})` : rawName;
    }
    return val;
  };

  const handleOpenReceiptPreview = async () => {
    if (!receiptAttached) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    // If remote storage path exists without local file, fetch signed URL
    if (
      loadedAttachment?.storagePath &&
      !loadedAttachment.localUri &&
      !receiptAttached.startsWith('file:') &&
      !receiptAttached.startsWith('data:') &&
      !receiptAttached.startsWith('blob:')
    ) {
      const url = await documentStorageService.getSignedUrl(loadedAttachment.storagePath, 3600);
      if (url) {
        setSignedPreviewUrl(url);
      }
    }

    if (isPdfReceipt) {
      setIsPdfModalOpen(true);
    } else {
      setIsPreviewModalOpen(true);
    }
  };

  const handleRemoveReceipt = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    setReceiptAttached(null);
    setPendingDoc(null);
    setHasRemovedAttachment(true);
    Toast.show({
      type: 'info',
      text1: 'Attachment Removed',
      text2: 'Receipt detached from this transaction.',
    });
  };

  // Date & Time
  const initialDate = useMemo(() => {
    if (targetTx?.date) {
      const d = new Date(targetTx.date);
      if (!isNaN(d.getTime())) return d;
    }
    // Remember-last-date: a new entry starts on the last date used in this session
    // (falls back to today), so back-dated bulk entry skips the month navigation.
    if (lastUsedTxDateISO) {
      const [y, m, d] = lastUsedTxDateISO.split('-').map(Number);
      const remembered = new Date(y, (m || 1) - 1, d || 1);
      if (!isNaN(remembered.getTime())) return remembered;
    }
    return new Date();
  }, [targetTx]);

  const [dateLabelText, setDateLabelText] = useState<string>(() => {
    if (targetTx?.date && !Number.isNaN(new Date(targetTx.date).getTime())) {
      return formatTransactionDate(new Date(targetTx.date));
    }
    if (lastUsedTxDateISO) {
      const [y, m, d] = lastUsedTxDateISO.split('-').map(Number);
      const remembered = new Date(y, (m || 1) - 1, d || 1);
      if (!isNaN(remembered.getTime())) return formatTransactionDate(remembered);
    }
    return 'Today';
  });
  const [selectedDate, setSelectedDate] = useState<Date>(initialDate);
  const [timeHour, setTimeHour] = useState<string>(() => {
    // Time always seeds from "now" in create mode (a remembered date must not
    // drag its midnight along); edit mode keeps the transaction's own time.
    const source = targetTx?.date ? initialDate : new Date();
    const hours = source.getHours() % 12 || 12;
    return String(hours).padStart(2, '0');
  });
  const [timeMinute, setTimeMinute] = useState<string>(() => {
    const source = targetTx?.date ? initialDate : new Date();
    return String(source.getMinutes()).padStart(2, '0');
  });
  const [timePeriod, setTimePeriod] = useState<'AM' | 'PM'>(() => {
    const source = targetTx?.date ? initialDate : new Date();
    return source.getHours() >= 12 ? 'PM' : 'AM';
  });
  const dateTimeLabel = `${timeHour}:${timeMinute} ${timePeriod}`;

  const selectedDateTime = useMemo(() => {
    const d = new Date(selectedDate);
    let hours = (parseInt(timeHour, 10) || 12) % 12;
    if (timePeriod === 'PM') hours += 12;
    d.setHours(hours, parseInt(timeMinute, 10) || 0, 0, 0);
    return d;
  }, [selectedDate, timeHour, timeMinute, timePeriod]);

  // Dynamic Tags
  const [selectedTransferTag, setSelectedTransferTag] = useState<string>(() =>
    targetTx?.type === 'transfer' ? transferTagFromNote(targetTx.note) : 'Internal Transfer'
  );

  // Goals
  const [selectedGoalName, setSelectedGoalName] = useState<string>(() =>
    goalFromNote(targetTx?.note)
  );
  const [goalsList, setGoalsList] = useState<Goal[]>([]);

  // Text Inputs
  const [title, setTitle] = useState<string>(() => targetTx?.merchant || '');
  const [notes, setNotes] = useState<string>(() => cleanNoteText(targetTx?.note, targetTx?.categoryName));

  // Modals & Category Management
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [categoryFilterType, setCategoryFilterType] = useState<'all' | 'expense' | 'income'>('all');
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLORS[0]);
  const [newCatIcon, setNewCatIcon] = useState(CATEGORY_ICONS[0]);
  const [isCategoryManuallySelected, setIsCategoryManuallySelected] = useState<boolean>(Boolean(targetTx?.categoryId));
  const [isNewCatIconManual, setIsNewCatIconManual] = useState(false);
  const [showNewCatIconPicker, setShowNewCatIconPicker] = useState(false);

  const [isDateModalOpen, setIsDateModalOpen] = useState(false);
  const [isTimeModalOpen, setIsTimeModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const activeCurrency = currencySymbol() || currencyCode || '₹';
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isTwoAccountsModalOpen, setIsTwoAccountsModalOpen] = useState(false);

  // Load goals on mount
  useEffect(() => {
    getGoals()
      .then((data) => setGoalsList(data))
      .catch(() => {});
  }, []);

  const applyTransaction = (tx: EnrichedTransaction) => {
    setTxType(tx.type);
    setAmount(toDisplayAmountInput(Math.abs(tx.amount)));
    setAmountEdited(false);
    setSelectedCategoryName(tx.categoryName || (tx.type === 'income' ? 'Salary' : 'Groceries'));
    setSelectedCategoryId(tx.categoryId || null);
    setIsCategoryManuallySelected(Boolean(tx.categoryId));
    if (tx.type === 'transfer') {
      if (tx.accountName) setFromAccountName(tx.accountName);
      if (tx.toAccountName) setToAccountName(tx.toAccountName);
      setSelectedTransferTag(transferTagFromNote(tx.note));
    } else if (tx.accountName) {
      setSelectedAccountName(tx.accountName);
    }
    setTitle(tx.merchant || '');
    setNotes(cleanNoteText(tx.note, tx.categoryName));
    setSelectedGoalName(goalFromNote(tx.note));

    const d = new Date(tx.date);
    if (!Number.isNaN(d.getTime())) {
      setSelectedDate(d);
      setTimeHour(String(d.getHours() % 12 || 12).padStart(2, '0'));
      setTimeMinute(String(d.getMinutes()).padStart(2, '0'));
      setTimePeriod(d.getHours() >= 12 ? 'PM' : 'AM');
      setDateLabelText(formatTransactionDate(d));
    }

    setPendingDoc(null);
    setHasRemovedAttachment(false);
    setReceiptAttached(
      loadedAttachment
        ? loadedAttachment.localUri || loadedAttachment.storagePath || loadedAttachment.fileName
        : receiptFromNote(tx.note)
    );
  };

  // Sync state if targetTx arrives or changes after initial render
  const [prevSyncedTxId, setPrevSyncedTxId] = useState<string | undefined>(() => targetTx?.id);
  if (targetTx && targetTx.id !== prevSyncedTxId) {
    setPrevSyncedTxId(targetTx.id);
    applyTransaction(targetTx);
  }

  // Restore draft if creating a new transaction and no query parameters were passed
  useEffect(() => {
    if (!id && !targetTx && !paramReceipt && !paramType) {
      loadTransactionDraft()
        .then((draft) => {
          if (draft) {
            if (draft.amount) {
              setAmount(draft.amount);
              setAmountEdited(true);
            }
            if (draft.notes) setNotes(draft.notes);
            if (draft.merchantName) setTitle(draft.merchantName);
            if (draft.selectedCategoryId) setSelectedCategoryId(draft.selectedCategoryId);
            if (draft.selectedAccountId) setSelectedAccountName(draft.selectedAccountId);
            if (
              draft.txType &&
              (draft.txType === 'expense' || draft.txType === 'income' || draft.txType === 'transfer')
            ) {
              setTxType(draft.txType);
            }
            if (draft.destinationAccountId) setToAccountName(draft.destinationAccountId);
            if (draft.dateStr) {
              const parsedDate = new Date(`${draft.dateStr}T00:00:00`);
              if (!Number.isNaN(parsedDate.getTime())) {
                setSelectedDate(parsedDate);
                setDateLabelText(formatTransactionDate(parsedDate));
              }
            }
          }
        })
        .catch(() => {});
    }
  }, [id, targetTx, paramReceipt, paramType]);

  // Auto-save draft as user types so accidental exits/crashes never lose data
  useEffect(() => {
    if (!id && !targetTx) {
      const timer = setTimeout(() => {
        void saveTransactionDraft({
          amount,
          txType,
          selectedCategoryId,
          selectedAccountId: selectedAccountName,
          destinationAccountId: txType === 'transfer' ? toAccountName : null,
          dateStr: localDateISO(selectedDate).slice(0, 10),
          notes,
          merchantName: title,
        });
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [id, targetTx, amount, notes, title, txType, selectedCategoryId, selectedAccountName, selectedDate, toAccountName]);


  // Derive account choices strictly from configured user accounts (deduplicated by name)
  const displayAccounts = useMemo(() => {
    if (accounts.length > 0) {
      const names: string[] = [];
      const seen = new Set<string>();
      for (const acc of accounts) {
        const name = acc.name?.trim();
        if (name && !seen.has(name.toLowerCase())) {
          seen.add(name.toLowerCase());
          names.push(name);
        }
      }
      return names.length > 0 ? names : ['Cash'];
    }
    return ['Cash'];
  }, [accounts]);


  const handleSelectType = (nextType: 'expense' | 'income' | 'transfer') => {
    if (isReadOnly || nextType === txType) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setTxType(nextType);
    if (nextType === 'transfer') {
      if (fromAccountName.toLowerCase() === toAccountName.toLowerCase() || !toAccountName) {
        const alt =
          accounts.find((a) => a.name.toLowerCase() !== fromAccountName.toLowerCase())?.name || '';
        setToAccountName(alt);
      }
      return;
    }
    setSelectedCategoryName(nextType === 'income' ? 'Salary' : 'Groceries');
    setSelectedCategoryId(null);
    setIsCategoryManuallySelected(false);
  };

  // Merge store categories and apply search / filter
  const displayCategories = useMemo(() => {
    const fallback =
      txType === 'income'
        ? DEFAULT_INCOME_CATEGORIES
        : DEFAULT_EXPENSE_CATEGORIES;

    const sourceList =
      categories.length > 0
        ? categories.map((c) => ({
            id: c.id,
            name: c.name,
            color: c.color || Theme.colors.primary,
            icon: c.icon || 'shopping-cart',
            type: (c.type || 'expense') as 'expense' | 'income',
          }))
        : fallback;

    return sourceList.filter((c) => {
      if (categoryFilterType !== 'all' && c.type !== categoryFilterType) {
        return false;
      }
      if (categorySearch.trim()) {
        return c.name.toLowerCase().includes(categorySearch.trim().toLowerCase());
      }
      return true;
    });
  }, [categories, categoryFilterType, categorySearch, txType]);

  // Goals list (real user goals only; preserve an existing goal note if editing/viewing)
  const displayGoals = useMemo(() => {
    const list = ['No Goal'];
    goalsList.forEach((g) => {
      if (g.name && !list.includes(g.name)) list.push(g.name);
    });
    if (selectedGoalName && selectedGoalName !== 'No Goal' && !list.includes(selectedGoalName)) {
      list.push(selectedGoalName);
    }
    return list;
  }, [goalsList, selectedGoalName]);

  // Contextual category pills ensuring selected category is always present with its theme color
  const quickExpenseItems = useMemo(() => {
    const list = [...QUICK_EXPENSE_ITEMS];
    if (
      selectedCategoryName &&
      !list.some((item) => item.name.toLowerCase() === selectedCategoryName.toLowerCase())
    ) {
      list.unshift({
        name: selectedCategoryName,
        icon: activeCategory.icon,
        color: activeCategory.color,
      });
    }
    return list;
  }, [selectedCategoryName, activeCategory]);

  const quickIncomeItems = useMemo(() => {
    const list = [...QUICK_INCOME_ITEMS];
    if (
      selectedCategoryName &&
      !list.some((item) => item.name.toLowerCase() === selectedCategoryName.toLowerCase())
    ) {
      list.unshift({
        name: selectedCategoryName,
        icon: activeCategory.icon,
        color: activeCategory.color,
      });
    }
    return list;
  }, [selectedCategoryName, activeCategory]);

  // GO_BACK is unhandled when there is no history entry (web reload, deep link, direct
  // URL), which used to strand the screen mid-flow — fall back to the home tabs instead.
  const navigateBackSafely = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const handleBack = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    navigateBackSafely();
  };

  const handleStartEdit = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setAmountEdited(false);
    setCurrentMode('edit');
  };

  const handleCancelEdit = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (targetTx) applyTransaction(targetTx);
    setCurrentMode('view');
  };

  const handlePickDate = (picked: Date) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSelectedDate(picked);
    setDateLabelText(formatTransactionDate(picked));
    setIsDateModalOpen(false);
  };

  const handlePickTime = (picked: Date) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const hours = picked.getHours() % 12 || 12;
    setTimeHour(String(hours).padStart(2, '0'));
    setTimeMinute(String(picked.getMinutes()).padStart(2, '0'));
    setTimePeriod(picked.getHours() >= 12 ? 'PM' : 'AM');
    setIsTimeModalOpen(false);
  };

  const handleSwapTransferAccounts = () => {
    if (isReadOnly) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const temp = fromAccountName;
    setFromAccountName(toAccountName);
    setToAccountName(temp);
  };

  const handleSelectCategory = (cat: { id: string; name: string }) => {
    if (isReadOnly) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSelectedCategoryName(cat.name);
    setSelectedCategoryId(cat.id);
    setIsCategoryManuallySelected(true);
    setIsCategoryModalOpen(false);
  };

  const resetNewCategoryState = () => {
    setNewCatName('');
    setNewCatColor(CATEGORY_COLORS[0]);
    setNewCatIcon(txType === 'income' ? 'salary' : 'shopping');
    setIsNewCatIconManual(false);
    setShowNewCatIconPicker(false);
  };

  const handleTitleChange = (newTitle: string) => {
    setTitle(newTitle);
    if (!isCategoryManuallySelected && newTitle.trim().length > 1) {
      // 1. First attempt smart merchant-to-category suggestion (e.g. Uber Eats -> Food & Dining)
      const suggested = suggestCategoryForMerchant(newTitle, txType === 'income' ? 'income' : 'expense');
      if (suggested) {
        const matched = categories.find((c) => c.name.toLowerCase() === suggested.toLowerCase());
        if (matched) {
          setSelectedCategoryId(matched.id);
          setSelectedCategoryName(matched.name);
          return;
        }
        setSelectedCategoryName(suggested);
        return;
      }

      // 2. Fallback matching by transaction icon
      const matchedIcon = matchTransactionIcon(newTitle, null, txType);
      const matchedCategory = categories.find((c) => {
        if (c.type !== txType) return false;
        const cIcon = c.icon?.toLowerCase();
        return (
          cIcon === matchedIcon ||
          c.name.toLowerCase().includes(newTitle.trim().toLowerCase()) ||
          newTitle.trim().toLowerCase().includes(c.name.toLowerCase())
        );
      });
      if (matchedCategory) {
        setSelectedCategoryId(matchedCategory.id);
        setSelectedCategoryName(matchedCategory.name);
      }
    }
  };

  const handleNewCatNameChange = (text: string) => {
    setNewCatName(text);
    if (!isNewCatIconManual && text.trim().length > 1) {
      const autoIcon = getDefaultCategoryIcon(text, txType === 'income' ? 'income' : 'expense');
      if (autoIcon) {
        setNewCatIcon(autoIcon);
      }
      const autoColor = getDefaultCategoryColor(text, txType === 'income' ? 'income' : 'expense');
      if (autoColor) {
        setNewCatColor(autoColor);
      }
    }
  };

  const handleCreateCategorySubmit = async () => {
    const trimmed = newCatName.trim();
    if (!trimmed) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      Toast.show({
        type: 'info',
        text1: 'Category Name Required',
        text2: 'Please enter a name for the new category.',
      });
      return;
    }

    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      const targetType = txType === 'income' ? 'income' : 'expense';
      const chosenIcon = newCatIcon || getDefaultCategoryIcon(trimmed, targetType);
      const chosenColor = newCatColor || getDefaultCategoryColor(trimmed, targetType);
      const createdId = await addCategory({
        name: trimmed,
        type: targetType,
        icon: chosenIcon,
        color: chosenColor,
      });
      setSelectedCategoryName(trimmed);
      setSelectedCategoryId(createdId);
      setIsCategoryManuallySelected(true);
      resetNewCategoryState();
      setIsCreatingCategory(false);
      setIsCategoryModalOpen(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Toast.show({
        type: 'success',
        text1: 'Category Created',
        text2: `Added "${trimmed}" to your categories.`,
      });
    } catch (err: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      Toast.show({
        type: 'error',
        text1: 'Could Not Add Category',
        text2: err?.message || 'Please try again.',
      });
    }
  };

  const [isAttachModalOpen, setIsAttachModalOpen] = useState(false);

  const handleAttachReceipt = () => {
    setIsAttachModalOpen(true);
  };

  const handlePickFromPhotos = async () => {
    setIsAttachModalOpen(false);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Photo Permission Needed',
          'Please allow access to your photos in settings to select a receipt.',
          [{ text: 'OK' }]
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 1,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const processed = await processDocument({
          uri: asset.uri,
          name: asset.fileName || 'photo_receipt.jpg',
          mimeType: asset.mimeType || 'image/jpeg',
          width: asset.width,
          height: asset.height,
          fileSize: asset.fileSize,
        });

        setPendingDoc(processed);
        setReceiptAttached(processed.uri);
        setHasRemovedAttachment(false);

        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        Toast.show({
          type: 'success',
          text1: 'Receipt Photo Optimized',
          text2: `Reduced to ${formatFileSize(processed.fileSize)}${processed.compressionSavingsPercent ? ` (${processed.compressionSavingsPercent}% saved)` : ''} · Saved offline`,
        });
      }
    } catch (err) {
      console.warn('Photo picker error:', err);
      Alert.alert('Error', 'Could not open photo library.');
    }
  };

  const handlePickDocument = async () => {
    setIsAttachModalOpen(false);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        type: ['application/pdf', 'image/*'],
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const doc = result.assets[0];
        const processed = await processDocument({
          uri: doc.uri,
          name: doc.name,
          mimeType: doc.mimeType,
          fileSize: doc.size,
        });

        setPendingDoc(processed);
        setReceiptAttached(processed.uri);
        setHasRemovedAttachment(false);

        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        if (processed.kind === 'pdf') {
          Toast.show({
            type: 'success',
            text1: 'PDF Bill Attached',
            text2: `Preserved original document (${formatFileSize(processed.fileSize)}) · Saved offline`,
          });
        } else {
          Toast.show({
            type: 'success',
            text1: 'Document Photo Optimized',
            text2: `Reduced to ${formatFileSize(processed.fileSize)}${processed.compressionSavingsPercent ? ` (${processed.compressionSavingsPercent}% saved)` : ''} · Saved offline`,
          });
        }
      }
    } catch (err) {
      console.warn('Document picker error:', err);
      Alert.alert('Error', 'Could not open document picker.');
    }
  };

  const handleSubmit = async () => {
    if (isSaving) return;
    const rawNum = parseFloat(amount.replace(/[^0-9.]/g, ''));
    if (isNaN(rawNum) || rawNum <= 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      Toast.show({
        type: 'error',
        text1: 'Amount Required',
        text2: `Please enter a valid amount greater than ${activeCurrency}0.00.`,
      });
      return;
    }

    setIsSaving(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

    // Compose ISO timestamp with time
    const txDate = new Date(selectedDateTime);

    let fullNote = notes.trim();
    if (
      txType === 'transfer' &&
      selectedTransferTag &&
      selectedTransferTag !== 'Default' &&
      selectedTransferTag !== 'Internal Transfer'
    ) {
      if (!fullNote.startsWith(`[${selectedTransferTag}]`)) {
        fullNote = fullNote ? `[${selectedTransferTag}] ${fullNote}` : `[${selectedTransferTag}]`;
      }
    }
    if (selectedGoalName && selectedGoalName !== 'No Goal') {
      fullNote = fullNote ? `${fullNote} (Goal: ${selectedGoalName})` : `(Goal: ${selectedGoalName})`;
    }
    if (receiptAttached) {
      fullNote = fullNote ? `${fullNote} [Receipt: ${receiptAttached}]` : `[Receipt: ${receiptAttached}]`;
    }

    const baseAmount = resolveBaseAmountForSave(rawNum, targetTx?.amount, amountEdited);

    try {
      let createdTxId: string | null = null;
      if (txType === 'transfer') {
        if (accounts.length < 2) {
          setIsSaving(false);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          setIsTwoAccountsModalOpen(true);
          return;
        }

        const fromAcc = accounts.find(
          (a) => a.name.toLowerCase() === fromAccountName.toLowerCase()
        );
        const toAcc = accounts.find(
          (a) => a.name.toLowerCase() === toAccountName.toLowerCase()
        );

        if (!fromAcc || !toAcc || fromAcc.id === toAcc.id) {
          setIsSaving(false);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          Toast.show({
            type: 'error',
            text1: 'Invalid Transfer',
            text2: 'Please select two different configured accounts for the transfer.',
          });
          return;
        }

        createdTxId = await addTransaction({
          amount: baseAmount,
          type: 'transfer',
          accountId: fromAcc.id,
          toAccountId: toAcc.id,
          categoryId: undefined,
          date: localDateISO(txDate),
          merchant: title.trim() || `Transfer: ${fromAcc.name} → ${toAcc.name}`,
          note: fullNote || null,
        });
      } else {
        // Expense or Income
        const matchedAccount = accounts.find(
          (a) => a.name.toLowerCase() === selectedAccountName.toLowerCase()
        );
        const finalAccountId = matchedAccount?.id || accounts[0]?.id;
        if (!finalAccountId) {
          setIsSaving(false);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          Toast.show({
            type: 'error',
            text1: 'Account Required',
            text2: 'Please configure an account before adding a transaction.',
          });
          return;
        }

        const matchedCategory = categories.find(
          (c) => c.name.toLowerCase() === selectedCategoryName.toLowerCase()
        );
        let finalCategoryId = matchedCategory?.id || selectedCategoryId || undefined;

        if (!finalCategoryId && selectedCategoryName) {
          const catColor = getDefaultCategoryColor(selectedCategoryName, txType);
          const catIcon = getDefaultCategoryIcon(selectedCategoryName, txType);
          try {
            finalCategoryId = await addCategory({
              name: selectedCategoryName,
              icon: catIcon,
              color: catColor,
              type: txType as 'expense' | 'income',
            });
          } catch {
            finalCategoryId = categories[0]?.id || undefined;
          }
        }

        createdTxId = await addTransaction({
          amount: baseAmount,
          type: txType,
          accountId: finalAccountId,
          categoryId: finalCategoryId,
          date: localDateISO(txDate),
          merchant: title.trim() || selectedCategoryName || null,
          note: fullNote || null,
        });
      }

      if (createdTxId && pendingDoc) {
        try {
          await saveAttachment({
            id: pendingDoc.id,
            transactionId: createdTxId,
            fileName: pendingDoc.fileName,
            fileSize: pendingDoc.fileSize,
            contentType: pendingDoc.contentType,
            localUri: pendingDoc.uri,
            syncStatus: 'pending_insert',
          });
          void performSync();
        } catch (attErr) {
          console.warn('Could not save attachment record:', attErr);
        }
      }

      Toast.show({
        type: 'success',
        text1: txType === 'transfer' ? 'Transfer Recorded' : txType === 'income' ? 'Income Added' : 'Expense Added',
        text2: `${formatCurrency(baseAmount)} recorded successfully.`,
      });
      void clearTransactionDraft();
      // Remember the saved date so the next new entry starts there (bulk back-dating).
      lastUsedTxDateISO = localDateISO(txDate).slice(0, 10);
      setIsSaving(false);
      navigateBackSafely();
    } catch (err: any) {
      setIsSaving(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      Toast.show({
        type: 'error',
        text1: 'Could Not Save',
        text2: err?.message || 'Please check your inputs and try again.',
      });
    }
  };

  const handleUpdateSubmit = async () => {
    if (!id || isSaving) return;
    const rawNum = parseFloat(amount.replace(/[^0-9.]/g, ''));
    if (isNaN(rawNum) || rawNum <= 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      Toast.show({
        type: 'error',
        text1: 'Amount Required',
        text2: `Please enter a valid amount greater than ${activeCurrency}0.00.`,
      });
      return;
    }

    setIsSaving(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

    // Compose ISO timestamp with time
    const txDate = new Date(selectedDateTime);

    let fullNote = notes.trim();
    if (
      txType === 'transfer' &&
      selectedTransferTag &&
      selectedTransferTag !== 'Default' &&
      selectedTransferTag !== 'Internal Transfer'
    ) {
      if (!fullNote.startsWith(`[${selectedTransferTag}]`)) {
        fullNote = fullNote ? `[${selectedTransferTag}] ${fullNote}` : `[${selectedTransferTag}]`;
      }
    }
    if (selectedGoalName && selectedGoalName !== 'No Goal') {
      fullNote = fullNote ? `${fullNote} (Goal: ${selectedGoalName})` : `(Goal: ${selectedGoalName})`;
    }
    if (receiptAttached) {
      fullNote = fullNote ? `${fullNote} [Receipt: ${receiptAttached}]` : `[Receipt: ${receiptAttached}]`;
    }

    const baseAmount = resolveBaseAmountForSave(rawNum, targetTx?.amount, amountEdited);

    try {
      if (txType === 'transfer') {
        if (accounts.length < 2) {
          setIsSaving(false);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          setIsTwoAccountsModalOpen(true);
          return;
        }

        const fromAcc = accounts.find(
          (a) => a.name.toLowerCase() === fromAccountName.toLowerCase()
        );
        const toAcc = accounts.find(
          (a) => a.name.toLowerCase() === toAccountName.toLowerCase()
        );

        if (!fromAcc || !toAcc || fromAcc.id === toAcc.id) {
          setIsSaving(false);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          Toast.show({
            type: 'error',
            text1: 'Invalid Transfer',
            text2: 'Please select two different configured accounts for the transfer.',
          });
          return;
        }

        await updateTransaction(id, {
          amount: baseAmount,
          type: 'transfer',
          accountId: fromAcc.id,
          toAccountId: toAcc.id,
          categoryId: undefined,
          date: localDateISO(txDate),
          merchant: title.trim() || `Transfer: ${fromAcc.name} → ${toAcc.name}`,
          note: fullNote || null,
        });
      } else {
        const matchedAccount = accounts.find(
          (a) => a.name.toLowerCase() === selectedAccountName.toLowerCase()
        );
        const finalAccountId = matchedAccount?.id || accounts[0]?.id;
        if (!finalAccountId) {
          setIsSaving(false);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          Toast.show({
            type: 'error',
            text1: 'Account Required',
            text2: 'Please configure an account before updating.',
          });
          return;
        }

        const matchedCategory = categories.find(
          (c) => c.name.toLowerCase() === selectedCategoryName.toLowerCase()
        );
        let finalCategoryId = matchedCategory?.id || selectedCategoryId || undefined;

        if (!finalCategoryId && selectedCategoryName) {
          const catColor = getDefaultCategoryColor(selectedCategoryName, txType);
          const catIcon = getDefaultCategoryIcon(selectedCategoryName, txType);
          try {
            finalCategoryId = await addCategory({
              name: selectedCategoryName,
              icon: catIcon,
              color: catColor,
              type: txType as 'expense' | 'income',
            });
          } catch {
            finalCategoryId = categories[0]?.id || undefined;
          }
        }

        await updateTransaction(id, {
          amount: baseAmount,
          type: txType,
          accountId: finalAccountId,
          categoryId: finalCategoryId,
          date: localDateISO(txDate),
          merchant: title.trim() || selectedCategoryName || null,
          note: fullNote || null,
        });
      }

      if (id && pendingDoc) {
        try {
          if (loadedAttachment && loadedAttachment.id !== pendingDoc.id) {
            await deleteAttachment(loadedAttachment.id);
          }
          await saveAttachment({
            id: pendingDoc.id,
            transactionId: id,
            fileName: pendingDoc.fileName,
            fileSize: pendingDoc.fileSize,
            contentType: pendingDoc.contentType,
            localUri: pendingDoc.uri,
            syncStatus: 'pending_insert',
          });
          void performSync();
        } catch (attErr) {
          console.warn('Could not save updated attachment:', attErr);
        }
      } else if (id && hasRemovedAttachment && loadedAttachment) {
        try {
          await deleteAttachment(loadedAttachment.id);
          void performSync();
        } catch (attErr) {
          console.warn('Could not delete attachment:', attErr);
        }
      }

      Toast.show({
        type: 'success',
        text1: 'Transaction Updated',
        text2: `${formatCurrency(baseAmount)} updated successfully.`,
      });
      setIsSaving(false);
      navigateBackSafely();
    } catch (err: any) {
      setIsSaving(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      Toast.show({
        type: 'error',
        text1: 'Could Not Update',
        text2: err?.message || 'Please check your inputs and try again.',
      });
    }
  };

  const handleDelete = () => {
    if (!id) return;
    setIsDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!id) return;
    setIsDeleteModalOpen(false);
    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      await deleteTransaction(id);
      Toast.show({
        type: 'success',
        text1: 'Transaction Deleted',
        text2: 'The record has been permanently removed.',
      });
      navigateBackSafely();
    } catch (err: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      Toast.show({
        type: 'error',
        text1: 'Could Not Delete',
        text2: err?.message || 'Failed to delete transaction.',
      });
    }
  };

  // Dynamic Theme Palette depending on transaction type
  const themeColors = useMemo(() => {
    switch (txType) {
      case 'income':
        return {
          accent: Theme.colors.accent,
          accentLight: Theme.colors.successTint,
          buttonText: 'Add Income',
          categoryLabel: 'Income Category',
          accountRowLabel: 'Deposit Into Account',
          titleLabel: 'Title',
          titlePlaceholder: 'Title',
          notesPlaceholder: 'Add notes...',
        };
      case 'transfer':
        return {
          accent: Theme.colors.accent,
          accentLight: Theme.colors.successTint,
          buttonText: 'Transfer Funds',
          categoryLabel: 'Transfer Between Accounts',
          accountRowLabel: 'From Account',
          titleLabel: 'Transfer Reference',
          titlePlaceholder: 'e.g. ATM, Credit Card Payoff, Savings',
          notesPlaceholder: 'Add transfer notes...',
        };
      case 'expense':
      default:
        return {
          accent: Theme.colors.accent,
          accentLight: Theme.colors.successTint,
          buttonText: 'Add Expense',
          categoryLabel: 'Category',
          accountRowLabel: 'Paid From Account',
          titleLabel: 'Title',
          titlePlaceholder: 'Title',
          notesPlaceholder: 'Add notes...',
        };
    }
  }, [txType]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <AmbientGlow />

      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Top Header Navigation: Back / Close on Left, Delete on Right */}
        <View style={styles.topNavRow}>
          <GlassCircleButton
            label={currentMode === 'view' || currentMode === 'edit' ? 'Back' : 'Close'}
            icon={currentMode === 'view' || currentMode === 'edit' ? ArrowLeft : X}
            onPress={handleBack}
          />

          {targetTx && currentMode === 'view' ? (
            <GlassCircleButton
              label="Delete Transaction"
              icon={Trash2}
              iconColor={Theme.colors.expense}
              onPress={handleDelete}
            />
          ) : (
            <View style={styles.headerPlaceholder} />
          )}
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 16) + 32 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          {/* Large Page Title */}
          <Text style={styles.largePageTitle}>
            {currentMode === 'view'
              ? 'Transaction Details'
              : currentMode === 'edit'
                ? 'Edit Transaction'
                : 'Add Transaction'}
          </Text>

          {/* Segmented Type Bar (Expense / Incoming / Transfer) */}
          <GlassSurface
            mode="static"
            radius={18}
            style={[styles.typeSegmentContainer, isReadOnly && styles.typeSegmentContainerReadOnly]}>
            <TouchableOpacity
              style={[styles.typeTab, txType === 'expense' && styles.typeTabActive]}
              activeOpacity={0.7}
              disabled={isReadOnly}
              accessibilityRole="button"
              accessibilityState={{ selected: txType === 'expense' }}
              accessibilityLabel="Expense type"
              onPress={() => handleSelectType('expense')}>
              <ArrowUpRight
                size={14}
                color={txType === 'expense' ? Theme.colors.expense : Theme.colors.textSubtle}
                strokeWidth={2.2}
              />
              <Text style={[styles.typeTabText, txType === 'expense' && styles.typeTabTextActive]}>
                Expense
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.typeTab, txType === 'income' && styles.typeTabActive]}
              activeOpacity={0.7}
              disabled={isReadOnly}
              accessibilityRole="button"
              accessibilityState={{ selected: txType === 'income' }}
              accessibilityLabel="Incoming type"
              onPress={() => handleSelectType('income')}>
              <ArrowDownLeft
                size={14}
                color={txType === 'income' ? Theme.colors.income : Theme.colors.textSubtle}
                strokeWidth={2.2}
              />
              <Text style={[styles.typeTabText, txType === 'income' && styles.typeTabTextActive]}>
                Incoming
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.typeTab, txType === 'transfer' && styles.typeTabActive]}
              activeOpacity={0.7}
              disabled={isReadOnly}
              onPress={() => handleSelectType('transfer')}>
              <ArrowLeftRight
                size={14}
                color={txType === 'transfer' ? Theme.colors.textDark : Theme.colors.textSubtle}
                strokeWidth={2.2}
              />
              <Text style={[styles.typeTabText, txType === 'transfer' && styles.typeTabTextActive]}>
                Transfer
              </Text>
            </TouchableOpacity>
          </GlassSurface>

          {/* Main Card: Amount & Context */}
          <GlassSurface mode="static" radius={Theme.radii.xl} style={styles.amountCard}>
            <View style={styles.amountInputRow}>
              <Text style={styles.amountCurrencyPrefix}>
                {activeCurrency}
              </Text>
              <TextInput
                style={styles.amountTextInput}
                value={amount}
                onChangeText={(text) => {
                  setAmount(text);
                  setAmountEdited(true);
                }}
                placeholder="0.00"
                placeholderTextColor={Theme.colors.placeholder}
                keyboardType="decimal-pad"
                editable={!isReadOnly}
                selectionColor={Theme.colors.primary}
                underlineColorAndroid="transparent"
              />
            </View>
            {currencyCode !== getBaseCurrency().code && parseFloat(amount || '0') > 0 ? (
              <Text style={styles.baseAmountHelperText}>
                ≈ {formatRawCurrency(toBaseAmount(parseFloat(amount.replace(/[^0-9.]/g, '') || '0')), getBaseCurrency().code)} in {getBaseCurrency().code} base ledger
              </Text>
            ) : null}

            {/* In Expense or Income: Category Row */}
            {txType !== 'transfer' ? (
              <TouchableOpacity
                style={styles.categoryPillRow}
                activeOpacity={0.7}
                disabled={isReadOnly}
                accessibilityRole="button"
                accessibilityLabel={`Selected category: ${selectedCategoryName}`}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setIsCategoryModalOpen(true);
                }}>
                <View style={styles.categoryPillLeft}>
                  <CategoryIcon
                    iconName={activeCategory.icon}
                    color={activeCategory.color}
                    size={18}
                    containerSize={34}
                  />
                  <Text style={styles.categoryPillName}>{selectedCategoryName}</Text>
                </View>
                {!isReadOnly && <ChevronRight size={18} color={Theme.colors.placeholder} strokeWidth={2.2} />}
              </TouchableOpacity>
            ) : (
              /* In Transfer: Dedicated From ➔ To Accounts Box */
              <View style={styles.transferFlowBox}>
                <TouchableOpacity
                  style={styles.transferAccountSlot}
                  activeOpacity={0.7}
                  disabled={isReadOnly}
                  onPress={() => setIsPickingTransferTarget('from')}>
                  <Text style={styles.transferSlotSub}>From</Text>
                  <View style={styles.transferSlotMain}>
                    <FinanceIcon
                      name={getAccountIconName(fromAccountName)}
                      size={18}
                      color={getAccountColor(fromAccountName)}
                    />
                    <Text style={styles.transferSlotText} numberOfLines={1}>
                      {fromAccountName}
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.transferSwapButton}
                  activeOpacity={0.8}
                  disabled={isReadOnly}
                  onPress={handleSwapTransferAccounts}>
                  <ArrowRight size={16} color={Theme.colors.primary} strokeWidth={2.4} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.transferAccountSlot}
                  activeOpacity={0.7}
                  disabled={isReadOnly}
                  onPress={() => {
                    if (accounts.length < 2) {
                      router.push('/accounts');
                    } else {
                      setIsPickingTransferTarget('to');
                    }
                  }}>
                  <Text style={styles.transferSlotSub}>To</Text>
                  <View style={styles.transferSlotMain}>
                    {toAccountName ? (
                      <>
                        <FinanceIcon
                          name={getAccountIconName(toAccountName)}
                          size={18}
                          color={getAccountColor(toAccountName)}
                        />
                        <Text style={styles.transferSlotText} numberOfLines={1}>
                          {toAccountName}
                        </Text>
                      </>
                    ) : (
                      <>
                        <Plus size={16} color={Theme.colors.chartAmberDark} strokeWidth={2.4} />
                        <Text style={[styles.transferSlotText, { color: Theme.colors.chartAmberDark }]} numberOfLines={1}>
                          Add Account
                        </Text>
                      </>
                    )}
                  </View>
                </TouchableOpacity>
              </View>
            )}
          </GlassSurface>

          {/* Transfer Guidance Banner when user only has 1 configured account */}
          {txType === 'transfer' && accounts.length < 2 && (
            <View style={styles.transferWarningCard}>
              <Info size={16} color={Theme.colors.chartAmberDark} strokeWidth={2.2} />
              <View style={{ flex: 1 }}>
                <Text style={styles.transferWarningTitle}>Two Accounts Required</Text>
                <Text style={styles.transferWarningSub}>
                  Transfers move funds between two accounts. You currently have 1 account ({accounts[0]?.name || 'Cash'}).
                </Text>
              </View>
              <TouchableOpacity
                style={styles.transferWarningActionBtn}
                activeOpacity={0.8}
                onPress={() => router.push('/accounts')}>
                <Text style={styles.transferWarningActionText}>+ Add</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Date & Time Row Card — left opens the date picker, right the time picker */}
          <GlassSurface mode="static" radius={Theme.radii.lg} style={styles.dateTimeCard}>
            <TouchableOpacity
              style={styles.datePickerLeft}
              activeOpacity={0.7}
              disabled={isReadOnly}
              accessibilityRole="button"
              accessibilityLabel="Pick transaction date"
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsDateModalOpen(true);
              }}>
              <Calendar size={18} color={Theme.colors.textSubtle} strokeWidth={2.2} />
              <Text style={styles.dateLabelText}>{dateLabelText}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.timePickerRight}
              activeOpacity={0.7}
              disabled={isReadOnly}
              accessibilityRole="button"
              accessibilityLabel="Pick transaction time"
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsTimeModalOpen(true);
              }}>
              <Text style={styles.timeCapsuleText}>{dateTimeLabel}</Text>
            </TouchableOpacity>
          </GlassSurface>

          {/* Row 1: Contextual Category / Quick Preset Selection */}
          <View style={styles.attributeRow}>
            <View style={styles.attributeIconBox}>
              <FinanceIcon
                name={txType === 'transfer' ? 'transfer' : 'shopping'}
                size={16}
                color={Theme.colors.textSubtle}
              />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsScroll}>
              {txType === 'expense'
                ? quickExpenseItems.map((item) => {
                    const isActive = selectedCategoryName.toLowerCase() === item.name.toLowerCase();
                    return (
                      <TouchableOpacity
                        key={item.name}
                        style={[
                          styles.pill,
                          isActive && { backgroundColor: item.color, borderColor: item.color },
                        ]}
                        activeOpacity={0.7}
                        disabled={isReadOnly}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isActive }}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          setSelectedCategoryName(item.name);
                          const found = categories.find((c) => c.name.toLowerCase() === item.name.toLowerCase());
                          if (found) setSelectedCategoryId(found.id);
                        }}>
                        <FinanceIcon
                          name={item.icon}
                          size={14}
                          color={isActive ? Theme.colors.white : item.color}
                        />
                        <Text style={[styles.pillText, isActive && styles.pillTextActive]}>{item.name}</Text>
                      </TouchableOpacity>
                    );
                  })
                : txType === 'income'
                  ? quickIncomeItems.map((item) => {
                      const isActive = selectedCategoryName.toLowerCase() === item.name.toLowerCase();
                      return (
                        <TouchableOpacity
                          key={item.name}
                          style={[
                            styles.pill,
                            isActive && { backgroundColor: item.color, borderColor: item.color },
                          ]}
                          activeOpacity={0.7}
                          disabled={isReadOnly}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isActive }}
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                            setSelectedCategoryName(item.name);
                            const found = categories.find((c) => c.name.toLowerCase() === item.name.toLowerCase());
                            if (found) setSelectedCategoryId(found.id);
                          }}>
                          <FinanceIcon
                            name={item.icon}
                            size={14}
                            color={isActive ? Theme.colors.white : item.color}
                          />
                          <Text style={[styles.pillText, isActive && styles.pillTextActive]}>{item.name}</Text>
                        </TouchableOpacity>
                      );
                    })
                  : TRANSFER_CHIPS.map((item) => {
                      const isActive = selectedTransferTag === item.name;
                      return (
                        <TouchableOpacity
                          key={item.name}
                          style={[styles.pill, isActive && styles.pillActive]}
                          activeOpacity={0.7}
                          disabled={isReadOnly}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isActive }}
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                            setSelectedTransferTag(item.name);
                          }}>
                          <FinanceIcon
                            name={item.icon}
                            size={14}
                            color={isActive ? Theme.colors.white : Theme.colors.textSubtle}
                          />
                          <Text style={[styles.pillText, isActive && styles.pillTextActive]}>{item.name}</Text>
                        </TouchableOpacity>
                      );
                    })}
            </ScrollView>
          </View>

          {/* Row 2: Account Selection */}
          <View style={styles.attributeRow}>
            <View style={styles.attributeIconBox}>
              <FinanceIcon name="wallet" size={16} color={Theme.colors.textSubtle} />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsScroll}>
              {txType === 'transfer' ? (
                /* In Transfer mode: Source Account Pills */
                displayAccounts.map((account, idx) => {
                  const isActive = fromAccountName === account;
                  const accIcon = getAccountIconName(account);
                  const accColor = getAccountColor(account);
                  return (
                    <TouchableOpacity
                      key={`transfer-from-${account}-${idx}`}
                      style={[
                        styles.pill,
                        isActive && { backgroundColor: accColor, borderColor: accColor },
                      ]}
                      activeOpacity={0.7}
                      disabled={isReadOnly}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        if (account.toLowerCase() === toAccountName.toLowerCase()) {
                          setToAccountName(fromAccountName);
                        }
                        setFromAccountName(account);
                      }}>
                      <FinanceIcon
                        name={accIcon}
                        size={14}
                        color={isActive ? Theme.colors.white : accColor}
                      />
                      <Text style={[styles.pillText, isActive && styles.pillTextActive]}>
                        {account}
                      </Text>
                    </TouchableOpacity>
                  );
                })
              ) : (
                /* In Expense / Income mode */
                displayAccounts.map((account, idx) => {
                  const isActive = selectedAccountName === account;
                  const accIcon = getAccountIconName(account);
                  const accColor = getAccountColor(account);
                  return (
                    <TouchableOpacity
                      key={`account-pill-${account}-${idx}`}
                      style={[
                        styles.pill,
                        isActive && { backgroundColor: accColor, borderColor: accColor },
                      ]}
                      activeOpacity={0.7}
                      disabled={isReadOnly}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        setSelectedAccountName(account);
                      }}>
                      <FinanceIcon
                        name={accIcon}
                        size={14}
                        color={isActive ? Theme.colors.white : accColor}
                      />
                      <Text style={[styles.pillText, isActive && styles.pillTextActive]}>{account}</Text>
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </View>

          {/* Row 3: Goal Allocation for Expense & Income */}
          {txType !== 'transfer' && (
            <View style={styles.attributeRow}>
              <View style={styles.attributeIconBox}>
                <Target size={17} color={Theme.colors.textSubtle} strokeWidth={2.2} />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsScroll}>
                {displayGoals.map((goal) => {
                  const isActive = selectedGoalName === goal;
                  return (
                    <TouchableOpacity
                      key={goal}
                      style={[styles.pill, isActive && styles.pillActive]}
                      activeOpacity={0.7}
                      disabled={isReadOnly}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        setSelectedGoalName(goal);
                      }}>
                      <Target size={13} color={isActive ? Theme.colors.white : Theme.colors.textSubtle} strokeWidth={2.2} />
                      <Text style={[styles.pillText, isActive && styles.pillTextActive]}>{goal}</Text>
                    </TouchableOpacity>
                  );
                })}

                {!isReadOnly && (
                  <TouchableOpacity
                    style={[styles.pill, styles.pillAdd]}
                    activeOpacity={0.7}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      router.push('/goals');
                    }}>
                    <Plus size={16} color={Theme.colors.textSubtle} strokeWidth={2.4} />
                  </TouchableOpacity>
                )}
              </ScrollView>
            </View>
          )}

          {/* Title / Merchant Input */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>{themeColors.titleLabel}</Text>
            <View style={styles.textInputBox}>
              <TextInput
                style={styles.textInputField}
                value={title}
                onChangeText={handleTitleChange}
                placeholder={themeColors.titlePlaceholder}
                placeholderTextColor={Theme.colors.placeholder}
                editable={!isReadOnly}
                underlineColorAndroid="transparent"
              />
              <Type size={18} color={Theme.colors.textSubtle} strokeWidth={2} />
            </View>
          </View>

          {/* Notes Input */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Notes</Text>
            <View style={styles.notesInputBox}>
              <TextInput
                style={styles.notesInputField}
                value={notes}
                onChangeText={setNotes}
                placeholder={themeColors.notesPlaceholder}
                placeholderTextColor={Theme.colors.placeholder}
                multiline
                numberOfLines={3}
                editable={!isReadOnly}
                underlineColorAndroid="transparent"
              />
              <View style={styles.notesIconWrap}>
                <FileText size={18} color={Theme.colors.placeholder} strokeWidth={2} />
              </View>
            </View>
          </View>

          {/* Receipt / Attachment Affordance */}
          <View style={styles.inputGroup}>
            <View style={styles.receiptHeaderRow}>
              <Text style={styles.inputLabel}>Receipt / Attachment</Text>
              <Text style={styles.receiptOptionalLabel}>Optional</Text>
            </View>
            {receiptAttached ? (
              <View style={styles.receiptAttachedCard}>
                <TouchableOpacity
                  style={styles.receiptAttachedLeft}
                  activeOpacity={0.75}
                  onPress={handleOpenReceiptPreview}
                  accessibilityRole="button"
                  accessibilityLabel={`Preview receipt: ${getReceiptDisplayName(receiptAttached)}`}>
                  {isImageReceipt ? (
                    <Image source={{ uri: receiptAttached }} style={styles.receiptThumbImage} />
                  ) : (
                    <View style={styles.receiptIconBadge}>
                      <FileText size={18} color={Theme.colors.accent} strokeWidth={2.2} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.receiptAttachedTitle} numberOfLines={1}>
                      {getReceiptDisplayName(receiptAttached)}
                    </Text>
                    <View style={styles.receiptMetaRow}>
                      <Text style={styles.receiptAttachedSub}>
                        {isPdfReceipt
                          ? 'PDF Document (Original)'
                          : isImageReceipt
                            ? 'Receipt Photo (Optimized)'
                            : 'Document'}{currentFileSize > 0 ? ` • ${formatFileSize(currentFileSize)}` : ''}
                      </Text>
                      <View
                        style={[
                          styles.receiptSyncBadge,
                          isAttachmentSynced ? styles.receiptSyncBadgeSynced : styles.receiptSyncBadgePending,
                        ]}>
                        <Text
                          style={[
                            styles.receiptSyncText,
                            isAttachmentSynced ? styles.receiptSyncTextSynced : styles.receiptSyncTextPending,
                          ]}>
                          {isAttachmentSynced ? 'Synced' : 'Saved Offline'}
                        </Text>
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
                {!isReadOnly && (
                  <TouchableOpacity
                    style={styles.receiptRemoveBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Remove receipt"
                    onPress={handleRemoveReceipt}>
                    <X size={16} color={Theme.colors.textSubtle} strokeWidth={2.2} />
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <TouchableOpacity
                style={styles.receiptAttachButton}
                activeOpacity={0.7}
                disabled={isReadOnly}
                onPress={handleAttachReceipt}>
                <Receipt size={18} color={Theme.colors.accent} strokeWidth={2.2} />
                <Text style={styles.receiptAttachButtonText}>Attach Receipt or Bill</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Dynamic Action Buttons: View Mode / Edit Mode / Create Mode */}
          {currentMode === 'view' ? (
            <View style={styles.viewModeActions}>
              <Button
                label="Edit Transaction"
                fullWidth
                icon={
                  <Pencil
                    size={Theme.icons.size.md - 2}
                    color={Theme.colors.white}
                    strokeWidth={Theme.icons.stroke.strong}
                  />
                }
                onPress={handleStartEdit}
              />
            </View>
          ) : currentMode === 'edit' ? (
            <View style={styles.editModeActions}>
              <Button
                label={isSaving ? 'Saving Changes...' : 'Save Changes'}
                icon={
                  <Check
                    size={Theme.icons.size.md - 2}
                    color={Theme.colors.white}
                    strokeWidth={Theme.icons.stroke.strong}
                  />
                }
                loading={isSaving}
                fullWidth
                onPress={handleUpdateSubmit}
              />

              <View style={styles.editSecondaryRow}>
                <Button
                  label="Cancel"
                  variant="glass"
                  haptic={false}
                  fullWidth
                  style={styles.flexOne}
                  disabled={isSaving}
                  onPress={handleCancelEdit}
                />
                <Button
                  label="Delete"
                  variant="soft-destructive"
                  haptic={false}
                  fullWidth
                  style={styles.flexOne}
                  disabled={isSaving}
                  icon={
                    <Trash2
                      size={Theme.icons.size.md - 4}
                      color={Theme.colors.warningText}
                      strokeWidth={Theme.icons.stroke.regular}
                    />
                  }
                  onPress={handleDelete}
                />
              </View>
            </View>
          ) : (
            <Button
              label={isSaving ? 'Saving...' : themeColors.buttonText}
              accessibilityLabel={themeColors.buttonText}
              loading={isSaving}
              fullWidth
              style={styles.submitButtonSpacing}
              onPress={() => handleSubmit()}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Category Selection Modal */}
      <Modal
        visible={isCategoryModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setIsCategoryModalOpen(false);
          setIsCreatingCategory(false);
          resetNewCategoryState();
        }}>
        <GlassOverlay>
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={styles.modalDismissArea}
            activeOpacity={1}
            onPress={() => {
              setIsCategoryModalOpen(false);
              setIsCreatingCategory(false);
              resetNewCategoryState();
            }}
          />
          <GlassSurface tone="light" radius={Theme.radii.xl} elevated style={styles.modalSheet}>
            {/* Modal Header */}
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>
                {txType === 'income' ? 'Select Income Category' : 'Select Category'}
              </Text>
              <View style={styles.modalHeaderActions}>
                <TouchableOpacity
                  style={[styles.addCategoryHeaderBtn, isCreatingCategory && styles.addCategoryHeaderBtnActive]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    if (!isCreatingCategory) {
                      resetNewCategoryState();
                      setIsCreatingCategory(true);
                    } else {
                      resetNewCategoryState();
                      setIsCreatingCategory(false);
                    }
                  }}>
                  <Plus size={16} color={isCreatingCategory ? Theme.colors.white : Theme.colors.primary} strokeWidth={2.4} />
                  <Text style={[styles.addCategoryHeaderBtnText, isCreatingCategory && styles.addCategoryHeaderBtnTextActive]}>
                    {isCreatingCategory ? 'Cancel' : 'New'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => {
                    setIsCategoryModalOpen(false);
                    setIsCreatingCategory(false);
                    resetNewCategoryState();
                  }}>
                  <X size={18} color={Theme.colors.text} strokeWidth={2.2} />
                </TouchableOpacity>
              </View>
            </View>

            {/* Inline Create Category Form */}
            {isCreatingCategory ? (
              <View style={styles.createCategoryBox}>
                <Text style={styles.createCategoryHeading}>
                  {txType === 'income' ? 'New Income Category' : 'New Expense Category'}
                </Text>
                <TextInput
                  style={styles.createCategoryInput}
                  value={newCatName}
                  onChangeText={handleNewCatNameChange}
                  placeholder="Category Name (e.g. Gym, Freelance)"
                  placeholderTextColor={Theme.colors.placeholderFaint}
                  autoFocus
                  underlineColorAndroid="transparent"
                />

                {/* Color Palette Selector */}
                <Text style={styles.createSubLabel}>Select Color</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.colorPaletteScroll}>
                  {CATEGORY_COLORS.map((c) => (
                    <TouchableOpacity
                      key={c}
                      style={[styles.colorDot, { backgroundColor: c }, newCatColor === c && styles.colorDotSelected]}
                      onPress={() => setNewCatColor(c)}>
                      {newCatColor === c ? <Check size={12} color={Theme.colors.white} strokeWidth={3} /> : null}
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                {/* Icon Selector Header */}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, marginBottom: 4 }}>
                  <Text style={styles.createSubLabel}>Select Icon</Text>
                  <TouchableOpacity
                    onPress={() => setShowNewCatIconPicker(true)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: withAlpha(Theme.colors.black, 0.05) }}
                    accessibilityRole="button"
                    accessibilityLabel="Browse all icons">
                    <Text style={{ fontSize: 11, fontFamily: Theme.font.semibold, color: Theme.colors.primary }}>Browse all icons</Text>
                    <ChevronRight size={Theme.icons.size.xs + 2} color={Theme.colors.primary} strokeWidth={Theme.icons.stroke.strong} />
                  </TouchableOpacity>
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.iconPaletteScroll}>
                  {CATEGORY_ICONS.map((ic) => (
                    <TouchableOpacity
                      key={ic}
                      style={[styles.iconChoiceBtn, newCatIcon === ic && styles.iconChoiceBtnSelected]}
                      onPress={() => {
                        setNewCatIcon(ic);
                        setIsNewCatIconManual(true);
                      }}>
                      <CategoryIcon iconName={ic} color={newCatColor} size={18} containerSize={32} />
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <TouchableOpacity style={styles.saveCategoryBtn} onPress={handleCreateCategorySubmit}>
                  <Text style={styles.saveCategoryBtnText}>Save Category</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                {/* Search Bar */}
                <View style={styles.categorySearchBox}>
                  <Search size={16} color={Theme.colors.muted} strokeWidth={2} />
                  <TextInput
                    style={styles.categorySearchInput}
                    value={categorySearch}
                    onChangeText={setCategorySearch}
                    placeholder="Search categories..."
                    placeholderTextColor={Theme.colors.placeholderFaint}
                    clearButtonMode="while-editing"
                    underlineColorAndroid="transparent"
                  />
                  {categorySearch.length > 0 ? (
                    <TouchableOpacity onPress={() => setCategorySearch('')}>
                      <X size={16} color={Theme.colors.muted} />
                    </TouchableOpacity>
                  ) : null}
                </View>

                {/* Type Filter Chips */}
                <View style={styles.categoryFilterChips}>
                  {(['all', 'expense', 'income'] as const).map((t) => (
                    <TouchableOpacity
                      key={t}
                      style={[styles.categoryFilterChip, categoryFilterType === t && styles.categoryFilterChipActive]}
                      onPress={() => setCategoryFilterType(t)}>
                      <Text
                        style={[
                          styles.categoryFilterChipText,
                          categoryFilterType === t && styles.categoryFilterChipTextActive,
                        ]}>
                        {t === 'all' ? 'All' : t === 'expense' ? 'Expenses' : 'Income'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Quick Add Prompt if no search results match */}
                {categorySearch.trim().length > 0 && displayCategories.length === 0 ? (
                  <TouchableOpacity
                    style={styles.quickCreatePrompt}
                    onPress={() => {
                      resetNewCategoryState();
                      setNewCatName(categorySearch.trim());
                      const targetType = txType === 'income' ? 'income' : 'expense';
                      setNewCatColor(getDefaultCategoryColor(categorySearch.trim(), targetType));
                      setNewCatIcon(getDefaultCategoryIcon(categorySearch.trim(), targetType));
                      setIsCreatingCategory(true);
                    }}>
                    <Plus size={16} color={Theme.colors.primary} strokeWidth={2.4} />
                    <Text style={styles.quickCreatePromptText}>
                      {`Add "${categorySearch.trim()}" as new category`}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {/* Scrollable Category List */}
                <ScrollView
                  style={styles.modalListScroll}
                  contentContainerStyle={styles.modalListScrollContent}
                  showsVerticalScrollIndicator={false}>
                  {displayCategories.map((cat) => {
                    const isSelected = selectedCategoryName === cat.name;
                    return (
                      <TouchableOpacity
                        key={cat.id}
                        style={[styles.categoryOptionRow, isSelected && styles.categoryOptionRowActive]}
                        activeOpacity={0.7}
                        onPress={() => handleSelectCategory(cat)}>
                        <CategoryIcon tinted iconName={cat.icon} color={cat.color} size={18} containerSize={38} />
                        <Text style={styles.categoryOptionText}>{cat.name}</Text>
                        {isSelected ? <Check size={18} color={Theme.colors.primary} strokeWidth={2.4} /> : null}
                      </TouchableOpacity>
                    );
                  })}

                  {/* Link to full category management screen */}
                  <TouchableOpacity
                    style={styles.manageCategoriesLink}
                    onPress={() => {
                      setIsCategoryModalOpen(false);
                      router.push('/categories');
                    }}>
                    <Text style={styles.manageCategoriesLinkText}>Manage all categories</Text>
                    <ChevronRight size={Theme.icons.size.sm} color={Theme.colors.accent} strokeWidth={Theme.icons.stroke.strong} />
                  </TouchableOpacity>
                </ScrollView>
              </>
            )}
          </GlassSurface>
        </View>
        </GlassOverlay>
      </Modal>

      {/* Icon Picker Modal for Custom Categories */}
      <IconPickerModal
        visible={showNewCatIconPicker}
        selectedIcon={newCatIcon}
        tintColor={newCatColor}
        onSelect={(picked) => {
          setNewCatIcon(picked);
          setIsNewCatIconManual(true);
        }}
        onClose={() => setShowNewCatIconPicker(false)}
      />

      {/* Date Picker Modal (date only — time is kept) */}
      <DatePickerModal
        visible={isDateModalOpen}
        onClose={() => setIsDateModalOpen(false)}
        initialDate={selectedDateTime}
        onConfirm={handlePickDate}
      />

      {/* Time Picker Modal (time only — date is kept) */}
      <TimePickerModal
        visible={isTimeModalOpen}
        onClose={() => setIsTimeModalOpen(false)}
        initialDate={selectedDateTime}
        onConfirm={handlePickTime}
      />

      {/* Transfer Account Target Picker Modal */}
      <TransferAccountPickerModal
        visible={isPickingTransferTarget !== null}
        target={isPickingTransferTarget}
        accounts={displayAccounts}
        fromAccountName={fromAccountName}
        toAccountName={toAccountName}
        onClose={() => setIsPickingTransferTarget(null)}
        onSelectAccount={(target, accName) => {
          if (target === 'from') {
            if (accName.toLowerCase() === toAccountName.toLowerCase()) {
              setToAccountName(fromAccountName);
            }
            setFromAccountName(accName);
          } else {
            if (accName.toLowerCase() === fromAccountName.toLowerCase()) {
              setFromAccountName(toAccountName);
            }
            setToAccountName(accName);
          }
          setIsPickingTransferTarget(null);
        }}
      />

      {/* Receipt & Attachments Custom Action Sheet */}
      <ActionModal
        visible={isAttachModalOpen}
        onClose={() => setIsAttachModalOpen(false)}
        icon={<Receipt size={26} color={Theme.colors.primary} strokeWidth={2.2} />}
        title="Receipt & Attachments"
        description="Attach a receipt, invoice, or voucher to this transaction:"
        options={[
          {
            label: 'Choose from Photos',
            description: 'Select a receipt photo from your device',
            icon: <ImageIcon size={20} color={Theme.colors.primary} strokeWidth={2.2} />,
            onPress: handlePickFromPhotos,
          },
          {
            label: 'Upload Document / PDF',
            description: 'Select an invoice, PDF, or picture from your device',
            icon: <FileUp size={20} color={Theme.colors.primary} strokeWidth={2.2} />,
            onPress: handlePickDocument,
          },
        ]}
        cancelText="Cancel"
      />

      {/* Full-Screen Receipt Photo Preview Modal */}
      <Modal
        visible={isPreviewModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsPreviewModalOpen(false)}>
        <View style={styles.previewBackdrop}>
          <SafeAreaView style={styles.previewSafeArea}>
            <View style={styles.previewHeader}>
              <Text style={styles.previewTitle}>Receipt Photo</Text>
              <TouchableOpacity
                style={styles.previewCloseBtn}
                accessibilityLabel="Close receipt preview"
                onPress={() => setIsPreviewModalOpen(false)}>
                <X size={20} color={Theme.colors.white} strokeWidth={2.2} />
              </TouchableOpacity>
            </View>

            <View style={styles.previewImageContainer}>
              {receiptAttached && isImageReceipt ? (
                <Image
                  source={{ uri: signedPreviewUrl || receiptAttached }}
                  style={styles.previewImage}
                  resizeMode="contain"
                />
              ) : null}
            </View>

            <View style={styles.previewFooter}>
              {!isReadOnly && (
                <TouchableOpacity
                  style={styles.previewRetakeBtn}
                  onPress={() => {
                    setIsPreviewModalOpen(false);
                    setTimeout(() => setIsAttachModalOpen(true), 200);
                  }}>
                  <ImageIcon size={16} color={Theme.colors.white} strokeWidth={2.2} />
                  <Text style={styles.previewRetakeText}>Replace</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.previewDoneBtn}
                onPress={() => setIsPreviewModalOpen(false)}>
                <Text style={styles.previewDoneText}>Close</Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </View>
      </Modal>

      {/* PDF Bill Document Modal */}
      <ActionModal
        visible={isPdfModalOpen}
        onClose={() => setIsPdfModalOpen(false)}
        variant="info"
        icon={<FileText size={26} color={Theme.colors.primary} strokeWidth={2.2} />}
        title="PDF Document Bill"
        description={`${currentFileName}\n\nPreserved in original uncompressed format (${formatFileSize(currentFileSize)}) to maintain all formatting, text, and signatures.`}
        primaryButton={{
          label: 'Open Document',
          onPress: async () => {
            const targetUri = signedPreviewUrl || receiptAttached;
            if (!targetUri) return;
            try {
              if (Platform.OS === 'web') {
                if (typeof window !== 'undefined') {
                  window.open(targetUri, '_blank');
                }
              } else if (await Sharing.isAvailableAsync()) {
                await Sharing.shareAsync(targetUri, {
                  mimeType: 'application/pdf',
                  dialogTitle: currentFileName,
                });
              } else {
                await Linking.openURL(targetUri);
              }
            } catch (err) {
              console.warn('Could not open PDF document:', err);
            }
          },
          variant: 'primary',
        }}
        secondaryButton={{
          label: 'Close',
          onPress: () => setIsPdfModalOpen(false),
          variant: 'outline',
        }}
        buttonLayout="row"
      />

      {/* Delete Confirmation Custom Modal */}
      <ActionModal
        visible={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        variant="destructive"
        title="Delete Transaction?"
        description="Are you sure you want to delete this transaction? This action cannot be undone."
        primaryButton={{
          label: 'Yes, Delete',
          onPress: confirmDelete,
          variant: 'destructive',
        }}
        secondaryButton={{
          label: 'Cancel',
          onPress: () => setIsDeleteModalOpen(false),
          variant: 'outline',
        }}
        buttonLayout="row"
      />

      {/* Two Accounts Required Modal */}
      <ActionModal
        visible={isTwoAccountsModalOpen}
        onClose={() => setIsTwoAccountsModalOpen(false)}
        variant="info"
        title="Two Accounts Required"
        description="Transfers require at least two configured accounts to move funds between them."
        primaryButton={{
          label: 'Manage Accounts',
          onPress: () => {
            setIsTwoAccountsModalOpen(false);
            router.push('/accounts');
          },
          variant: 'solid',
        }}
        secondaryButton={{
          label: 'Cancel',
          onPress: () => setIsTwoAccountsModalOpen(false),
          variant: 'outline',
        }}
        buttonLayout="row"
      />
      {/* Toasts render from the single root container (see app/_layout.tsx), which
          already layers above this modal — a second container here made toasts stick. */}
    </SafeAreaView>
  );
}
