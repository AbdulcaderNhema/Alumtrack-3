import { RoundedSelect } from "@/components/rounded-select";
import {
  ORGANIZATION_TYPE_HELP,
  ORGANIZATION_TYPE_OPTIONS,
  type OrganizationType,
} from "@/lib/organization-type";

export function OrganizationTypeSelect({
  value,
  onChange,
}: {
  value: OrganizationType;
  onChange: (value: OrganizationType) => void;
}) {
  return (
    <div>
      <RoundedSelect
        value={value}
        onChange={(next) => onChange(next as OrganizationType)}
        label="ORGANIZATION TYPE"
        hideLabel={false}
        ariaLabel="ORGANIZATION TYPE"
        options={[...ORGANIZATION_TYPE_OPTIONS]}
      />
      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
        {ORGANIZATION_TYPE_HELP}
      </p>
    </div>
  );
}
