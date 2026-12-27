import React, { useRef } from 'react';
import { ActionModal } from './ActionModal';
import { usePopupStore, hidePopup } from '@/stores/popupStore';

export function GlobalPopupModal() {
  const isOpen = usePopupStore((state) => state.isOpen);
  const currentPopup = usePopupStore((state) => state.currentPopup);

  // Keep the last config while closing: ActionModal defers button onPress callbacks by
  // 120ms so the close animation can play, and cancels those timers when it unmounts.
  // Returning null here used to unmount the modal immediately on close, cancelling the
  // timer and silently swallowing every Alert.alert confirmation action.
  const lastPopupRef = useRef(currentPopup);
  if (currentPopup) {
    lastPopupRef.current = currentPopup;
  }
  const popup = currentPopup ?? lastPopupRef.current;

  const handleClose = () => {
    if (popup?.onCancel) {
      popup.onCancel();
    }
    hidePopup();
  };

  if (!popup) {
    return null;
  }

  return (
    <ActionModal
      visible={isOpen && !!currentPopup}
      onClose={handleClose}
      variant={popup.variant || 'default'}
      icon={popup.icon}
      iconBgColor={popup.iconBgColor}
      title={popup.title}
      description={popup.description}
      align={popup.align || 'center'}
      options={popup.options}
      primaryButton={popup.primaryButton}
      secondaryButton={popup.secondaryButton}
      buttonLayout={popup.buttonLayout}
      cancelText={popup.cancelText}
      onCancel={popup.onCancel}
    />
  );
}
