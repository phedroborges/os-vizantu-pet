"use client";
import { SingleChoice, type TaskOption } from "./task-options";
export function ProjectSelect({
  label,
  value,
  options,
  change,
  disabled,
}: {
  label: string;
  value: string;
  options: ReadonlyArray<{ value: string } & Omit<TaskOption, "id">>;
  change: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <SingleChoice
      title={label}
      value={value}
      disabled={disabled}
      choose={change}
      options={() => options.map(({ value: id, ...option }) => ({ ...option, id }))}
      buttonClass="pc-select"
    >
      {options.find((item) => item.value === value)?.label || label}
    </SingleChoice>
  );
}
