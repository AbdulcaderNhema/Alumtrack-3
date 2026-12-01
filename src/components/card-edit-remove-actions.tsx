import { Pencil, Trash2 } from "lucide-react";

/** Shared bottom action bar for smartphone-friendly portal cards. */
export function CardEditRemoveActions({
  onEdit,
  onRemove,
}: {
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="mt-4 flex items-center justify-end gap-4 border-t border-[#7A121C]/10 pt-3">
      <button
        type="button"
        onClick={onEdit}
        className="inline-flex min-h-[36px] items-center gap-1 px-2 text-xs font-semibold text-brand hover:underline"
      >
        <Pencil className="size-3" />
        Edit
      </button>
      <button
        type="button"
        onClick={onRemove}
        className="inline-flex min-h-[36px] items-center gap-1 px-2 text-xs font-semibold text-muted-foreground hover:text-red-600 hover:underline"
      >
        <Trash2 className="size-3" />
        Remove
      </button>
    </div>
  );
}
