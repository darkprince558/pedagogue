import { describe, expect, it } from "vitest";
import { STRETCH, topicBySlug, TOPICS } from "@/content/topics";
import type { Topic } from "@/content/topics/types";
import { coverage } from "@/lib/coverage";
import { offlineListenerText } from "@/lib/offline";
import { DEFAULT_PERSONA, type Persona } from "@/lib/persona";

const topic = (slug: string): Topic => topicBySlug(slug)!;

/** What a student might say, and exactly the key points it makes. */
const EXPLAINED: [string, string, string[]][] = [
  ["derivatives", "so basically a derivative tells you how fast something is changing at that exact moment. like on a graph it's the steepness of the curve right at one point", ["what-it-measures", "the-picture-on-a-graph"]],
  ["derivatives", "You pick two points really close together and work out the slope, then you let the gap get smaller and smaller until it's zero. At a sharp corner, like the absolute value graph, there's no derivative.", ["getting-it-from-two-points", "where-it-breaks-down"]],
  ["integrals", "An integral is the area under the curve. You chop it into loads of thin rectangles and add them all up, and as the rectangles get thinner the error goes to zero.", ["what-gets-added-up", "the-picture-on-a-graph", "how-rough-becomes-exact"]],
  ["integrals", "Integration is the reverse of differentiation, so you find the antiderivative and plug in the top number minus the bottom number.", ["the-link-to-derivatives", "the-shortcut-for-computing"]],
  ["chain-rule", "If you've got a function inside another function, you differentiate the outside, leave the inside alone, and then multiply by the derivative of the inside.", ["when-you-need-it", "what-you-combine", "what-stays-put-inside"]],
  ["limits", "It's the number the function is heading towards as x gets closer and closer to some value. The function doesn't even have to be defined at that point. And it has to be the same from the left and the right.", ["what-a-limit-describes", "the-value-at-the-point-itself", "coming-from-each-side"]],
  ["eigenvectors", "When you multiply by the matrix most vectors get knocked off their line, but eigenvectors keep pointing in the same direction, they only get stretched. The eigenvalue is how much it gets stretched by.", ["what-is-special-about-the-direction", "what-the-eigenvalue-tells-you"]],
  ["eigenvectors", "You solve det of A minus lambda I equals zero to get the eigenvalues, because Av = λv", ["the-equation-behind-it", "how-you-find-them"]],
  ["completing-the-square", "take half of b, square it, add it and then subtract it again so it stays balanced. Then you can write it as x plus something squared plus a number, and you can read the vertex off", ["the-shape-you-are-after", "which-number-to-use", "keeping-it-fair", "what-the-new-form-shows"]],
  ["logarithms", "A log asks what power you need to raise the base to to get the number. So it's the opposite of an exponential. You can't take the log of a negative number.", ["the-question-a-log-asks", "its-relationship-with-exponentials", "which-inputs-are-allowed"]],
  ["p-values", "You assume the null hypothesis is true, and then the p value is the probability of getting data at least as extreme as what you saw. If it's really small, that would be surprising, so you reject the null.", ["what-you-assume-first", "what-it-is-the-chance-of", "which-results-count", "what-a-small-one-suggests"]],
  ["bayes-theorem", "You start with a prior belief and update it when you get new evidence. If the disease is really rare, most of the positive results are false positives from healthy people, so there are more false positives than true positives.", ["what-gets-updated", "how-common-it-was-to-begin-with", "who-else-tests-positive"]],
  ["standard-error", "Standard deviation is how spread out the individual people are. Standard error is how much the average would bounce around if you took a different sample. You divide by the square root of n, so the standard error gets smaller with more data.", ["what-the-deviation-describes", "what-the-error-describes", "what-more-data-does-to-the-error", "the-formula-linking-them"]],
  ["central-limit-theorem", "If you keep taking samples and work out the average of each one, the averages make a bell curve, no matter what shape the original data was. Bigger samples make it closer to normal.", ["what-ends-up-bell-shaped", "where-that-pile-comes-from", "the-shape-you-start-from", "the-role-of-sample-size"]],
  ["newtons-third-law", "When I push the wall, the wall pushes back on me just as hard in the opposite direction. They don't cancel because they act on different objects.", ["how-forces-show-up", "how-the-two-forces-compare", "who-feels-which-force", "whether-they-cancel"]],
  ["momentum-vs-energy", "Momentum is mass times velocity and it has a direction. Kinetic energy depends on speed squared so doubling the speed gives four times the energy. In a crash momentum is conserved but some energy turns into heat and sound.", ["which-one-points-somewhere", "what-doubling-the-speed-does", "what-survives-every-crash", "where-the-energy-goes"]],
  ["torque", "Torque is how much a force twists something. Pushing further from the hinge makes it easier, and pushing at a right angle works best.", ["what-torque-does", "where-you-push", "the-angle-of-the-push"]],
  ["entropy", "Entropy counts how many ways you can arrange the particles. There are way more mixed up arrangements so it's far more likely you end up in one. The total entropy of the universe always goes up, but a fridge can make it go down inside by dumping heat into the kitchen.", ["what-entropy-counts", "why-things-spread-out", "the-rule-for-the-total", "how-a-fridge-gets-away-with-it"]],
  ["time-dilation", "The speed of light is the same for everyone. So if a clock is moving, the light inside has to travel a longer diagonal path, so it ticks slower. The person on the ship doesn't notice anything.", ["the-rule-light-obeys", "what-we-see-a-moving-clock-do", "the-path-the-light-takes", "what-the-traveller-notices"]],
  ["electromagnetic-induction", "You need the magnetic flux through the coil to change, so you move the magnet. Moving it faster gives a bigger voltage. The current pushes back against the change.", ["what-has-to-happen", "what-makes-it-stronger", "which-way-the-current-goes"]],
  ["electric-potential", "Voltage is energy per charge. Only the difference between two points matters.", ["what-a-volt-counts", "why-it-takes-two-places"]],
  ["chemical-equilibrium", "Both reactions keep going, forwards and backwards, but at the same rate. So the concentrations stop changing. If you add more reactant it shifts to use it up.", ["what-the-molecules-are-doing", "what-has-become-equal", "what-you-would-measure", "how-it-responds-to-a-push"]],
  ["ph-and-buffers", "pH tells you the concentration of hydrogen ions, and each step is ten times more. A buffer is a weak acid with its conjugate base and it soaks up any acid you add.", ["what-ph-measures", "what-one-step-means", "what-a-buffer-contains", "how-a-buffer-responds"]],
  ["gibbs-free-energy", "If delta G is negative the reaction is spontaneous. It's made of enthalpy and entropy, and the temperature multiplies the entropy part. It doesn't tell you how fast it goes.", ["what-the-sign-tells-you", "the-two-ingredients", "why-temperature-matters", "what-it-leaves-out"]],
  ["limiting-reactants", "A mole is a number, like a dozen, 6.02 times 10 to the 23 particles. The limiting reactant is the one that runs out first, and whatever's left over is in excess so it can't make more product.", ["what-a-mole-is", "why-a-reaction-stops-early", "how-much-you-end-up-with"]],
  ["natural-selection", "There's random variation from mutations, and the ones with useful traits survive and have more babies, so they pass on those genes. Over many generations the trait gets more common in the population.", ["where-differences-come-from", "what-gets-passed-on", "who-leaves-more-descendants", "what-actually-changes"]],
  ["photosynthesis", "Plants take in carbon dioxide and water and use energy from sunlight to make glucose and oxygen. Most of the mass of a tree comes from the air.", ["what-goes-in-and-out", "what-the-light-is-for", "where-the-weight-comes-from"]],
  ["action-potential", "At rest the inside is negative. If it reaches the threshold, sodium channels open and sodium rushes in, then potassium flows out. It's all or nothing, so a stronger stimulus just makes it fire more often.", ["the-state-before-firing", "what-sets-it-off", "the-way-up", "the-way-back-down", "weak-versus-strong-signals"]],
  ["mitosis-vs-meiosis", "Mitosis makes two identical cells for growth and repair. Meiosis makes four sperm or egg cells with half the chromosomes, and crossing over mixes up the genes.", ["what-each-one-is-for", "how-many-cells-you-get", "what-happens-to-the-chromosome-count", "where-the-variety-comes-from"]],
  ["recursion", "A function that calls itself on a smaller version of the problem until it hits the base case. Each call waits on the stack, and then the answers get returned and combined.", ["what-makes-it-recursive", "when-it-stops", "what-each-call-must-do", "what-the-computer-keeps-track-of", "how-the-answer-gets-built"]],
  ["big-o", "It's how the number of steps grows as the input gets bigger. You ignore constants because for big inputs the biggest term dominates.", ["what-it-describes", "what-gets-thrown-away", "why-that-is-fair"]],
  ["backpropagation", "First you do a forward pass and get the loss. Then you use the chain rule layer by layer to find the gradient of the loss for every weight. Then you nudge each weight a little in the opposite direction.", ["what-happens-before-going-back", "what-it-is-computing", "the-rule-behind-it", "what-is-done-with-the-result"]],
  ["pointers", "A pointer stores the memory address of a variable. You dereference it to get the value. If it's null your program crashes.", ["what-a-pointer-holds", "getting-to-the-thing", "how-it-goes-wrong"]],
  ["pid-control", "You measure the output with a sensor, compare it with the target, and correct based on the error. If the gain is too high it overshoots and oscillates.", ["what-the-loop-does", "what-overdoing-it-looks-like"]],
  ["pid-control", "P: a bigger error means a harder push. I adds up past error to get rid of the steady offset. D looks at how fast the error is changing so it doesn't overshoot", ["what-p-does", "what-i-does", "what-d-does"]],
  ["stress-and-strain", "Stress is force divided by area and strain is how much it stretches as a fraction of the original length. The slope is Young's modulus, how stiff it is.", ["what-stress-is", "what-strain-is", "what-the-straight-part-means"]],
  ["beam-bending", "The top gets squashed and the bottom gets stretched, and in the middle there's a neutral axis with no stress. That's why I-beams put the material far from the middle, it makes them stiffer.", ["what-top-and-bottom-feel", "what-the-middle-feels", "why-the-shape-matters"]],
  ["complex-numbers", "i is the square root of minus one. A complex number has a real part and an imaginary part and you can plot it on a plane. Multiplying by i rotates it 90 degrees.", ["what-i-is", "the-two-parts", "where-they-live", "what-multiplying-does"]],
  ["taylor-series", "You approximate a function with a polynomial by matching all its derivatives at one point. It's good near the center and gets worse further away.", ["what-it-builds", "what-gets-matched", "moving-away-from-the-centre"]],
  ["dot-product", "You multiply the matching components and add them up, and you get one number. It tells you how much they point in the same direction. If they're perpendicular it's zero.", ["how-to-compute-it", "what-kind-of-answer", "what-it-measures", "arrows-at-right-angles"]],
];

