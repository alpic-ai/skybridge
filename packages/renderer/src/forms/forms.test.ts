import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatgptForm } from "./chatgpt-form.js";
import { ClaudeForm } from "./claude-form.js";
import type { FormProps, FormQuestion } from "./types.js";

const questions: FormQuestion[] = [
  {
    kind: "choice",
    question: "Status?",
    options: [{ label: "Tenant" }, { label: "Owner" }],
  },
  {
    kind: "choice",
    question: "Extras?",
    multiSelect: true,
    options: [{ label: "Garage" }, { label: "Cellar, attic" }],
  },
  { kind: "number", question: "Rooms?", min: 1, max: 12, defaultValue: 3 },
  { kind: "text", question: "Address?" },
];

const answers = {
  "Status?": "Owner",
  "Extras?": ["Garage", "Cellar, attic"],
  "Rooms?": "2",
  "Address?": "Paris",
};

let root: Root;
const onSubmit = vi.fn();

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  onSubmit.mockReset();
  vi.unstubAllGlobals();
});

const render = (
  Form: typeof ClaudeForm | typeof ChatgptForm,
  props?: Partial<FormProps>,
) =>
  act(async () =>
    root.render(
      createElement(Form, { theme: "light", questions, onSubmit, ...props }),
    ),
  );

const click = (text: string) =>
  act(async () => {
    const target = [
      ...document.querySelectorAll<HTMLElement>("button, label"),
    ].find((element) => element.textContent?.endsWith(text));
    if (!target) {
      throw new Error(`No "${text}" to click`);
    }
    target.click();
  });

const type = (selector: string, value: string) =>
  act(async () => {
    const input = document.querySelector<HTMLInputElement>(selector);
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(input, value);
    input?.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("ClaudeForm", () => {
  it("asks one question at a time, then shows the answers", async () => {
    await render(ClaudeForm);
    expect(document.body.textContent).toContain("1 of 4");
    expect(document.body.textContent).not.toContain("Rooms?");

    await click("Owner");
    await click("Garage");
    await click("Cellar, attic");
    await click("Next");
    await type("input", "2");
    await click("Next");
    await type("input", "Paris");
    await click("Submit");

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith(answers);
    expect(document.querySelector("form")).toBeNull();
    expect(document.querySelectorAll("li")).toHaveLength(4);
  });

  it("leaves skipped questions out of the recap", async () => {
    await render(ClaudeForm);
    await click("Owner");
    for (let skipped = 0; skipped < 3; skipped++) {
      await click("Skip");
    }
    expect(document.querySelectorAll("li")).toHaveLength(1);
  });

  it("keeps a typed answer that starts with an option's label", async () => {
    await render(ClaudeForm);
    for (const typed of ["Owner", "Owner abroad"]) {
      await type("input", typed);
      expect(document.querySelector("input")?.value).toBe(typed);
    }
  });

  it("shows the recap when answers are given", async () => {
    await render(ClaudeForm, { answers });
    expect(document.querySelector("form")).toBeNull();
    expect(document.body.textContent).toContain("Rooms? (1–12)2");
  });
});

describe("ChatgptForm", () => {
  it("enables submit once every question is answered", async () => {
    await render(ChatgptForm);
    const submit = document.querySelector<HTMLButtonElement>("[type=submit]");
    expect(submit?.disabled).toBe(true);

    await click("Owner");
    await click("Garage");
    await click("Cellar, attic");
    await type("[type=range]", "2");
    await type("[type=text]", "Paris");
    expect(submit?.disabled).toBe(false);

    await click("Submit");
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith(answers);
  });

  it("stays filled in when answers are given", async () => {
    await render(ChatgptForm, { answers });
    expect(document.querySelectorAll(":checked")).toHaveLength(3);
    expect(document.querySelector<HTMLInputElement>("[type=text]")?.value).toBe(
      "Paris",
    );
  });

  it("starts number fields from their default value", async () => {
    await render(ChatgptForm, {
      questions: [
        { kind: "number", question: "Rooms?", min: 1, defaultValue: 3 },
      ],
    });
    expect(
      document.querySelector<HTMLInputElement>("[type=number]")?.value,
    ).toBe("3");
  });

  it("shows a long single choice as a dropdown", async () => {
    await render(ChatgptForm, {
      questions: [
        {
          question: "Animal?",
          options: ["Dog", "Cat", "Lion", "Eagle", "Sloth"].map((label) => ({
            label,
          })),
        },
      ],
      answers: { "Animal?": "Eagle" },
    });
    expect(document.querySelector("select")?.value).toBe("Eagle");
    expect(document.querySelector("[type=radio]")).toBeNull();

    await act(async () => {
      const select = document.querySelector("select");
      if (select) {
        select.value = "Sloth";
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    await click("Submit");
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ "Animal?": "Sloth" });
  });
});
