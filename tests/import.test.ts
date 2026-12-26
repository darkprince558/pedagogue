import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readDocx, readPptx } from "@/lib/import/office";
import { linesOf, withHeadings } from "@/lib/import/pdf";
import { readText } from "@/lib/import/text";
import { cleanTitle, findTopicsIn, fromModel, notesAbout } from "@/lib/import/topics";

const titles = (text: string) => findTopicsIn(readText(text)).map((t) => t.title);
const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));

describe("cleaning up headings", () => {
  it.each([
    ["Week 3: The chain rule", "The chain rule"],
    ["Lecture 12 – Torque and equilibrium (cont.)", "Torque and equilibrium"],
    ["2.4.1 Conditional probability ........ 42", "Conditional probability"],
    ["• Newton's second law", "Newton's second law"],
    ["Chapter IV. Entropy", "Entropy"],
    ["EIGENVALUES AND EIGENVECTORS", "Eigenvalues and eigenvectors"],
    ["(b) Le Chatelier's principle [6 marks]", "Le Chatelier's principle"],
    ["p-values", "P-values"],
    ["Continuity", "Continuity"],
    ["Class structure in Britain", "Class structure in Britain"],
    ["Unit vectors", "Unit vectors"],
    ["Part-of-speech tagging", "Part-of-speech tagging"],
    ["Mixtures", "Mixtures"],
  ])("%s", (raw, clean) => expect(cleanTitle(raw)).toBe(clean));

  it.each(["Introduction", "Learning objectives", "References", "Any questions?", "Thank you!", "42", "x = 3", "Monday 14 March", "prof@uni.edu", "Week 5", "Office hours", "•"])("%s names no idea", (raw) => expect(cleanTitle(raw.replace(/[?!]$/, ""))).toBeNull());
});

describe("finding topics", () => {
  it("takes a syllabus line by line", () => {
    expect(titles("Week 1: Limits\nWeek 2: The chain rule\nWeek 3: Reading week\nWeek 4: Integration by parts\nWeek 5: Revision")).toEqual(["Limits", "The chain rule", "Integration by parts"]);
  });

  it("uses headings and keeps the notes under each, across a continued slide", () => {
    const found = findTopicsIn(readText("# Torque\nA force times its lever arm.\n## Example\nA spanner.\n# Entropy\nCounting arrangements.\n# Torque (cont.)\nIt balances on a see-saw."));
    expect(found.map((f) => [f.title, f.topicSlug])).toEqual([["Torque", "torque"], ["Entropy", "entropy"]]);
    expect(found[0].notes).toBe("A force times its lever arm.\nA spanner.\nIt balances on a see-saw.");
  });

  it("finds library topics in a past paper that has no headings", () => {
    const paper = `Answer all of the questions that follow in the booklet provided to you by the invigilator.
A beam rests on a pivot and carries a load at one end. Calculate the torque about the pivot, and state its direction.
The load is then moved closer to the pivot. Explain how the torque changes and find the new position of equilibrium.`;
    expect(findTopicsIn(readText(paper)).map((t) => t.topicSlug)).toContain("torque");
  });

  it("reads Quizlet and Anki exports", () => {
    const found = findTopicsIn(readText('#separator:tab\n#html:true\nMitosis\t"Cell division, <b>two</b> identical cells"\nMeiosis\tFour different cells\nOsmosis\tWater moving'));
    expect(found.map((f) => f.title)).toEqual(["Mitosis", "Meiosis", "Osmosis"]);
    expect(found[0].notes).toBe("Cell division, two identical cells");
  });

  it("gives the part of a file about one topic, or all of it", () => {
    const lines = readText("# Osmosis\nWater moves.\n# Mitosis\nCells divide.");
    expect(notesAbout(lines, "mitosis")).toBe("Cells divide.");
    expect(notesAbout(lines, "Tides")).toContain("Water moves.");
  });

  it("matches a model's topics back to the text", () => {
    const text = "Intro words.\nThe chain rule says\nto multiply. Entropy counts the ways things can be arranged.";
    const found = fromModel([{ title: "Chain rule", quote: "The chain rule says to" }, { title: "Entropy", quote: "Entropy counts the ways" }, { title: "entropy", quote: "" }, { title: "Tides", quote: "not in there" }], text);
    expect(found.map((f) => [f.title, f.notes])).toEqual([["Chain rule", "The chain rule says to multiply."], ["Entropy", "Entropy counts the ways things can be arranged."], ["Tides", ""]]);
  });

  it("stays fast on a long or hostile file", () => {
    const t = performance.now();
    findTopicsIn(readText(`${"torque and entropy ".repeat(40_000)}\n${"# ".repeat(20_000)}\n${"(a) ".repeat(20_000)}\n${"1.".repeat(20_000)}\n${"..... ".repeat(20_000)}`));
    expect(performance.now() - t).toBeLessThan(4000);
  });
});

