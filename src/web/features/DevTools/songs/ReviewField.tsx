import type { ReactNode } from "react";
import type { BackfillField } from "src/lib/contracts/song-review";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils";
import type { FieldState } from "./review-rules";
import type { FieldsProps } from "./SongCard";

const INPUT: Record<FieldState["kind"], string> = {
  pending: "border-warning bg-warning/10",
  saved: "border-success bg-success/10",
  confirmed: "border-success bg-success/10",
  unverified: "border-dashed border-warning",
  suggested: "border-dashed border-info text-info",
  db: "",
};
const LABEL: Record<FieldState["kind"], string> = {
  pending: "font-semibold text-warning",
  saved: "text-success",
  confirmed: "text-success",
  unverified: "text-warning",
  suggested: "text-info",
  db: "text-muted-foreground",
};

type ReviewFieldProps = Pick<FieldsProps, "field" | "fill" | "save" | "revert" | "locked"> & {
  name: BackfillField;
  label: string;
  placeholder?: string;
  className?: string;
  /** Quick edits next to the input. */
  children?: ReactNode;
  /** Shows its own Save button. */
  saveButton?: boolean;
};

/** One value with what is stored of it. Enter saves it. */
export function ReviewField({ name, label, placeholder, className, children, saveButton, locked, ...card }: ReviewFieldProps) {
  const { value, kind, label: status } = card.field(name);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-sm font-medium">
        <span className="w-14">{label}</span>
        <Input
          className={cn("h-9 w-24 font-mono", INPUT[kind], className)}
          value={value}
          placeholder={placeholder}
          onChange={(e) => card.fill({ [name]: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !locked) card.save(name);
          }}
        />
      </label>
      {children}
      {saveButton && <Button size="sm" disabled={locked} onClick={() => card.save(name)}>Save</Button>}
      {kind === "saved" && (
        <Button size="sm" variant="outline" disabled={locked} title="Forget what was saved here and use the DB value" onClick={() => card.revert(name)}>
          Undo save
        </Button>
      )}
      <span className={cn("text-xs", LABEL[kind])}>{status}</span>
    </div>
  );
}

/** A value to pick; fills the fields, doesn't save. */
export function Chip({ onClick, title, children }: { onClick: () => void; title?: string; children: ReactNode }) {
  return (
    <Button size="sm" variant="outline" className="h-7 rounded-full px-2.5 font-mono text-xs" title={title} onClick={onClick}>
      {children}
    </Button>
  );
}

export function Percent({ value }: { value?: number }) {
  if (value === undefined) return null;
  return <span className={cn("text-xs", value < 0.6 ? "text-warning" : "text-muted-foreground")}>{Math.round(value * 100)}%</span>;
}