const MISTAKEN: [string, string, string[]][] = [
  ["integrals", "an integral can never be negative because it's an area", ["whether-it-can-go-negative"]],
  ["chain-rule", "the derivative of sin(x^2) is cos(x^2)", ["differentiating-only-the-outside"]],
  ["limits", "the function keeps getting closer and closer but it never actually reaches the limit", ["reaching-the-limit"]],
  ["limits", "The limit is just what you get when you plug in the number", ["plugging-in"]],
  ["completing-the-square", "(x+3)^2 = x^2 + 9", ["squaring-a-sum"]],
  ["logarithms", "log(a+b) = log a + log b", ["the-log-of-a-sum"]],
  ["p-values", "The p-value is the probability that the null hypothesis is true", ["what-the-probability-is-about"]],
  ["p-values", "So I think the p-value is the chance that the results are due to chance", ["what-the-probability-is-about"]],
  ["bayes-theorem", "If the test is 99% accurate and you test positive then there's a 99% chance you've got it", ["reading-accuracy-as-the-answer"]],
  ["standard-error", "if you collect more data the standard deviation gets smaller", ["shrinking-the-deviation"]],
  ["central-limit-theorem", "when your sample is big enough the data becomes normal", ["what-becomes-normal"]],
  ["newtons-third-law", "The forces are equal and opposite so they cancel out", ["cancelling-out"]],
  ["newtons-third-law", "the truck hits the car harder because it's heavier. The truck pushes harder on the car than the car does", ["the-bigger-one-wins"]],
  ["torque", "torque is the same thing as force really", ["torque-versus-force"]],
  ["entropy", "Entropy is a measure of disorder", ["entropy-as-mess"]],
  ["time-dilation", "the astronaut would feel time slowing down", ["what-it-feels-like-on-board"]],
  ["time-dilation", "they'd feel like time is going slower", ["what-it-feels-like-on-board"]],
  ["electromagnetic-induction", "if a magnet is sitting inside a coil it makes a current", ["a-magnet-at-rest"]],
  ["electric-potential", "the voltage flows through the wire to the bulb", ["what-flows"]],
  ["chemical-equilibrium", "At equilibrium the reaction has stopped and there are equal amounts of reactants and products", ["equal-amounts", "has-it-stopped"]],
  ["ph-and-buffers", "a strong acid is a really concentrated acid", ["strength-versus-concentration"]],
  ["gibbs-free-energy", "spontaneous means it happens quickly", ["what-spontaneous-means"]],
  ["limiting-reactants", "the limiting reactant is the one you have the least grams of", ["comparing-grams"]],
  ["natural-selection", "giraffes grew long necks because they needed to reach the leaves", ["changing-on-purpose"]],
  ["photosynthesis", "plants get their food from the soil through their roots", ["what-the-soil-provides"]],
  ["action-potential", "a stronger stimulus makes a bigger spike", ["bigger-stimulus-bigger-spike"]],
  ["mitosis-vs-meiosis", "meiosis gives you identical cells", ["what-meiosis-produces"]],
  ["recursion", "once it reaches the base case the whole thing stops", ["what-the-base-case-ends"]],
  ["big-o", "big O tells you exactly how long the program takes in seconds. O(n) is always faster than O(n^2)", ["time-in-seconds", "which-one-is-always-faster"]],
  ["backpropagation", "backprop is just gradient descent", ["computing-versus-updating"]],
  ["pointers", "a pointer holds a copy of the value", ["holding-the-value"]],
  ["stress-and-strain", "a stiffer material is stronger", ["stiff-versus-strong"]],
  ["dot-product", "the dot product gives you a new vector", ["the-type-of-answer"]],
];

