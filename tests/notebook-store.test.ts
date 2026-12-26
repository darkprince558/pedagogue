import { describe, expect, it, vi } from "vitest";
import type { z } from "zod";
import { newConcept, recordAttempt, type Concept } from "@/lib/notebook";
import { ConceptSchema } from "@/server/schemas";
import { as, authMock, headersMock, jsonReq, req } from "./helpers/request";

vi.mock("@/auth", () => authMock());
vi.mock("next/headers", () => headersMock());

const notebook = await import("@/app/api/notebook/route");
const item = await import("@/app/api/notebook/[id]/route");
const account = await import("@/app/api/account/route");
const { dueConcepts, editConcept, getConcept } = await import("@/server/notebook");

// Fails to compile when a field is added to Concept but not to the schema, which would silently drop it.
type Same<A, B> = [Required<A>] extends [Required<B>] ? ([Required<B>] extends [Required<A>] ? true : never) : never;
const inSync: Same<z.infer<typeof ConceptSchema>, Concept> = true;

const concept = (id: string, updatedAt: number, title = id): Concept => ({ ...newConcept(id, title, null, updatedAt), updatedAt });
const put = async (concepts: unknown[]) => {
  const res = await notebook.PUT(jsonReq("/api/notebook", "PUT", { concepts }), undefined);
  return { status: res.status, body: await res.json() };
};
const get = async () => (await notebook.GET(req("/api/notebook"), undefined)).json();
const del = (id: string) => item.DELETE(req(`/api/notebook/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) });
const titles = (b: { concepts: Concept[] }) => b.concepts.map((c) => c.title).sort();

describe("notebook sync", () => {
  it("keeps the newest version of each concept, whichever device sends it", async () => {
    expect(inSync).toBe(true);
    as("sync");
    await put([concept("a", 100, "a1"), concept("b", 100, "b1")]);
    const { body } = await put([concept("a", 200, "a2"), concept("b", 50, "b0"), concept("c", 1, "c1")]);
    expect(titles(body)).toEqual(["a2", "b1", "c1"]);
    expect(titles(await get())).toEqual(["a2", "b1", "c1"]);
  });

  it("keeps every field, including the exam date and fractional due times", async () => {
    as("fields");
    const c = recordAttempt(
      { ...newConcept("x", "Tides", "tides", 1000), needBy: 9e11 },
      { id: "t", at: 2000, predicted: 50, understood: 80, words: 3, listener: "Adult", explanation: "the moon pulls" },
      [{ id: "e", text: "Why two bulges?" }],
    );
    const { body } = await put([{ ...c, dueAt: 5000.4 }]);
    expect(body.concepts).toEqual([{ ...c, dueAt: 5000 }]);
  });

  it("a stale device can't resurrect something deleted elsewhere, but a newer edit can", async () => {
    as("tomb");
    await put([concept("gone", 100)]);
    const { deleted } = await (await del("gone")).json();
    const { body } = await put([concept("gone", 200)]);
    expect(body.concepts).toEqual([]);
    expect(body.deleted).toEqual([{ id: "gone", at: deleted.at }]);
    await new Promise((r) => setTimeout(r, 5));
    expect(titles((await put([concept("gone", Date.now(), "again")])).body)).toEqual(["again"]);
  });

  it("deleting something the server never saw still blocks it", async () => {
    as("unseen");
    await del("later");
    expect((await put([concept("later", 100)])).body.concepts).toEqual([]);
  });

  it("a device with a fast clock can't lock out later edits", async () => {
    as("clock");
    const { body } = await put([concept("f", Date.now() + 9e9)]);
    expect(body.concepts[0].updatedAt).toBeLessThanOrEqual(Date.now());
  });

  it("keeps accounts apart", async () => {
    as("owner");
    await put([concept("shared-id", 100, "owner's")]);
    as("other");
    await put([concept("shared-id", 200, "other's")]);
    await del("shared-id");
    as("owner");
    expect(titles(await get())).toEqual(["owner's"]);
  });

  it("refuses signed-out callers, bad data and cross-site requests", async () => {
    as(null);
    expect((await put([])).status).toBe(401);
    as("bad");
    expect((await put([{ ...concept("a", 1), title: "x".repeat(201) }])).status).toBe(400);
    expect((await put([{ ...concept("a", 1), id: "../etc" }])).status).toBe(400);
    expect((await put([{ ...concept("a", 1), stage: 99 }])).status).toBe(400);
    const crossSite = await notebook.PUT(jsonReq("/api/notebook", "PUT", { concepts: [] }, { origin: "https://evil.test" }), undefined);
    expect(crossSite.status).toBe(403);
  });

  it("caps how much one account can store", async () => {
    as("hoarder");
    const many = Array.from({ length: 2000 }, (_, i) => concept(`c${i}`, 1));
    expect((await put(many)).status).toBe(200);
    expect((await put([concept("one-more", 1)])).body.code).toBe("notebook_full");
    expect((await put([concept("c5", 2, "edited")])).status).toBe(200);
  });

  it("lists what is due, most overdue first", async () => {
    as("due");
    await put([{ ...concept("soon", 1), dueAt: 50 }, { ...concept("sooner", 1), dueAt: 10 }, { ...concept("later", 1), dueAt: 1e6 }]);
    const { due, total, next } = await dueConcepts("due", 1, 100);
    expect([due.map((c) => c.id), total, next?.id]).toEqual([["sooner"], 2, "later"]);
  });

  it("re-applies an edit when the concept changed underneath it", async () => {
    as("edit");
    await put([concept("e", 100, "v1")]);
    let first = true;
    const saved = await editConcept(
      "edit",
      async () => {
        const c = await getConcept("edit", "e");
        if (first) {
          first = false;
          await put([concept("e", 200, "v2")]);
        }
        return c;
      },
      (c, at) => c && { ...c, title: `${c.title}!`, updatedAt: at },
    );
    expect(saved?.title).toBe("v2!");
    expect((await getConcept("edit", "e"))?.title).toBe("v2!");
  });
});

describe("delete all my data", () => {
  it("empties the notebook for good, even against stale devices, and leaves other accounts alone", async () => {
    as("neighbour");
    await put([concept("n", 100)]);
    as("leaver");
    await put([concept("l", 100)]);
    expect((await account.DELETE(req("/api/account", { method: "DELETE" }), undefined)).status).toBe(200);
    const { body } = await put([concept("l", 200)]);
    expect(body.concepts).toEqual([]);
    expect(body.wipedAt).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 5));
    expect((await put([concept("fresh", Date.now())])).body.concepts).toHaveLength(1);
    as("neighbour");
    expect((await get()).concepts).toHaveLength(1);
  });
});
