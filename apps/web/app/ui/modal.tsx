"use client";

import { AppIcon } from "./app-icon";

import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, type FC, type ReactNode } from "react";

interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  closeLabel: string;
  children: ReactNode;
  footer?: ReactNode;
  sheet?: boolean;
  wide?: boolean;
  closeOnly?: boolean;
}

/** Animate UI's Radix portal/presence pattern, adapted to a short 8px transition.
 * https://animate-ui.com/docs/components/radix/dialog (see ANIMATE-UI-LICENSE.txt).
 * Radix owns focus trapping, Escape, outside interaction and scroll locking.
 */
export const Modal: FC<ModalProps> = ({ open, onOpenChange, title, subtitle, closeLabel, children, footer, sheet, wide, closeOnly }) => {
  const reduced = useReducedMotion();
  const returnFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (open && document.activeElement instanceof HTMLElement && !document.activeElement.closest('[role="dialog"]')) {
      returnFocus.current = document.activeElement;
    }
  }, [open]);
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <AnimatePresence>
      {open && <Dialog.Portal forceMount>
        <Dialog.Overlay asChild forceMount>
          <motion.div className="ui-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.18 }} />
        </Dialog.Overlay>
        <Dialog.Content asChild forceMount aria-describedby={undefined}
          onInteractOutside={event => { if (closeOnly) event.preventDefault(); }}
          onEscapeKeyDown={event => { if (closeOnly) event.preventDefault(); }}
          onOpenAutoFocus={() => {
            if (document.activeElement instanceof HTMLElement) returnFocus.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => { event.preventDefault(); if (returnFocus.current?.isConnected) returnFocus.current.focus(); }}>
          <motion.div className={`ui-modal ${sheet ? "ui-sheet" : ""} ${wide ? "ui-modal--wide" : ""}`}
            initial={{ opacity: 0, y: reduced ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reduced ? 0 : 8 }} transition={{ duration: reduced ? 0 : 0.2 }}>
            <div className="ui-modal-heading">
              <div className="min-w-0">
                <Dialog.Title className="text-lg font-bold leading-snug text-ink">{title}</Dialog.Title>
                {subtitle && <p className="mt-0.5 text-xs text-ink-muted">{subtitle}</p>}
              </div>
              <Dialog.Close className="secondary shrink-0 px-3 min-h-10" aria-label={closeLabel}><AppIcon name="close" size={20} /></Dialog.Close>
            </div>
            <div className="ui-modal-body">{children}</div>
            {footer && <div className="ui-modal-footer">{footer}</div>}
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>}
    </AnimatePresence>
  </Dialog.Root>;
};

export default Modal;