describe("coverage", () => {
  it.each(EXPLAINED)("%s: credits exactly what was said: %s", (slug, text, points) => {
    const c = coverage(topic(slug), text);
    expect(c.covered).toEqual(points);
    expect(c.misconceptions).toEqual([]);
    expect([...c.covered, ...c.missing].sort()).toEqual(topic(slug).keyPoints.map((k) => k.id).sort());
  });

  it.each(MISTAKEN)("%s: notices the misconception in: %s", (slug, text, ids) => expect(coverage(topic(slug), text).misconceptions).toEqual(ids));

  it.each([
    ["p-values", "It's not the probability that the null is true. A lot of people think the p-value is the probability that the null hypothesis is true, but that's wrong."],
    ["p-values", "The p-value isn't the probability that the null hypothesis is true."],
    ["natural-selection", "Giraffes didn't grow long necks because they needed to."],
    ["newtons-third-law", "The forces don't cancel out."],
    ["newtons-third-law", "Two forces only cancel if they're on the same object."],
    ["newtons-third-law", "It's a myth that the bigger object pushes harder."],
    ["chain-rule", "The derivative of sin(x^2) is cos(x^2) times 2x."],
    ["completing-the-square", "(x+3)^2 = x^2 + 6x + 9"],
    ["limits", "x gets close to 2 but never reaches it."],
    ["time-dilation", "The astronaut wouldn't feel time going slower."],
    ["entropy", "The total entropy of the universe can never go down."],
    ["electric-potential", "Voltage doesn't flow through the wire, charge does."],
  ])("%s: no false alarm on: %s", (slug, text) => expect(coverage(topic(slug), text).misconceptions).toEqual([]));

  it.each([
    ["derivatives", "The derivative is about functions. My teacher drew a graph and a line."],
    ["derivatives", "I don't know how fast it's changing at a point. Is it the slope of the tangent?"],
    ["derivatives", "It isn't the slope at a point."],
    ["recursion", "I have no idea what a base case is."],
    ["entropy", ""],
  ])("%s: credits nothing for: %s", (slug, text) => expect(coverage(topic(slug), text).covered).toEqual([]));

  it("lets a 'not' belong to one idea without cancelling the next", () => {
    expect(coverage(topic("eigenvectors"), "They're the vectors that don't change direction.").covered).toEqual(["what-is-special-about-the-direction"]);
  });

  it("reads written, typed and spoken maths alike", () => {
    for (const t of ["i^2 = -1", "i² is equal to -1", "$i^2=-1$", "i squared equals negative one", "i squared is minus one"])
      expect(coverage(topic("complex-numbers"), t).covered, t).toContain("what-i-is");
  });

  it("doesn't join ideas from opposite ends of a long ramble", () => {
    const filler = "and then we had lunch and talked about other stuff ".repeat(8);
    expect(coverage(topic("stress-and-strain"), `There was a force. ${filler} The area was big.`).covered).toEqual([]);
  });
});

