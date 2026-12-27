import { Alert } from 'react-native';
import { showPopup } from '@/stores/popupStore';
import type { PopupVariant } from '@/components/ActionModal';

let isAlertShimInstalled = false;

/**
 * Intercepts React Native Alert.alert calls to display our unified, premium
 * ActionModal popup across Mobile and Web, ensuring consistent design system
 * styling everywhere in the application.
 */
export function installAlertShim() {
  if (isAlertShimInstalled) return;
  isAlertShimInstalled = true;

  Alert.alert = (
    title: string,
    message?: string,
    buttons?: any[],
    _options?: any
  ) => {
    const combinedText = `${title || ''} ${message || ''}`.toLowerCase();
    let variant: PopupVariant = 'info';

    const hasDestructive = buttons?.some((b) => b?.style === 'destructive');
    if (hasDestructive) {
      variant = 'destructive';
    } else if (
      combinedText.includes('error') ||
      combinedText.includes('failed') ||
      combinedText.includes('could not') ||
      combinedText.includes('cannot') ||
      combinedText.includes('invalid')
    ) {
      variant = 'error';
    } else if (
      combinedText.includes('success') ||
      combinedText.includes('cleared') ||
      combinedText.includes('saved') ||
      combinedText.includes('imported') ||
      combinedText.includes('done') ||
      combinedText.includes('copied') ||
      combinedText.includes('✅')
    ) {
      variant = 'success';
    } else if (
      combinedText.includes('warning') ||
      combinedText.includes('remove') ||
      combinedText.includes('hide') ||
      combinedText.includes('archive') ||
      combinedText.includes('replace') ||
      combinedText.includes('delete')
    ) {
      variant = 'warning';
    }

    if (!buttons || buttons.length === 0) {
      showPopup({
        variant,
        title: title || 'Notice',
        description: message,
        primaryButton: {
          label: 'OK',
          onPress: () => {},
          variant: 'solid',
        },
      });
      return;
    }

    if (buttons.length === 1) {
      const btn = buttons[0];
      showPopup({
        variant,
        title: title || 'Notice',
        description: message,
        primaryButton: {
          label: btn?.text || 'OK',
          onPress: () => btn?.onPress?.(),
          variant: btn?.style === 'destructive' ? 'destructive' : 'solid',
        },
      });
      return;
    }

    if (buttons.length === 2) {
      const cancelIdx = buttons.findIndex(
        (b) =>
          b?.style === 'cancel' ||
          /^(cancel|no|dismiss|close)$/i.test(b?.text || '')
      );

      if (cancelIdx !== -1) {
        const cancelBtn = buttons[cancelIdx];
        const actionBtn = buttons[cancelIdx === 0 ? 1 : 0];

        showPopup({
          variant,
          title: title || 'Notice',
          description: message,
          primaryButton: {
            label: actionBtn?.text || 'Confirm',
            onPress: () => actionBtn?.onPress?.(),
            variant:
              actionBtn?.style === 'destructive' ? 'destructive' : 'solid',
          },
          cancelText: cancelBtn?.text || 'Cancel',
          onCancel: () => cancelBtn?.onPress?.(),
          buttonLayout: 'row',
        });
        return;
      }

      showPopup({
        variant,
        title: title || 'Notice',
        description: message,
        secondaryButton: {
          label: buttons[0]?.text || 'Back',
          onPress: () => buttons[0]?.onPress?.(),
          variant: 'outline',
        },
        primaryButton: {
          label: buttons[1]?.text || 'OK',
          onPress: () => buttons[1]?.onPress?.(),
          variant:
            buttons[1]?.style === 'destructive' ? 'destructive' : 'solid',
        },
        buttonLayout: 'row',
      });
      return;
    }

    // 3 or more buttons -> options list or cancel
    const cancelBtn = buttons.find(
      (b) =>
        b?.style === 'cancel' ||
        /^(cancel|no|dismiss|close)$/i.test(b?.text || '')
    );
    const nonCancelButtons = buttons.filter((b) => b !== cancelBtn);

    showPopup({
      variant,
      title: title || 'Notice',
      description: message,
      options: nonCancelButtons.map((b) => ({
        label: b?.text || '',
        onPress: () => b?.onPress?.(),
        isDestructive: b?.style === 'destructive',
      })),
      cancelText: cancelBtn?.text || 'Cancel',
      onCancel: () => cancelBtn?.onPress?.(),
    });
  };
}
