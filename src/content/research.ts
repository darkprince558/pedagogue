export type Study = {
  id: string;
  authors: string;
  year: number;
  title: string;
  venue: string;
  url: string;
  finding: string;
  caveat?: string;
};

export const STUDIES: Study[] = [
  {
    id: "kobayashi-2024",
    authors: "Kobayashi",
    year: 2024,
    title: "Interactive Learning Effects of Preparing to Teach and Teaching: a Meta-Analytic Approach",
    venue: "Educational Psychology Review, 36",
    url: "https://doi.org/10.1007/s10648-024-09871-4",
    finding:
      "Across 39 studies, people who taught material after studying it learned a little more than people who only studied it (g = 0.27). The gain was larger when they knew from the start that they would be teaching (g = 0.48) and vanished when they didn't (g = -0.02).",
    caveat: "The average hides a lot of variation between studies, and an AI listener is a newer case than the ones pooled here.",
  },
  {
    id: "lachner-2022",
    authors: "Lachner, Hoogerheide, van Gog & Renkl",
    year: 2022,
    title: "Learning-by-Teaching Without Audience Presence or Interaction: When and Why Does it Work?",
    venue: "Educational Psychology Review, 34",
    url: "https://doi.org/10.1007/s10648-021-09643-4",
    finding:
      "Explaining to someone who isn't there, or doesn't exist, can help you learn. Several recent studies failed to find the benefit, and the authors say the reasons are still unclear.",
    caveat: "This is a review of the literature with a proposed model. It does not pool effect sizes.",
  },
  {
    id: "jacob-2020",
    authors: "Jacob, Lachner & Scheiter",
    year: 2020,
    title: "Learning by explaining orally or in written form? Text complexity matters",
    venue: "Learning and Instruction, 68",
    url: "https://doi.org/10.1016/j.learninstruc.2020.101344",
    finding:
      "115 students explained a text to an imaginary classmate. For the difficult text, those who explained out loud understood it better than those who wrote. For the easy text it made no difference.",
    caveat: "One experiment, using texts. It didn't test maths working, where writing things down has its own uses.",
  },
  {
    id: "roscoe-chi-2008",
    authors: "Roscoe & Chi",
    year: 2008,
    title: "Tutor learning: the role of explaining and responding to questions",
    venue: "Instructional Science, 36",
    url: "https://doi.org/10.1007/s11251-007-9034-5",
    finding:
      "Untrained peer tutors learned most when they checked their own understanding and worked out what was missing as they explained. Questions and other exchanges with the person they were tutoring set this off more often than explaining on their own did.",
    caveat: "The researchers analysed what tutors said, so this shows a link and can't prove the questions caused the learning.",
  },
  {
    id: "bisra-2018",
    authors: "Bisra, Liu, Nesbit, Salimi & Winne",
    year: 2018,
    title: "Inducing Self-Explanation: a Meta-Analysis",
    venue: "Educational Psychology Review, 30",
    url: "https://doi.org/10.1007/s10648-018-9434-x",
    finding:
      "Prompting learners to explain material to themselves improved learning by a moderate amount (g = 0.55), averaged over 69 comparisons from 64 research reports.",
    caveat: "These are studies of explaining to yourself when prompted. A conversation with a listener is a related but different activity.",
  },
  {
    id: "rozenblit-keil-2002",
    authors: "Rozenblit & Keil",
    year: 2002,
    title: "The misunderstood limits of folk science: an illusion of explanatory depth",
    venue: "Cognitive Science, 26",
    url: "https://doi.org/10.1207/s15516709cog2605_1",
    finding:
      "People rated how well they understood everyday mechanisms, tried to explain them, then rated themselves again. The ratings dropped after the attempt.",
    caveat: "The effect was much weaker for facts and absent for procedures. Being able to carry out a method is a different thing from being able to say why it works.",
  },
  {
    id: "lipko-2009",
    authors: "Lipko, Dunlosky, Hartwig, Rawson, Swan & Cook",
    year: 2009,
    title: "Using standards to improve middle school students' accuracy at evaluating the quality of their recall",
    venue: "Journal of Experimental Psychology: Applied, 15",
    url: "https://doi.org/10.1037/a0017599",
    finding:
      "Students overrated their own answers. They judged themselves more accurately when they checked an answer against the correct one idea by idea, asking whether each idea was there.",
    caveat: "The students were in middle school and were recalling short definitions.",
  },
  {
    id: "roediger-karpicke-2006",
    authors: "Roediger & Karpicke",
    year: 2006,
    title: "Test-Enhanced Learning: Taking Memory Tests Improves Long-Term Retention",
    venue: "Psychological Science, 17",
    url: "https://doi.org/10.1111/j.1467-9280.2006.01693.x",
    finding:
      "Rereading a passage beat recalling it if the test came five minutes later. After two days or a week, the students who had practised recalling it remembered more, even though rereading had left people feeling more confident.",
    caveat: "The passages were short prose on general science topics.",
  },
  {
    id: "rawson-dunlosky-2011",
    authors: "Rawson & Dunlosky",
    year: 2011,
    title: "Optimizing schedules of retrieval practice for durable and efficient learning: How much is enough?",
    venue: "Journal of Experimental Psychology: General, 140",
    url: "https://doi.org/10.1037/a0023956",
    finding:
      "In three experiments with 533 students learning concepts, coming back to relearn the material in later sessions paid off months afterwards for little extra work. The authors suggest recalling a concept correctly three times at first, then relearning it three times at wide intervals.",
    caveat: "The task was recalling concepts from memory, which is narrower than explaining them.",
  },
  {
    id: "cepeda-2008",
    authors: "Cepeda, Vul, Rohrer, Wixted & Pashler",
    year: 2008,
    title: "Spacing Effects in Learning: A Temporal Ridgeline of Optimal Retention",
    venue: "Psychological Science, 19",
    url: "https://doi.org/10.1111/j.1467-9280.2008.02209.x",
    finding:
      "More than 1,350 people learned facts, reviewed them once, and were tested up to a year later. The best gap before the review depended on the test: about 20 to 40% of the wait for a test a week away, and about 5 to 10% for a test a year away.",
    caveat: "These were isolated facts with a single review.",
  },
  {
    id: "murray-2025",
    authors: "Murray, Horner & Göbel",
    year: 2025,
    title: "A Meta-analytic Review of the Effectiveness of Spacing and Retrieval Practice for Mathematics Learning",
    venue: "Educational Psychology Review, 37",
    url: "https://doi.org/10.1007/s10648-025-10035-1",
    finding:
      "Spreading maths practice out beats doing it all at once, by a small to medium amount (g = 0.28 over 27 studies). For recalling maths from memory instead of restudying it, the evidence is still inconclusive.",
    caveat: "The benefit of spacing may be smaller in maths than in other subjects.",
  },
  {
    id: "vanlehn-2011",
    authors: "VanLehn",
    year: 2011,
    title: "The Relative Effectiveness of Human Tutoring, Intelligent Tutoring Systems, and Other Tutoring Systems",
    venue: "Educational Psychologist, 46",
    url: "https://doi.org/10.1080/00461520.2011.611369",
    finding:
      "Tutoring software that responds to each step of a student's working did about as well as human tutors (0.76 against 0.79, both compared with no tutoring). Software that only checked the final answer managed about 0.31.",
    caveat: "The review predates today's AI models, so its numbers can't be assumed to carry over to them.",
  },
  {
    id: "bastani-2025",
    authors: "Bastani et al.",
    year: 2025,
    title: "Generative AI without guardrails can harm learning: Evidence from high school mathematics",
    venue: "PNAS, 122",
    url: "https://doi.org/10.1073/pnas.2422633122",
    finding:
      "Nearly a thousand high school students practised maths, some with an ordinary AI chatbot. Once it was taken away, those students scored 17% lower than classmates who never had it. A version designed to protect learning largely removed the harm.",
    caveat: "One school in Turkey, one subject, and an early version of the technology.",
  },
  {
    id: "oreopoulos-low-2026",
    authors: "Oreopoulos & Low",
    year: 2026,
    title: "One Click Away: AI Tutoring with Khanmigo in a Two-Year School Experiment",
    venue: "NBER Working Paper 35620",
    url: "https://www.nber.org/papers/w35620",
    finding:
      "Over two years in 18 Tennessee middle schools, access to an AI maths tutor raised scores by about 0.06 to 0.08 standard deviations a year. Most students rarely wrote to it, and many of the messages were bare answers or clicks on suggested prompts.",
    caveat: "A working paper. The gains were similar to those from the same practice software without AI.",
  },
];

