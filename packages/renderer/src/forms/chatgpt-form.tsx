import { ChevronDown } from "lucide-react";
import { type CSSProperties, type FormEvent, useId, useState } from "react";
import type { Theme } from "skybridge/web";
import { cn } from "../cn.js";
import { FONT_STACK } from "../shells/chatgpt-shell.js";
import { isAnswered, isSelected, selectOption } from "./answers.js";
import type { ChatgptFormProps, FormAnswers, FormQuestion } from "./types.js";

const formColors: Record<Theme, Record<string, string>> = {
  light: {
    "--form-surface": "#ffffff",
    "--form-text": "#0d0d0d",
    "--form-text-secondary": "#5d5d5d",
    "--form-text-tertiary": "#8f8f8f",
    "--form-border": "rgba(0, 0, 0, 0.1)",
    "--form-control-border": "rgba(0, 0, 0, 0.15)",
    "--form-fill": "rgba(0, 0, 0, 0.04)",
  },
  dark: {
    "--form-surface": "#1b1b1b",
    "--form-text": "#ffffff",
    "--form-text-secondary": "#cdcdcd",
    "--form-text-tertiary": "#afafaf",
    "--form-border": "rgba(255, 255, 255, 0.15)",
    "--form-control-border": "rgba(255, 255, 255, 0.2)",
    "--form-fill": "rgba(255, 255, 255, 0.08)",
  },
};

const MAX_RADIOS = 4;

type FieldProps = {
  question: FormQuestion;
  labelId: string;
  answer: FormAnswers[string] | undefined;
  onAnswer: (answer: FormAnswers[string]) => void;
};