describe("office files", () => {
  const p = (t: string) => `<a:p><a:r><a:rPr lang="en"/><a:t>${t}</a:t></a:r></a:p>`;
  const slide = (title: string, body: string) =>
    `<p:sld><p:sp><p:nvSpPr><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:txBody>${p(body)}</p:txBody></p:sp><p:sp><p:nvPr><p:ph type="title"/></p:nvPr><p:txBody>${p(title)}</p:txBody></p:sp><p:sp><p:ph type="sldNum"/>${p("7")}</p:sp></p:sld>`;

  it("reads slides in the order they are shown, titles first", async () => {
    const lines = await readPptx(
      zip({
        "ppt/slides/slide1.xml": slide("Second &amp; last", "b"),
        "ppt/slides/slide2.xml": slide("First", "a &#8594; x"),
        "ppt/presentation.xml": '<p:sldIdLst><p:sldId id="256" r:id="rId3"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst>',
        "ppt/_rels/presentation.xml.rels": '<Relationship Id="rId2" Type="t" Target="slides/slide1.xml"/><Relationship Target="slides/slide2.xml" Id="rId3"/>',
      }),
    );
    expect(lines).toEqual([{ text: "First", heading: true }, { text: "a → x", heading: false }, { text: "Second & last", heading: true }, { text: "b", heading: false }]);
  });

  it("reads Word headings, runs and equations", async () => {
    const lines = await readDocx(
      zip({ "word/document.xml": '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Work</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">Force </w:t></w:r><w:r><w:t>times</w:t><w:tab/><w:t>distance</w:t></w:r><m:oMath><m:r><m:t> W=Fd</m:t></m:r></m:oMath></w:p><w:p/>' }),
    );
    expect(lines).toEqual([{ text: "Work", heading: true }, { text: "Force times distance W=Fd", heading: false }]);
  });

  it("says so when the file is broken", async () => {
    await expect(readDocx(strToU8("not a zip"))).rejects.toThrow("damaged");
  });
});

describe("PDF text", () => {
  const at = (text: string, x: number, y: number, size = 10) => ({ text, x, y, size, width: text.length * size * 0.5 });

  it("joins pieces on a line, including a superscript", () => {
    expect(linesOf([at("E = mc", 0, 100), at("2", 30.5, 104, 6), at("is", 40, 100), at("next", 0, 80)])).toEqual([{ text: "E = mc2 is", size: 10 }, { text: "next", size: 10 }]);
  });

  it("finds titles by size, joins wrapped ones, and drops running headers and page numbers", () => {
    const page = (title: string[], n: number) => [{ text: "PHYS 101", size: 8 }, ...title.map((text) => ({ text, size: 24 })), { text: "Body text that goes on for a good while so it counts as the body.", size: 12 }, { text: String(n), size: 8 }];
    const lines = withHeadings([page(["Torque"], 1), page(["Work and", "energy"], 2), page(["Tides"], 3), page(["Lift"], 4)]);
    expect(lines.filter((l) => l.heading).map((l) => l.text)).toEqual(["Torque", "Work and energy", "Tides", "Lift"]);
    expect(lines.some((l) => l.text === "PHYS 101" || l.text === "2")).toBe(false);
  });
});
