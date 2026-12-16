import type { DynamicFormField } from "./aiChatTypes";

export function getDynamicFieldDefault(field: DynamicFormField) {
  const rawValue = field.value ?? field.defaultValue ?? "";
  if (rawValue === null || rawValue === undefined) return "";
  return String(rawValue);
}

export function getDynamicFieldValue(values: Record<string, string>, field: DynamicFormField) {
  return values[field.name] ?? getDynamicFieldDefault(field);
}
