import type { FormAnswers, FormQuestion } from "./types.js";

export const isAnswered = (answer: FormAnswers[string] | undefined) =>
  typeof answer === "string"
    ? answer.trim() !== ""
    : answer !== undefined && answer.length > 0;

export const isSelected = (
  answer: FormAnswers[string] | undefined,
  label: string,
) => (Array.isArray(answer) ? answer.includes(label) : answer === label);

export function selectOption(
  { multiSelect }: FormQuestion,
  answer: FormAnswers[string] | undefined,
  label: string,
) {
  if (!multiSelect) {
    return label;
  }
  const selected = [answer ?? []].flat();
  return selected.includes(label)
    ? selected.filter((other) => other !== label)
    : [...selected, label];
}