function Choices({ question, labelId, answer, onAnswer }: FieldProps) {
  return (
    <fieldset
      aria-labelledby={labelId}
      className="flex min-w-0 flex-col gap-2.5"
    >
      {question.options?.map(({ label, description }) => (
        <label
          key={label}
          className="flex w-fit cursor-pointer items-start gap-2.5"
        >
          <input
            type={question.multiSelect ? "checkbox" : "radio"}
            name={labelId}
            checked={isSelected(answer, label)}
            onChange={() => onAnswer(selectOption(question, answer, label))}
            className={cn(
              "mt-[3px] size-5 shrink-0 cursor-pointer appearance-none border border-(--form-control-border) checked:border-[6.5px] checked:border-(--form-text) checked:bg-(--form-surface)",
              question.multiSelect ? "rounded-md" : "rounded-full",
            )}
          />
          <span className="flex min-w-0 flex-col">
            {label}
            {description ? (
              <span className="text-(--form-text-secondary) text-sm leading-5">
                {description}
              </span>
            ) : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function Dropdown({ question, labelId, answer = "", onAnswer }: FieldProps) {
  return (
    <div className="relative">
      <select
        aria-labelledby={labelId}
        value={String(answer)}
        onChange={(event) => onAnswer(event.target.value)}
        className={cn(
          "h-10 w-full cursor-pointer appearance-none items-center rounded-full border border-(--form-control-border) bg-(--form-surface) pr-10 pl-[18px] text-(--form-text) text-sm outline-none focus:border-(--form-text-tertiary)",
          "supports-[appearance:base-select]:[appearance:base-select] [&::picker-icon]:hidden",
          "[&::picker(select)]:mt-1 [&::picker(select)]:rounded-3xl [&::picker(select)]:border [&::picker(select)]:border-(--form-border) [&::picker(select)]:bg-(--form-surface) [&::picker(select)]:p-2.5 [&::picker(select)]:shadow-[0_8px_24px_rgba(0,0,0,0.15)] [&::picker(select)]:[appearance:base-select]",
          !answer && "text-(--form-text-tertiary)",
        )}
      >
        <option value="" disabled hidden>
          {question.placeholder ?? "Select an option"}
        </option>
        {question.options?.map(({ label }) => (
          <option
            key={label}
            value={label}
            className="min-h-9 cursor-pointer rounded-lg px-3 text-(--form-text) checked:bg-(--form-fill) checked:font-medium hover:bg-(--form-fill)"
          >
            {label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-3 right-4 size-4 text-(--form-text-secondary)"
      />
    </div>
  );
}

function Slider({
  question: { min = 0, max = 100, step = 1, unit },
  labelId,
  answer,
  onAnswer,
}: FieldProps) {
  return (
    <div className="flex flex-col gap-4">
      <output className="text-center font-semibold text-2xl">
        {[answer, unit].filter(Boolean).join(" ")}
      </output>
      <input
        type="range"
        aria-labelledby={labelId}
        min={min}
        max={max}
        step={step}
        value={String(answer)}
        onChange={(event) => onAnswer(event.target.value)}
        className="h-6 w-full cursor-pointer appearance-none rounded-full bg-(--form-fill) px-0.5 [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border [&::-moz-range-thumb]:border-black/10 [&::-moz-range-thumb]:bg-white [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-black/10 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_1px_2px_rgba(0,0,0,0.12)]"
      />
      <div className="flex justify-between text-(--form-text-secondary) text-sm">
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}

const isSlider = ({ kind, min, max }: FormQuestion) =>
  kind === "number" && min !== undefined && max !== undefined;

function Field(props: FieldProps) {
  const { question, labelId, answer = "", onAnswer } = props;
  if (question.options?.length) {
    return !question.multiSelect && question.options.length > MAX_RADIOS ? (
      <Dropdown {...props} />
    ) : (
      <Choices {...props} />
    );
  }
  if (isSlider(question)) {
    return <Slider {...props} />;
  }
  return (
    <input
      type={question.kind === "number" ? "number" : "text"}
      aria-labelledby={labelId}
      placeholder={question.placeholder}
      min={question.min}
      max={question.max}
      step={question.step}
      value={String(answer)}
      onChange={(event) => onAnswer(event.target.value)}
      className="h-10 w-full rounded-full border border-(--form-control-border) bg-transparent px-[18px] outline-none placeholder:text-(--form-text-tertiary) focus:border-(--form-text-tertiary)"
    />
  );
}

const defaultAnswers = (questions: FormQuestion[]): FormAnswers =>
  Object.fromEntries(
    questions.flatMap((question) => {
      const value =
        question.defaultValue ??
        (isSlider(question) ? question.min : undefined);
      return value === undefined ? [] : [[question.question, String(value)]];
    }),
  );

export function ChatgptForm({
  theme,
  title,
  description,
  questions,
  answers,
  submitLabel = "Submit",
  onSubmit,
}: ChatgptFormProps) {
  const [edits, setEdits] = useState<FormAnswers>({});
  const id = useId();
  const values = { ...defaultAnswers(questions), ...answers, ...edits };
  const complete = questions.every(({ question }) =>
    isAnswered(values[question]),
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (complete) {
      onSubmit?.(values);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="flex w-full flex-col gap-4 rounded-2xl border border-(--form-border) bg-(--form-surface) p-4 text-(--form-text) text-base leading-[26px]"
      style={{ fontFamily: FONT_STACK, ...formColors[theme] } as CSSProperties}
    >
      {title ? <div className="font-semibold text-xl">{title}</div> : null}
      {description ? (
        <div className="text-(--form-text-secondary) text-sm">
          {description}
        </div>
      ) : null}
      {questions.map((question, index) => {
        const labelId = `${id}-${index}`;
        return (
          <div
            key={question.question}
            className={cn(
              "flex flex-col gap-4",
              index > 0 && "border-(--form-border) border-t pt-6",
              index < questions.length - 1 && "pb-2",
            )}
          >
            <div>
              <div id={labelId} className="font-semibold">
                {index + 1}. {question.question}
              </div>
              {question.description ? (
                <div className="text-(--form-text-secondary) text-sm">
                  {question.description}
                </div>
              ) : null}
            </div>
            <Field
              question={question}
              labelId={labelId}
              answer={values[question.question]}
              onAnswer={(answer) =>
                setEdits({ ...edits, [question.question]: answer })
              }
            />
          </div>
        );
      })}
      <button
        type="submit"
        disabled={!complete}
        className="h-9 w-full cursor-pointer rounded-full bg-(--form-text) font-medium text-(--form-surface) text-sm disabled:cursor-default disabled:bg-(--form-fill) disabled:text-(--form-text-tertiary)"
      >
        {submitLabel}
      </button>
    </form>
  );
}
