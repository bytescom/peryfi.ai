import { Platform, StyleSheet } from 'react-native';
import { Theme, withAlpha } from '@/constants/theme';

/**
 * Static styles for TransactionEditorScreen, extracted verbatim from the screen file so the
 * component logic stays reviewable. Referenced by the screen as `styles`.
 */
export const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Theme.colors.background, // Refined botanical sage-mineral canvas
  },
  ambientGlowTopLeft: {
    display: 'none',
  },
  keyboardAvoid: {
    flex: 1,
  },
  /* ── Header ── */
  topNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 6,
  },
  headerCloseButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...Theme.shadowStyles.soft,
    elevation: 2,
  },
  headerPlaceholder: {
    width: 38,
    height: 38,
  },
  largePageTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 28,
    color: Theme.colors.textDark,
    letterSpacing: -0.6,
    marginBottom: 16,
    marginTop: 4,
  },
  /* ── Scroll ── */
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 36,
    maxWidth: 580,
    width: '100%',
    alignSelf: 'center',
  },
  /* ── Segmented Control ── */
  typeSegmentContainer: {
    flexDirection: 'row',
    borderRadius: 18,
    padding: 4,
    marginBottom: 16,
  },
  typeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 14,
    gap: 6,
  },
  typeTabActive: {
    backgroundColor: Theme.colors.white,
    ...Platform.select({
      ios: {
        boxShadow: `0px 2px 5px ${withAlpha(Theme.colors.textSubtle, 0.08)}`,
      },
      android: {
        elevation: 2,
      },
      default: {
        boxShadow: `0px 2px 5px ${withAlpha(Theme.colors.textSubtle, 0.08)}`,
      },
    }),
  },
  typeTabText: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.textSubtle,
  },
  typeTabTextActive: {
    fontFamily: Theme.font.bold,
    color: Theme.colors.textDark,
  },
  /* ── Amount Card ── */
  amountCard: {
    padding: 20,
    marginBottom: 16,
    ...Theme.shadowStyles.card,
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  amountCurrencyPrefix: {
    fontFamily: Theme.font.bold,
    fontSize: 38,
    color: Theme.colors.textDark,
    letterSpacing: -0.8,
    marginRight: 2,
  },
  amountTextInput: {
    flex: 1,
    fontFamily: Theme.font.bold,
    fontSize: 38,
    color: Theme.colors.textDark,
    letterSpacing: -0.8,
    padding: 0,
    paddingVertical: 0,
    margin: 0,
    ...Platform.select({
      android: {
        includeFontPadding: false,
      },
      web: {
        outlineWidth: 0,
        outlineStyle: 'none' as any,
      },
    }),
  },
  categoryPillRow: {
    backgroundColor: Theme.colors.surfaceFaint,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: Theme.colors.surfaceFrost,
  },
  categoryPillLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  categoryPillName: {
    fontFamily: Theme.font.semibold,
    fontSize: 15.5,
    color: Theme.colors.textInk,
  },
  /* ── Transfer Flow Inside Amount Card ── */
  transferFlowBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Theme.colors.sageFog,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.colors.sageWillowBorder,
  },
  transferAccountSlot: {
    flex: 1,
    paddingHorizontal: 6,
  },
  transferSlotSub: {
    fontFamily: Theme.font.bold,
    fontSize: 11,
    color: Theme.colors.accent,
    marginBottom: 3,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  transferSlotMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  transferSlotText: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.text,
  },
  transferSwapButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Theme.colors.sageCloud,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 6,
  },
  /* ── Date & Time Card ── */
  dateTimeCard: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    ...Theme.shadowStyles.soft,
  },
  datePickerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateLabelText: {
    fontFamily: Theme.font.semibold,
    fontSize: 15,
    color: Theme.colors.textInk,
  },
  timePickerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.surfaceCool,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 2,
  },
  timeCapsule: {
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeCapsulePeriod: {
    marginLeft: 6,
  },
  timeCapsuleText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.textSlate,
  },
  timeColon: {
    fontFamily: Theme.font.bold,
    fontSize: 14,
    color: Theme.colors.textSubtle,
    marginHorizontal: 1,
  },
  /* ── Attribute Rows (Pills) ── */
  attributeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 10,
  },
  attributeIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillsScroll: {
    gap: 8,
    paddingRight: 16,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 14,
  },
  pillActive: {
    backgroundColor: Theme.colors.primaryDeep, // Signature deep dark green
    borderColor: Theme.colors.primaryDeep,
  },
  pillActiveGreen: {
    backgroundColor: Theme.colors.primaryDeep,
    borderColor: Theme.colors.primaryDeep,
  },
  pillActiveBlue: {
    backgroundColor: Theme.colors.primaryDeep,
    borderColor: Theme.colors.primaryDeep,
  },
  pillText: {
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.textSlate,
  },
  pillTextActive: {
    fontFamily: Theme.font.semibold,
    color: Theme.colors.white,
  },
  pillAdd: {
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* ── Inputs ── */
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 13.5,
    color: Theme.colors.textSubtle,
    marginBottom: 8,
  },
  textInputBox: {
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  textInputField: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 15,
    color: Theme.colors.textDark,
    padding: 0,
    paddingVertical: 0,
    margin: 0,
    ...Platform.select({
      android: {
        includeFontPadding: false,
      },
      web: {
        outlineWidth: 0,
        outlineStyle: 'none' as any,
      },
    }),
  },
  notesInputBox: {
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.borderMuted,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 28,
    minHeight: 100,
    position: 'relative',
  },
  notesInputField: {
    fontFamily: Theme.font.regular,
    fontSize: 15,
    color: Theme.colors.textDark,
    padding: 0,
    margin: 0,
    textAlignVertical: 'top',
    ...Platform.select({
      android: {
        includeFontPadding: false,
      },
      web: {
        outlineWidth: 0,
        outlineStyle: 'none' as any,
      },
    }),
  },
  notesIconWrap: {
    position: 'absolute',
    bottom: 12,
    right: 14,
  },
  /* ── Transfer Warning / Guidance ── */
  transferWarningCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.amberTint,
    borderWidth: 1,
    borderColor: Theme.colors.chartAmberTint,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
    gap: 10,
  },
  transferWarningTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 13,
    color: Theme.colors.chartAmberInk,
    marginBottom: 2,
  },
  transferWarningSub: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.chartAmberDark,
    lineHeight: 16,
  },
  transferWarningActionBtn: {
    backgroundColor: Theme.colors.amber,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  transferWarningActionText: {
    fontFamily: Theme.font.bold,
    fontSize: 12,
    color: Theme.colors.white,
  },
  /* ── Receipt / Attachment ── */
  receiptHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  receiptOptionalLabel: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.placeholder,
  },
  receiptAttachButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.colors.mintWash,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Theme.colors.mintEdge,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  receiptAttachButtonText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.mintDeep,
  },
  receiptAttachedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.mintEdge,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  receiptAttachedLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  receiptIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Theme.colors.mintTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptAttachedTitle: {
    fontFamily: Theme.font.semibold,
    fontSize: 13.5,
    color: Theme.colors.textDark,
  },
  receiptAttachedSub: {
    fontFamily: Theme.font.medium,
    fontSize: 11.5,
    color: Theme.colors.textSubtle,
  },
  receiptMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 3,
    flexWrap: 'wrap',
  },
  receiptSyncBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  receiptSyncBadgeSynced: {
    backgroundColor: Theme.colors.mintTint,
  },
  receiptSyncBadgePending: {
    backgroundColor: Theme.colors.amberTint,
  },
  receiptSyncText: {
    fontFamily: Theme.font.semibold,
    fontSize: 10,
  },
  receiptSyncTextSynced: {
    color: Theme.colors.mintStrong,
  },
  receiptSyncTextPending: {
    color: Theme.colors.chartAmberDark,
  },
  receiptRemoveBtn: {
    padding: 6,
  },
  receiptThumbImage: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Theme.colors.borderMuted,
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: withAlpha(Theme.colors.black, 0.94),
  },
  previewSafeArea: {
    flex: 1,
    justifyContent: 'space-between',
    ...(Platform.OS === 'web'
      ? {
          width: '100%',
          maxWidth: 430,
          alignSelf: 'center',
        }
      : null),
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  previewTitle: {
    fontFamily: Theme.font.semibold,
    fontSize: 17,
    color: Theme.colors.white,
  },
  previewCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: withAlpha(Theme.colors.white, 0.2),
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImageContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  previewFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  previewRetakeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Theme.colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  previewRetakeText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.white,
  },
  previewDoneBtn: {
    backgroundColor: withAlpha(Theme.colors.white, 0.2),
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  previewDoneText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.white,
  },
  /* ── Action Button ── */
  // The shared `Button` paints the action; these only place it in the form.
  submitButtonSpacing: {
    marginTop: 8,
    marginBottom: 28,
  },
  flexOne: {
    flex: 1,
  },
  /* ── Category Modal ── */
  modalOverlay: {
    flex: 1,
    backgroundColor: withAlpha(Theme.colors.scrimDeep, 0.48),
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  modalDismissArea: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  modalSheet: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 24,
    maxHeight: '82%',
    maxWidth: 390,
    width: '100%',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontFamily: Theme.font.bold,
    fontSize: 18,
    color: Theme.colors.textDark,
  },
  modalHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addCategoryHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Theme.colors.successTint,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  addCategoryHeaderBtnActive: {
    backgroundColor: Theme.colors.accent,
  },
  addCategoryHeaderBtnText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13,
    color: Theme.colors.accent,
  },
  addCategoryHeaderBtnTextActive: {
    color: Theme.colors.white,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* Category Search & Chips */
  categorySearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.sageWash,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
    gap: 8,
  },
  categorySearchInput: {
    flex: 1,
    fontFamily: Theme.font.medium,
    fontSize: 14,
    color: Theme.colors.text,
    padding: 0,
    margin: 0,
    ...Platform.select({
      web: {
        outlineWidth: 0,
        outlineStyle: 'none' as any,
      },
    }),
  },
  categoryFilterChips: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  categoryFilterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: Theme.colors.sageMoss,
  },
  categoryFilterChipActive: {
    backgroundColor: Theme.colors.accent,
  },
  categoryFilterChipText: {
    fontFamily: Theme.font.medium,
    fontSize: 12.5,
    color: Theme.colors.muted,
  },
  categoryFilterChipTextActive: {
    fontFamily: Theme.font.semibold,
    color: Theme.colors.white,
  },
  quickCreatePrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Theme.colors.successTint,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginBottom: 10,
  },
  quickCreatePromptText: {
    fontFamily: Theme.font.semibold,
    fontSize: 14,
    color: Theme.colors.accent,
  },
  /* Category List */
  modalListScroll: {
    maxHeight: 380,
  },
  modalListScrollContent: {
    paddingBottom: 20,
  },
  categoryOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    marginBottom: 4,
    gap: 12,
  },
  categoryOptionRowActive: {
    backgroundColor: Theme.colors.successTint,
  },
  categoryOptionText: {
    flex: 1,
    fontFamily: Theme.font.semibold,
    fontSize: 15,
    color: Theme.colors.text,
  },
  manageCategoriesLink: {
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 2,
  },
  manageCategoriesLinkText: {
    fontFamily: Theme.font.semibold,
    fontSize: 13.5,
    color: Theme.colors.accent,
  },
  /* Inline Create Category Form */
  createCategoryBox: {
    backgroundColor: Theme.colors.sageWash,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    marginBottom: 12,
  },
  createCategoryHeading: {
    fontFamily: Theme.font.bold,
    fontSize: 15,
    color: Theme.colors.text,
    marginBottom: 12,
  },
  createCategoryInput: {
    backgroundColor: Theme.colors.white,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14.5,
    fontFamily: Theme.font.medium,
    color: Theme.colors.text,
    marginBottom: 12,
    ...Platform.select({
      web: {
        outlineWidth: 0,
        outlineStyle: 'none' as any,
      },
    }),
  },
  createSubLabel: {
    fontFamily: Theme.font.semibold,
    fontSize: 12.5,
    color: Theme.colors.muted,
    marginBottom: 8,
  },
  colorPaletteScroll: {
    gap: 10,
    paddingBottom: 12,
  },
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDotSelected: {
    borderWidth: 2,
    borderColor: Theme.colors.text,
  },
  iconPaletteScroll: {
    gap: 10,
    paddingBottom: 16,
  },
  iconChoiceBtn: {
    padding: 2,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  iconChoiceBtnSelected: {
    borderColor: Theme.colors.accent,
    backgroundColor: Theme.colors.successTint,
  },
  saveCategoryBtn: {
    backgroundColor: Theme.colors.accent,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveCategoryBtnText: {
    fontFamily: Theme.font.bold,
    fontSize: 14.5,
    color: Theme.colors.white,
  },
  /* Date Modal */
  dateModalSheet: {
    backgroundColor: Theme.colors.white,
    marginHorizontal: 30,
    marginBottom: 40,
    borderRadius: 20,
    padding: 20,
    gap: 12,
    maxWidth: 400,
    width: '100%',
  },
  dateOptionBtn: {
    backgroundColor: Theme.colors.sageWash,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  dateOptionText: {
    fontFamily: Theme.font.semibold,
    fontSize: 15,
    color: Theme.colors.text,
    textAlign: 'center',
  },
  accountIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Theme.colors.successTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* View & Edit Mode Specific Styles */
  viewModeActions: {
    marginTop: 8,
    marginBottom: 28,
    gap: 12,
  },
  editModeActions: {
    marginTop: 8,
    marginBottom: 28,
    gap: 12,
  },
  editSecondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerDeleteButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: Theme.colors.dangerTint,
    borderWidth: 1,
    borderColor: Theme.colors.dangerEdge,
    alignItems: 'center',
    justifyContent: 'center',
    ...Theme.shadowStyles.soft,
    elevation: 2,
  },
  typeSegmentContainerReadOnly: {
    opacity: 0.9,
  },
  baseAmountHelperText: {
    fontFamily: Theme.font.medium,
    fontSize: 12,
    color: Theme.colors.muted,
    marginTop: 6,
    marginBottom: 4,
    textAlign: 'center',
  },
});