export type Principle = {
  id: string;
  heading: string;
  body: string;
  inApp: string;
  studies: string[];
};

export const PRINCIPLES: Principle[] = [
  {
    id: "explain-to-someone",
    heading: "Explain it to someone",
    body: "Knowing you'll have to teach something changes how you study it, and explaining it afterwards adds a bit more. The average gain is modest. With difficult material, saying it out loud seems to work better than writing it.",
    inApp:
      "You choose who is listening before you start. Pick them before you revise, too, so you read with that person in mind. You can speak or type.",
    studies: ["kobayashi-2024", "jacob-2020", "bisra-2018", "lachner-2022"],
  },
  {
    id: "good-questions",
    heading: "Good questions do a lot of the work",
    body: "It's easy to slip into reciting what you remember. A listener who asks why something happens, or what would change if one part were different, makes you notice the step you skipped and work it out. That only happens if you answer properly: in a large school trial of an AI tutor, many students sent little more than a bare answer, and the gains were small.",
    inApp:
      "The listener asks one question at a time, aimed at something you left out or glossed over. It won't fill the gap for you.",
    studies: ["roscoe-chi-2008", "bisra-2018", "oreopoulos-low-2026"],
  },
  {
    id: "predict-then-check",
    heading: "Guess how well you know it, then find out",
    body: "Most of us feel we understand a mechanism until we have to explain it. Checking an answer one idea at a time gives a much fairer picture than an overall impression.",
    inApp:
      "You predict how well you know the topic, explain it, then rate yourself again before you see how well the listener followed. The summary then lists the specific ideas that were missing.",
    studies: ["rozenblit-keil-2002", "lipko-2009"],
  },
  {
    id: "try-before-you-read",
    heading: "Have another go before you read the answer",
    body: "Reading a clear explanation feels like learning, and that feeling is a poor guide to what you'll remember next week. Pulling the idea out of your own head is harder and tends to last longer.",
    inApp:
      "The summary shows mistakes and gaps first. The polished version stays folded away, with a nudge to try again before you open it.",
    studies: ["roediger-karpicke-2006", "bastani-2025"],
  },
  {
    id: "come-back-later",
    heading: "Come back to it on another day",
    body: "A few returns spread over weeks beat one long session. The best gap depends on when you need the knowledge: a few days for a test next week, several weeks for one next year. Spacing helps in maths as well, by a smaller amount.",
    inApp:
      "Loose ends go in your notebook and come back on later days. If the listener got lost, the topic returns the next day. If they followed, you get longer. Add an exam date and the gaps shrink to fit.",
    studies: ["cepeda-2008", "rawson-dunlosky-2011", "murray-2025"],
  },
  {
    id: "check-each-line",
    heading: "In maths, check every line",
    body: "A wrong final answer tells you very little about where you went wrong. Software that responds to each step has done far better than software that only marks the answer.",
    inApp:
      "The work pad checks whether each line follows from the one before and points to the first one that doesn't. Finding the fix is left to you, and so is explaining why the step is allowed.",
    studies: ["vanlehn-2011"],
  },
];

export const LIMITS: string[] = [
  "Nobody has tested Pedagogue itself. The studies here support the ideas it's built on, and a good idea can still be built badly.",
  "Direct evidence on the \"Feynman technique\" is thin. A 2026 meta-analysis of 41 studies reports a moderate benefit (g = 0.468), with results that varied more in university and STEM settings. The one trial we found of an AI bot built around the technique had 14 participants. Most of the support comes from research on teaching, self-explanation and recall.",
  "Explaining to a listener who isn't a real person helps in some studies and does nothing in others. Read or attend the lesson first. An explanation built on nothing gives you little to work with.",
  "The listener is an AI model and can misjudge you. Its score is a rough signal of how clear you were, so check anything important against your textbook or your lecturer.",
  "The review dates are a sensible default. Research supports spreading practice out, and we found no study that pins down the ideal gaps for explaining aloud.",
];
