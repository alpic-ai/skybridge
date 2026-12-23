import type { Theme } from "skybridge/web";

export type FormQuestion = {
  question: string;
  kind?: "choice" | "number" | "text";
  header?: string;
  description?: string;
  options?: { label: string; description?: string }[];
  multiSelect?: boolean;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  defaultValue?: number;
  placeholder?: string;
};

export type FormAnswers = Record<string, string | string[]>;

export type FormProps = {
  theme: Theme;
  title?: string;
  questions: FormQuestion[];
  answers?: FormAnswers;
  onSubmit?: (answers: FormAnswers) => void;
};

export type ChatgptFormProps = FormProps & {
  description?: string;
  submitLabel?: string;
};