describe("demo listener on library topics", () => {
  const persona = (p: Partial<Persona> = {}): Persona => ({ ...DEFAULT_PERSONA, ...p });
  const KID = { ageIndex: 6 };
  const TEEN = { ageIndex: 11 };
  const ADULT = { ageIndex: 12 };
  type Msg = { role: "user" | "assistant"; content: string };

  function reply(p: Persona, history: Msg[]) {
    const [header, ...rest] = offlineListenerText(p, history).split("\n");
    expect(rest).toHaveLength(1);
    const h = JSON.parse(header) as { u: number; j: string[]; g: string };
    return { ...h, q: rest[0] };
  }
  const user = (content: string): Msg => ({ role: "user", content });

  it("asks about a misconception before anything missing, in the listener's voice", () => {
    const t = topic("newtons-third-law");
    const m = t.misconceptions[0];
    const history = [user("The two forces are equal and opposite so they cancel out.")];
    for (const [who, voice] of [[KID, "kid"], [TEEN, "teen"], [ADULT, "adult"]] as const)
      expect(reply(persona({ topic: t.title, ...who }), history).q).toBe(m.ask[voice]);
    // Once asked, it moves on.
    const next = reply(persona({ topic: t.title, ...KID }), [...history, { role: "assistant", content: m.ask.kid }, user("Oh, hmm.")]);
    expect(t.keyPoints.map((k) => k.ask.kid)).toContain(next.q);
  });

  it("asks for the first missing point, even when only the conversation names the topic", () => {
    const t = topic("recursion");
    const r = reply(persona(TEEN), [user("Recursion is when a function calls itself.")]);
    expect(r.q).toBe(t.keyPoints[1].ask.teen);
    expect(r.g).toBe("Not covered yet: when it stops");
  });

  it("follows more as more is covered, reaches 95, then stretches", () => {
    const t = topic("recursion");
    const p = persona({ topic: "Recursion", ...ADULT });
    const history: Msg[] = [];
    const u: number[] = [];
    let last = { q: "", g: "" };
    for (const k of t.keyPoints) {
      history.push(user(k.point));
      const r = reply(p, history);
      u.push(r.u);
      last = r;
      history.push({ role: "assistant", content: r.q });
    }
    expect(u).toEqual([...u].sort((a, b) => a - b));
    expect(u[0]).toBeLessThan(50);
    expect(u.at(-1)).toBe(95);
    expect(last).toMatchObject({ q: STRETCH.recursion.adult, g: "" });
  });

  it("credits a short answer that leans on the question", () => {
    const k = topic("photosynthesis").keyPoints.find((x) => x.id === "where-the-weight-comes-from")!;
    const p = persona({ topic: "Photosynthesis", ...KID });
    const start: Msg[] = [user("It's how plants make food."), { role: "assistant", content: k.ask.kid }];
    const before = reply(p, start.slice(0, 1)).u;
    expect(reply(p, [...start, user("Mostly from the air.")]).u).toBeGreaterThan(before);
    expect(reply(p, [...start, user("Umm, no idea.")]).u).toBe(before);
    expect(reply(p, [...start, user("Not from the air.")]).u).toBe(before);
  });

  it("saying nothing useful doesn't raise understanding", () => {
    const p = persona({ topic: "Entropy", ...TEEN });
    const one = reply(p, [user("um it's a thing in physics")]);
    const two = reply(p, [user("um it's a thing in physics"), { role: "assistant", content: one.q }, user("idk really, it's just physics I guess")]);
    expect(two.u).toBe(one.u);
    expect(one.u).toBeLessThan(20);
  });

  it("never repeats a question, asks exactly one, and keeps the gap note short, for every topic, age and mode", () => {
    for (const t of TOPICS)
      for (const who of [KID, TEEN, ADULT])
        for (const mode of ["explain", "quiz"] as const) {
          const history: Msg[] = [];
          const seen = new Set<string>();
          for (let i = 0; i < 20; i++) {
            history.push(user(i % 5 === 4 ? t.keyPoints[i % t.keyPoints.length].point : "I guess it just works like that."));
            const r = reply(persona({ topic: t.title, mode, ...who }), history);
            expect(r.q.match(/\?/g)?.length, r.q).toBe(1);
            expect(r.q.length, r.q).toBeLessThanOrEqual(280);
            expect(seen.has(r.q), `${t.slug} repeated: ${r.q}`).toBe(false);
            expect(r.g.split(/\s+/).length, r.g).toBeLessThanOrEqual(10);
            expect(r.g).not.toMatch(/api key/i);
            seen.add(r.q);
            // The client may store the header with the question.
            history.push({ role: "assistant", content: i % 2 ? r.q : `{"u":1,"j":[],"g":""}\n${r.q}` });
          }
        }
  }, 60_000);

  it("quiz mode plays a wrong idea back, and notices when it's waved through", () => {
    const t = topic("p-values");
    const p = persona({ topic: "p-values", mode: "quiz", ...ADULT });
    const first = reply(p, [user("It's a number you get from a study.")]);
    expect(first.q).toBe("Let me play that back: the p-value is the probability that the null hypothesis is true. Have I got it right?");
    const history: Msg[] = [user("It's a number you get from a study."), { role: "assistant", content: first.q }];
    expect(reply(p, [...history, user("Yes, exactly!")]).q).toBe(t.misconceptions[0].ask.adult);
    expect(reply(p, [...history, user("No, you assume the null is true to work it out.")]).q).not.toBe(t.misconceptions[0].ask.adult);
  });
});

