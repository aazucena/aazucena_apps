import { describe, expect, it } from "vitest";
import { transformServices } from "@aazucena/api/transformers/services";
import {
  buildKnowledgeEntries,
  toPlainText,
  type KnowledgeEntry,
} from "../knowledge-export";

const empty = {
  projects: [],
  posts: [],
  services: [],
  experiences: [],
  about: null,
};

const build = (input: Record<string, unknown>) =>
  buildKnowledgeEntries({ ...empty, ...input } as never);

describe("buildKnowledgeEntries", () => {
  it("links listed projects to their page", () => {
    const [entry] = build({
      projects: [
        {
          id: 1,
          slug: "atlas",
          title: "Atlas",
          shortDescription: "A map tool",
          description: "Built with care",
          techStack: [{ name: "Astro", category: "web" }],
          updatedAt: new Date("2026-01-02T00:00:00.000Z"),
        },
      ],
    });
    expect(entry).toMatchObject({
      source_type: "project",
      key: "atlas",
      title: "Atlas",
      url: "/projects/atlas",
      updated_at: "2026-01-02T00:00:00.000Z",
    });
    expect(entry!.text).toContain("A map tool");
    expect(entry!.text).toContain("Astro");
  });

  it("drops planned posts and keeps external links", () => {
    const entries = build({
      posts: [
        {
          id: 1,
          slug: "later",
          title: "Later",
          status: "Planned",
          url: "/blog/later",
          isExternal: false,
          description: "",
          tags: [],
        },
        {
          id: 2,
          slug: "out",
          title: "Out",
          status: "Completed",
          url: "https://example.com/p",
          isExternal: true,
          description: "x",
          tags: [{ label: "ts" }],
        },
      ],
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      source_type: "post",
      url: "https://example.com/p",
    });
    expect(entries[0]!.text).toContain("ts");
  });

  it("drops disabled services", () => {
    const entries = build({
      services: [
        {
          id: 1,
          title: "On",
          shortDescription: "s",
          description: "d",
          features: ["f1"],
          enable: true,
        },
        {
          id: 2,
          title: "Off",
          shortDescription: "s",
          description: "d",
          features: [],
          enable: false,
        },
      ],
    });
    expect(entries.map((e: KnowledgeEntry) => e.title)).toEqual(["On"]);
    expect(entries[0]).toMatchObject({ key: "1", url: "/#services" });
  });

  it("keys services by their Strapi documentId, which survives a re-publish", () => {
    const services = transformServices([
      {
        id: 41,
        documentId: "svc-doc-a",
        title: "With document id",
        category: "engineering",
        shortDescription: "s",
        description: "d",
        features: [],
        sort: 1,
        enable: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: 42,
        title: "Without",
        category: "engineering",
        shortDescription: "s",
        description: "d",
        features: [],
        sort: 2,
        enable: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ] as never);
    const entries = build({ services });
    expect(entries.map((e: KnowledgeEntry) => e.key)).toEqual([
      "svc-doc-a",
      "42",
    ]);
    expect(entries[0]!.document_id).toBe("svc-doc-a");
  });

  it("titles experiences by role and company", () => {
    const [entry] = build({
      experiences: [
        {
          id: 3,
          slug: "acme",
          position: "Engineer",
          company: "Acme",
          description: "Did things",
        },
      ],
    });
    expect(entry).toMatchObject({
      source_type: "experience",
      title: "Engineer at Acme",
      url: "/experiences/acme",
      updated_at: null,
    });
  });

  it("builds one about entry", () => {
    const entries = build({
      about: { tagline: "Hi", descriptions: "Bio", highlights: [] },
    });
    expect(entries[0]).toMatchObject({
      source_type: "about",
      key: "about",
      url: "/about",
    });
    expect(entries[0]!.title).toMatch(/^About /);
  });

  it("drops an entry that needs a slug and has none", () => {
    const entries = build({
      projects: [
        {
          id: 1,
          slug: "",
          title: "P",
          shortDescription: "",
          description: "",
          techStack: [],
        },
      ],
      experiences: [
        { id: 2, slug: "", position: "E", company: "C", description: "" },
      ],
    });
    expect(entries).toEqual([]);
  });
});

describe("toPlainText", () => {
  it("flattens markdown and blocks to plain text", () => {
    expect(toPlainText("## Hi **there** [docs](/x)")).toBe("Hi there docs");
    expect(
      toPlainText([
        { type: "paragraph", children: [{ type: "text", text: "One" }] },
        {
          type: "paragraph",
          children: [
            { type: "text", text: "Two" },
            { type: "link", children: [{ type: "text", text: "!" }] },
          ],
        },
      ]),
    ).toBe("One\n\nTwo!");
    expect(toPlainText(42)).toBe("");
  });

  it("puts each list item on its own line and keeps paragraphs apart", () => {
    expect(
      toPlainText([
        { type: "paragraph", children: [{ type: "text", text: "Intro" }] },
        {
          type: "list",
          format: "unordered",
          children: [
            { type: "list-item", children: [{ type: "text", text: "One" }] },
            {
              type: "list-item",
              children: [
                { type: "text", text: "Two " },
                { type: "text", text: "parts", bold: true },
              ],
            },
          ],
        },
        { type: "paragraph", children: [{ type: "text", text: "Outro" }] },
      ]),
    ).toBe("Intro\n\nOne\nTwo parts\n\nOutro");
    expect(toPlainText("Intro\n\n- one\n- two\n* three")).toBe(
      "Intro\n\none\ntwo\nthree",
    );
  });

  it("strips emphasis markers but keeps underscores inside words", () => {
    expect(toPlainText("AZUCENA_LYTICS reads snake_case_names")).toBe(
      "AZUCENA_LYTICS reads snake_case_names",
    );
    expect(
      toPlainText("_italic_, *also*, **bold**, __strong__ and `code`"),
    ).toBe("italic, also, bold, strong and code");
  });
});
