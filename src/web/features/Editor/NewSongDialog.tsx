import { Trans, useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { PublicationOption } from "~/components/VersionPublicationOptions";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "~/components/ui/dialog";

/** Asks before a new song is submitted, as `EditorSubmitDialog` does for edits. */
export function NewSongDialog({ title, submitting, onConfirm, onClose }: {
  title: string;
  submitting: boolean;
  onConfirm: (choice: { addToFavorites: boolean }) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const [addToFavorites, setAddToFavorites] = useState(true);

  return <Dialog open onOpenChange={(open) => { if (!open && !submitting) onClose(); }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle><Trans>Submit new song</Trans></DialogTitle>
        <DialogDescription className="wrap-anywhere">{title}</DialogDescription>
      </DialogHeader>
      <PublicationOption
        label={t`Add to your favorites`}
        checked={addToFavorites}
        disabled={submitting}
        onCheckedChange={setAddToFavorites}
      />
      <DialogFooter>
        <Button variant="outline" disabled={submitting} onClick={onClose}><Trans>Cancel</Trans></Button>
        <Button disabled={submitting} onClick={() => onConfirm({ addToFavorites })}>
          {submitting ? <Trans>Saving…</Trans> : <Trans>Submit</Trans>}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
