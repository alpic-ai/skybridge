import { createHash } from "node:crypto";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  __setSkillsManifest,
  McpServer,
  type SkillsManifest,
  Skybridge,
} from "./index.js";

const MANIFEST: SkillsManifest = [
  {
    uri: "skill://demo/SKILL.md",
    frontmatter: { name: "demo", description: "A demo skill" },
    resources: [
      {
        uri: "skill://demo/SKILL.md",
        digest: `sha256:${createHash("sha256").update("# Demo", "utf8").digest("hex")}`,
        content: "# Demo",
      },
    ],
  },
];

function extensionsOf(server: McpServer): Record<string, unknown> | undefined {
  return (
    server.server as unknown as {
      _capabilities?: { extensions?: Record<string, unknown> };
    }
  )._capabilities?.extensions;
}

function registeredResourceNames(server: McpServer): string[] {
  const registered = (
    server as unknown as {
      _registeredResources?: Record<string, unknown>;
      _registeredResourceTemplates?: Record<string, unknown>;
    }
  )._registeredResources;
  return registered ? Object.keys(registered) : [];
}

describe("skills server option", () => {
  it("declares the extension capability and registers skill resources from the primed manifest", () => {
    __setSkillsManifest(MANIFEST);
    const server = new McpServer({ name: "t", version: "0.0.1" }, undefined, {
      skills: true,
    });

    expect(extensionsOf(server)?.["io.modelcontextprotocol/skills"]).toEqual({
      directoryRead: true,
    });
    // Resources are keyed by URI. Locks that the primed manifest was
    // consumed and wired up.
    expect(registeredResourceNames(server)).toEqual(
      expect.arrayContaining(["skill://demo/SKILL.md"]),
    );
  });

  it("does nothing when the skills option is absent", () => {
    __setSkillsManifest(MANIFEST);
    const server = new McpServer({ name: "t", version: "0.0.1" });

    expect(
      extensionsOf(server)?.["io.modelcontextprotocol/skills"],
    ).toBeUndefined();
    expect(registeredResourceNames(server)).not.toContain(
      "skill://demo/SKILL.md",
    );
  });

  it("serves skills through the stateless transport (capability + reads)", async () => {
    __setSkillsManifest(MANIFEST);
    const app = new Skybridge({
      name: "t",
      version: "0.0.1",
      skills: true,
      handler: (server) => server,
    });
    const client = new Client({ name: "c", version: "0.0.1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    // The production HTTP path builds a fresh per-request server; exercise it
    // directly to lock that skills (capability + resource reads) survive that
    // hop.
    const instance = await app.createServerInstance();
    await instance.connect(serverTransport);
    await client.connect(clientTransport);

    expect(
      client.getServerCapabilities()?.extensions?.[
        "io.modelcontextprotocol/skills"
      ],
    ).toEqual({ directoryRead: true });

    const skill = await client.readResource({ uri: "skill://demo/SKILL.md" });
    expect((skill.contents[0] as { text?: string }).text).toBe("# Demo");

    const SkillEntrySchema = z.object({
      uri: z.string(),
      frontmatter: z.record(z.string(), z.unknown()),
      resources: z.array(
        z.object({
          uri: z.string(),
          digest: z.string(),
          size: z.number().int().nonnegative(),
        }),
      ),
    });

    const list = await client.request(
      { method: "skills/list", params: {} },
      z.object({
        skills: z.array(SkillEntrySchema),
        ttlMs: z.number().int().nonnegative(),
        cacheScope: z.enum(["private", "public"]),
      }),
    );
    expect(list.skills).toHaveLength(1);
    expect(list.skills[0]?.uri).toBe("skill://demo/SKILL.md");
    expect(list.skills[0]?.resources[0]?.digest).toMatch(
      /^sha256:[a-f0-9]{64}$/,
    );
    expect(list.skills[0]?.resources[0]?.size).toBe(
      Buffer.byteLength("# Demo", "utf8"),
    );
    expect(list.ttlMs).toBe(0);
    expect(list.cacheScope).toBe("private");

    const got = await client.request(
      { method: "skills/get", params: { uri: "skill://demo/SKILL.md" } },
      z.object({
        skill: SkillEntrySchema,
        ttlMs: z.number().int().nonnegative(),
        cacheScope: z.enum(["private", "public"]),
      }),
    );
    expect(got.skill).toEqual(list.skills[0]);
    expect(got.ttlMs).toBe(0);
    expect(got.cacheScope).toBe("private");

    await client.close();
    await instance.close();
  });

  it("warns when skills are enabled but none are found", () => {
    __setSkillsManifest([]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    new McpServer({ name: "t", version: "0.0.1" }, undefined, { skills: true });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("no skills were found"),
    );
    warn.mockRestore();
  });
});
