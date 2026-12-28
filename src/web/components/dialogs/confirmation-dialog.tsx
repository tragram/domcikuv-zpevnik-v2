import { useState, type MouseEvent, type ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { buttonVariants } from "~/components/ui/button";

export interface ConfirmationDialogProps {
  /** The trigger element (usually a button); leave out when `open` is controlled */
  trigger?: ReactNode;
  /** Dialog title */
  title: string;
  /** Dialog description/message */
  description: string | ReactNode;
  /** Text for the confirm button */
  confirmText?: string;
  /** Text for the cancel button */
  cancelText?: string;
  /**
   * Callback when user confirms. Return the promise of a longer action: the
   * dialog then stays open until it finishes, and if it fails, for another try.
   * The caller reports the error.
   */
  onConfirm: () => void | Promise<unknown>;
  /** Callback when user cancels (optional) */
  onCancel?: () => void;
  /** Visual variant for the confirm button */
  variant?: "default" | "destructive" | "destructive-outline";
  /** Whether the action is currently loading */
  isLoading?: boolean;
  /** Controlled open state (optional) */
  open?: boolean;
  /** Controlled open state change handler (optional) */
  onOpenChange?: (open: boolean) => void;
}

/**
 * Reusable confirmation dialog component for destructive or important actions.
 * 
 * @example
 * ```tsx
 * <ConfirmationDialog
 *   trigger={<Button variant="destructive">Delete</Button>}
 *   title="Delete User"
 *   description="Are you sure? This action cannot be undone."
 *   confirmText="Delete"
 *   variant="destructive"
 *   onConfirm={() => deleteUser(userId)}
 * />
 * ```
 */
function ConfirmationDialog({
  trigger,
  title,
  description,
  confirmText,
  cancelText,
  onConfirm,
  onCancel,
  variant = "default",
  isLoading = false,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: ConfirmationDialogProps) {
  const { t } = useLingui();
  confirmText ??= t`Continue`;
  cancelText ??= t`Cancel`;
  const [internalOpen, setInternalOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const busy = isLoading || confirming;

  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = isControlled ? controlledOnOpenChange! : setInternalOpen;

  const handleConfirm = async (event: MouseEvent) => {
    // Radix would close the dialog right away.
    event.preventDefault();
    setConfirming(true);
    try {
      await onConfirm();
      setOpen(false);
    } catch (error) {
      console.error("Confirmed action failed:", error);
    } finally {
      setConfirming(false);
    }
  };

  const handleCancel = () => {
    onCancel?.();
    setOpen(false);
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (next || !busy) setOpen(next); }}>
      {trigger && <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            {typeof description === "string" ? <p>{description}</p> : description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={handleCancel} disabled={busy}>
            {cancelText}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={handleConfirm}
            disabled={busy}
            className={buttonVariants({ variant })}
          >
            {busy ? t`Processing...` : confirmText}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export default ConfirmationDialog;
