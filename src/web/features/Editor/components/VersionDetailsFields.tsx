import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { EditorState } from "~/types/types";
import MetadataField from "./MetadataField";

export type VersionDetails = Pick<EditorState, "label" | "description">;

export function VersionDetailsFields({ details, defaults, errors, onChange }: {
  details: VersionDetails;
  defaults: VersionDetails;
  errors: Partial<Record<keyof VersionDetails, string>>;
  onChange: (field: keyof VersionDetails, value: string) => void;
}) {
  const { t } = useLingui();
  const labelRemaining = 20 - [...(details.label ?? "")].length;
  const descriptionRemaining = 120 - [...(details.description ?? "")].length;
  return (
    <>
      <MetadataField
        label={t`Version name`}
        value={details.label ?? ""}
        onChange={(value) => onChange("label", value)}
        modified={defaults.label !== details.label}
        error={errors.label}
        description={t`Leave blank for the usual arrangement. Name a version to distinguish it from others.`}
        counter={plural(labelRemaining, { one: "# character remaining", other: "# characters remaining" })}
      />
      <MetadataField
        label={t`Version description`}
        value={details.description ?? ""}
        onChange={(value) => onChange("description", value)}
        modified={defaults.description !== details.description}
        error={errors.description}
        counter={plural(descriptionRemaining, { one: "# character remaining", other: "# characters remaining" })}
      />
    </>
  );
}
