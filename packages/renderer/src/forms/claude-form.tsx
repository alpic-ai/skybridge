import { ChevronLeft, ChevronRight } from "lucide-react";
import { type CSSProperties, type FormEvent, useId, useState } from "react";
import type { Theme } from "skybridge/web";
import { claudeFontsCss } from "../claude-host-context.js";
import { cn } from "../cn.js";
import { FONT_STACK } from "../shells/claude-shell.js";
import { isAnswered, isSelected, selectOption } from "./answers.js";
import type { FormAnswers, FormProps, FormQuestion } from "./types.js";

const formColors: Record<Theme, Record<string, string>> = {
  light: {
    "--form-surface": "#ffffff",
    "--form-text": "rgba(0, 0, 0, 0.9)",
    "--form-text-secondary": "rgba(0, 0, 0, 0.6)",
    "--form-border": "rgba(0, 0, 0, 0.12)",
    "--form-fill": "rgba(11, 11, 11, 0.05)",
    "--form-fill-active": "rgba(11, 11, 11, 0.1)",
    "--form-status": "#7a5312",
    "--form-status-surface": "#fdf3e3",
  },
  dark: {
    "--form-surface": "#383835",
    "--form-text": "rgba(255, 255, 255, 0.9)",
    "--form-text-secondary": "rgba(255, 255, 255, 0.6)",
    "--form-border": "rgba(255, 255, 255, 0.12)",
    "--form-fill": "rgba(255, 255, 255, 0.05)",
    "--form-fill-active": "rgba(255, 255, 255, 0.1)",
    "--form-status": "#f0c987",
    "--form-status-surface": "#47361c",
  },
};

const rowClass =
  "flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left";

const fieldClass =
  "min-w-0 flex-1 bg-transparent outline-none placeholder:text-(--form-text-secondary)";

function questionLabel({
  question,
  description,
  min,
  max,
  unit,
}: FormQuestion) {
  const range =
    min !== undefined && max !== undefined
      ? ` (${[`${min}–${max}`, unit].filter(Boolean).join(" ")})`
      : "";
  return `${question}${description ? ` — ${description}` : ""}${range}`;
}

function OptionBadge({ index }: { index: number }) {
  return (
    <span
      aria-hidden
      className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-(--form-fill) text-(--form-text-secondary)"
    >
      {String.fromCharCode(65 + index)}
    </span>
  );
}

function Recap({
  questions,
  answers,
}: {
  questions: FormQuestion[];
  answers: FormAnswers;
}) {
  return (
    <ul className="flex w-full flex-col gap-3 rounded-xl border border-(--form-border) p-4">
      {questions
        .filter(({ question }) => isAnswered(answers[question]))
        .map((question) => (
          <li key={question.question} className="flex flex-col gap-1">
            <span className="text-(--form-text-secondary)">
              {questionLabel(question)}
            </span>
            <span className="whitespace-pre-wrap break-words">
              {[answers[question.question]].flat().join(", ")}
            </span>
          </li>
        ))}
    </ul>
  );
}