describe("demo listener off the library", () => {
  it("keeps finding new things to ask", () => {
    for (const ageIndex of [3, 7, 11, 12])
      for (const expertise of [0, 3, 5]) {
        const history: { role: string; content: string }[] = [];
        const seen = new Set<string>();
        for (let i = 0; i < 14; i++) {
          history.push({ role: "user", content: "Bread rises because yeast makes gas. The gas gets trapped in the dough." });
          const [header, q] = offlineListenerText({ ...DEFAULT_PERSONA, topic: "Baking bread", ageIndex, expertise }, history).split("\n");
          expect(q.match(/\?/g)?.length, q).toBe(1);
          expect(seen.has(q), q).toBe(false);
          expect(JSON.parse(header).g.split(/\s+/).length).toBeLessThanOrEqual(10);
          seen.add(q);
          history.push({ role: "assistant", content: q });
        }
      }
  });

  it("stays quick on pathological input", () => {
    for (const text of [" ".repeat(4000), "\n ".repeat(2000), "a".repeat(4000), "not ".repeat(1000), "\\frac{".repeat(700)]) {
      const history = Array.from({ length: 10 }, () => [{ role: "assistant", content: "Why?" }, { role: "user", content: text }]).flat();
      const start = performance.now();
      offlineListenerText({ ...DEFAULT_PERSONA, topic: "derivatives" }, history);
      expect(performance.now() - start).toBeLessThan(3000);
    }
  }, 30_000);

  it("doesn't quote uncertainty back as a claim", () => {
    const [, q] = offlineListenerText({ ...DEFAULT_PERSONA, topic: "Bread", ageIndex: 12 }, [{ role: "user", content: "I don't know why the bread rises." }]).split("\n");
    expect(q).not.toMatch(/don't know/);
  });
});
