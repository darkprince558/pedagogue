import { describe, expect, it } from "vitest";
import { topicBySlug } from "@/content/topics";
import { conversationCoverage, coverage } from "@/lib/coverage";

describe("conversationCoverage", () => {
  const topic = topicBySlug("photosynthesis")!;
  const point = topic.keyPoints.find((k) => coverage(topic, "Mostly from the air.").missing.includes(k.id) && /air/i.test(k.point))!;

  it("counts a short reply to the listener's question, which the text alone misses", () => {
    const reply = { role: "user", content: "Mostly from the air." };
    expect(conversationCoverage(topic, [reply]).covered).not.toContain(point.id);
    expect(conversationCoverage(topic, [{ role: "listener", content: point.ask.teen }, reply]).covered).toContain(point.id);
  });

  it("never credits a point for the question alone", () => {
    expect(conversationCoverage(topic, topic.keyPoints.map((k) => ({ role: "listener", content: k.ask.adult }))).covered).toEqual([]);
  });
});