function Stepper({
  title,
  questions,
  onSubmit,
}: Pick<FormProps, "title" | "questions"> & {
  onSubmit: (answers: FormAnswers) => void;
}) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<FormAnswers>({});
  const [typedAnswers, setTypedAnswers] = useState<Record<string, string>>({});
  const labelId = useId();
  const current = questions[index];
  if (!current) {
    return null;
  }

  const { question, options = [], multiSelect } = current;
  const answer = answers[question];
  const answered = isAnswered(answer);
  const isLast = index === questions.length - 1;
  const hasOptions = options.length > 0;
  const goNext = (nextAnswers: FormAnswers) => {
    setAnswers(nextAnswers);
    if (isLast) {
      onSubmit(nextAnswers);
    } else {
      setIndex(index + 1);
    }
  };
  const choose = (label: string) => {
    setTypedAnswers({ ...typedAnswers, [question]: "" });
    const nextAnswers = {
      ...answers,
      [question]: selectOption(current, answer, label),
    };
    if (multiSelect) {
      setAnswers(nextAnswers);
    } else {
      goNext(nextAnswers);
    }
  };
  const submitField = (event: FormEvent) => {
    event.preventDefault();
    if (answered) {
      goNext(answers);
    }
  };

  return (
    <>
      <div className="mb-3 flex items-center gap-2 px-1">
        <span
          aria-hidden
          className="size-3.5 rounded-full border border-[#e5a54b] bg-[#e5a54b] bg-clip-content p-px"
        />
        <span className="rounded-full bg-(--form-status-surface) px-2 text-(--form-status)">
          Asking a question
        </span>
      </div>
      <form
        onSubmit={submitField}
        className="w-full max-w-[512px] rounded-[14px] bg-(--form-surface) pt-3 shadow-[0_4px_20px_rgba(0,0,0,0.035),0_0_0_1px_var(--form-border)]"
      >
        {title ? (
          <div className="break-words px-4 pb-0.5 text-(--form-text-secondary)">
            {title}
          </div>
        ) : null}
        <div
          id={labelId}
          className="whitespace-pre-wrap break-words px-4 pb-1.5 font-semibold"
        >
          {questionLabel(current)}
        </div>
        <fieldset
          aria-labelledby={labelId}
          className="flex min-w-0 flex-col gap-0.5 p-1.5"
        >
          {options.map((option, optionIndex) => (
            <button
              key={option.label}
              type="button"
              aria-pressed={isSelected(answer, option.label)}
              onClick={() => choose(option.label)}
              className={cn(
                rowClass,
                "cursor-pointer hover:bg-(--form-fill)",
                (answered
                  ? isSelected(answer, option.label)
                  : optionIndex === 0) &&
                  "bg-(--form-fill-active) hover:bg-(--form-fill-active)",
              )}
            >
              <OptionBadge index={optionIndex} />
              <span className="flex min-w-0 flex-col break-words">
                {option.label}
                {option.description ? (
                  <span className="text-(--form-text-secondary)">
                    {option.description}
                  </span>
                ) : null}
              </span>
            </button>
          ))}
          {multiSelect ? null : (
            <div
              className={cn(
                rowClass,
                "focus-within:bg-(--form-fill-active)",
                !hasOptions && "bg-(--form-fill)",
              )}
            >
              {hasOptions ? <OptionBadge index={options.length} /> : null}
              <input
                key={question}
                aria-labelledby={hasOptions ? undefined : labelId}
                aria-label={hasOptions ? "Something else" : undefined}
                inputMode={current.kind === "number" ? "numeric" : undefined}
                placeholder={
                  hasOptions ? "Something else" : current.placeholder
                }
                value={typedAnswers[question] ?? ""}
                onChange={(event) => {
                  const typed = event.target.value;
                  setTypedAnswers({ ...typedAnswers, [question]: typed });
                  setAnswers({ ...answers, [question]: typed });
                }}
                className={fieldClass}
              />
            </div>
          )}
        </fieldset>
        <div className="flex items-center px-2 pb-2">
          <button
            type="button"
            aria-label="Previous question"
            disabled={index === 0}
            onClick={() => setIndex(index - 1)}
            className="flex size-6 cursor-pointer items-center justify-center text-(--form-text-secondary) disabled:cursor-default disabled:opacity-50"
          >
            <ChevronLeft className="size-4" />
          </button>
          <span className="text-(--form-text-secondary) tabular-nums">
            {index + 1} of {questions.length}
          </span>
          <button
            type="button"
            aria-label="Next question"
            disabled={isLast}
            onClick={() => setIndex(index + 1)}
            className="flex size-6 cursor-pointer items-center justify-center text-(--form-text-secondary) disabled:cursor-default disabled:opacity-50"
          >
            <ChevronRight className="size-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              goNext(answered ? answers : { ...answers, [question]: "" })
            }
            className="ml-auto h-7 cursor-pointer rounded-lg px-2.5 font-medium hover:bg-(--form-fill)"
          >
            {answered ? (isLast ? "Submit" : "Next") : "Skip"}
          </button>
        </div>
      </form>
    </>
  );
}

export function ClaudeForm({
  theme,
  title,
  questions,
  answers,
  onSubmit,
}: FormProps) {
  const [submitted, setSubmitted] = useState<FormAnswers>();
  const finalAnswers = answers ?? submitted;

  return (
    <div
      className="w-full text-(--form-text) text-sm leading-5"
      style={{ fontFamily: FONT_STACK, ...formColors[theme] } as CSSProperties}
    >
      <style>{claudeFontsCss}</style>
      {finalAnswers ? (
        <Recap questions={questions} answers={finalAnswers} />
      ) : (
        <Stepper
          title={title}
          questions={questions}
          onSubmit={(nextAnswers) => {
            setSubmitted(nextAnswers);
            onSubmit?.(nextAnswers);
          }}
        />
      )}
    </div>
  );
}
