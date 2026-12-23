import { describe, expect, it } from "vitest";
import { VIEW_CONTEXT_KEY } from "../data-llm.js";
import {
  filterViewContext,
  hasPersistedState,
  serializeState,
} from "./state.js";

describe("state helpers", () => {
  describe("filterViewContext", () => {
    it("should return null when state is null", () => {
      expect(filterViewContext(null)).toBe(null);
    });

    it("should return null when state is undefined", () => {
      expect(filterViewContext(undefined)).toBe(null);
    });

    it("should correctly filter VIEW_CONTEXT_KEY and preserve other properties", () => {
      const stateWithContextAndOthers = {
        a: 1,
        b: "two",
        c: { nested: true },
        [VIEW_CONTEXT_KEY]: "context",
      };
      const filteredWithContextAndOthers = filterViewContext(
        stateWithContextAndOthers,
      );
      expect(filteredWithContextAndOthers).toEqual({
        a: 1,
        b: "two",
        c: { nested: true },
      });

      const stateNoContext = { count: 5, name: "test" };
      const filteredNoContext = filterViewContext(stateNoContext);
      expect(filteredNoContext).toEqual(stateNoContext);
    });
  });

  describe("hasPersistedState", () => {
    it("should return false when the host holds no state", () => {
      expect(hasPersistedState(null)).toBe(false);
      expect(hasPersistedState(undefined)).toBe(false);
    });

    it("should return false when the host only holds the DataLLM narration", () => {
      expect(hasPersistedState({ [VIEW_CONTEXT_KEY]: "context" })).toBe(false);
    });

    it("should return true when the view persisted a state, even an empty one", () => {
      expect(hasPersistedState({ a: 1 })).toBe(true);
      expect(hasPersistedState({ a: 1, [VIEW_CONTEXT_KEY]: "context" })).toBe(
        true,
      );
      expect(hasPersistedState({})).toBe(true);
    });
  });

  describe("serializeState", () => {
    it("should serialize plain objects", () => {
      const array = [1, "two", { three: 3 }];
      const date = new Date("2023-01-01T00:00:00Z");
      const object = {
        a: 1,
        b: "test",
        c: true,
        array,
        date,
        function: () => "test",
      };
      const result = serializeState(object);

      expect(result).toEqual({
        a: 1,
        b: "test",
        c: true,
        array: [1, "two", { three: 3 }],
        date: new Date("2023-01-01T00:00:00.000Z"),
      });
    });
  });
});
