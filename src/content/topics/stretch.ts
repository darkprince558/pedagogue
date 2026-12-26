import { v } from "./build";
import type { Voices } from "./types";

const r = String.raw;

/** One harder question per topic, by slug, for when every key point has been made. */
export const STRETCH: Record<string, Voices> = {
  derivatives: v("If you do it again to the answer, what does the second one tell you?", r`Why is $e^x$ its own derivative?`, "If I took the derivative of the derivative, what would that describe?"),
  integrals: v("If you know how fast the bath fills, can you tell how full it is?", r`Why does $\int e^{-x^2}dx$ have no simple formula even though the area exists?`, "Why is undoing a derivative so much harder than taking one?"),
  "chain-rule": v("Could you work backwards and guess what was inside?", "How would you use the chain rule backwards to do an integral?", "How does this explain related rates, like a balloon's volume changing as its radius grows?"),
  limits: v("If you add a half, a quarter, an eighth and keep going, where do you end up?", r`What does $\sin(1/x)$ do as $x$ goes to 0?`, "How can infinitely many numbers add up to something finite?"),
  eigenvectors: v("If you spin a ball any way you like, is there always a line that stays put?", "What do the eigenvalues of a rotation in the plane look like?", "Why does every rotation in three dimensions have an axis?"),
  "completing-the-square": v("Could you do it with a circle too?", r`How would you use this to find the centre of the circle $x^2+y^2-6x+4y=3$?`, "Could the same trick find the centre of a circle from its messy equation?"),
  "complex-numbers": v("If you turn four times, where do you end up?", r`How does $e^{i\pi}=-1$ fit with multiplication being rotation?`, "If multiplying by i is a quarter turn, what is the square root of i?"),
  "taylor-series": v("Could you make a copy of a wave with only a few pieces?", r`How do you get $e^{i\theta}=\cos\theta+i\sin\theta$ from the series?`, "How would you decide how many terms are enough for four decimal places?"),
  "dot-product": v("Could you use it to tell if someone's walking toward you or away?", "How would you use it to split a force into along-the-slope and into-the-slope parts?", "How might a film recommender use this to compare two people's tastes?"),
  logarithms: v("How many times do you fold paper before it's as tall as a house?", r`Why is $e$ the 'natural' base?`, "How would logs tell you how long savings take to double at 3%?"),
  "p-values": v("If a hundred kids flip coins, will one of them look magic?", "If I run 20 tests at the 0.05 level and nothing's real, what should I expect?", "If a lab tries twenty outcomes and reports the one that worked, what does its p-value mean?"),
  "bayes-theorem": v("If the test beeps twice, are you more sure?", "What happens if you take a second independent test and it's positive too?", "If a second, independent test also comes back positive, how do I update again?"),
  "standard-error": v("If you want to be twice as sure, do you ask twice as many kids?", "Two error bars overlap. Does that prove there's no difference?", "If two groups' error bars overlap, can I conclude they're the same?"),
  "central-limit-theorem": v("If you add up lots of dice, why are middle numbers the easy ones?", "Why does adding independent things push toward a bell and not some other shape?", "Why do heights look bell-shaped while incomes don't?"),
  "newtons-third-law": v("If a fan sits on a boat and blows its own sail, does the boat go?", "A book sits on a table. Is the normal force the reaction to its weight?", "When a book rests on a table, are its weight and the table's push a third-law pair?"),
  "momentum-vs-energy": v("Why does landing on a mattress hurt less than landing on the floor?", "How does a Newton's cradle know to swing out exactly as many balls as you drop?", "Why do crumple zones save lives if the momentum change is the same either way?"),
  torque: v("Why do tightrope walkers carry a big long stick?", "Why does a bike get harder to tip over once it's moving?", "Why does a tightrope walker's long pole help?"),
  "electric-potential": v("Why does my hair stand up when I touch the zappy ball?", "Why is the whole surface of a conductor at one potential?", "Why are you safe inside a metal car during a lightning strike?"),
  "electromagnetic-induction": v("Why does a magnet fall slowly down a copper pipe?", "Why does a magnet drop slowly through a copper pipe that isn't even magnetic?", "Why do power lines use alternating current and transformers?"),
  entropy: v("If you watch a video backwards, how can you tell?", "The laws of motion work both ways in time. So where does time's arrow come from?", "If the laws for each particle run both ways, why does time have a direction?"),
  "time-dilation": v("If one twin flies off and comes back, who has more candles on the cake?", "If each twin sees the other's clock run slow, why is one actually younger at the end?", "If the situation is symmetric, why does the travelling twin come back younger?"),
  "chemical-equilibrium": v("Why does a fizzy drink go flat when you open it?", "Why does the Haber process use high pressure and only a moderately high temperature?", "How do ammonia plants juggle speed against yield?"),
  "ph-and-buffers": v("Why doesn't your blood turn sour when you run?", r`Why does a buffer work best when pH is near $\text{p}K_a$?`, "How does breathing help keep the blood's pH steady?"),
  "gibbs-free-energy": v("How does your body build big things if they don't want to be built?", "How do cells run reactions with a positive delta G?", "How can a living cell drive reactions that wouldn't go by themselves?"),
  "limiting-reactants": v("If you only got half your cookies, where might the rest have gone?", "Why is the actual yield nearly always below the theoretical one?", "Why might a factory deliberately use too much of one ingredient?"),
  "natural-selection": v("Why do peacocks have tails that make it hard to run away?", "How can natural selection explain an animal dying for its relatives?", "Why hasn't selection removed ageing?"),
  photosynthesis: v("If plants ate all the colors of light, what color would they be?", "Why do cacti open their pores at night and not in the day?", "Why do some crops, like maize, cope better with heat than wheat does?"),
  "action-potential": v("When the dentist makes your mouth numb, what got switched off?", "How does wrapping an axon in myelin make the signal faster?", "What is a local anaesthetic doing to these channels?"),
  "mitosis-vs-meiosis": v("Can two brothers who aren't twins ever come out the same?", "What goes wrong in meiosis to give someone an extra chromosome 21?", "Why does the risk of an extra chromosome rise with the mother's age?"),
  recursion: v("Can you use it to draw a tree with branches on branches?", "Why is the simple recursive Fibonacci so painfully slow?", "Could anything done this way also be done with an ordinary loop?"),
  "big-o": v("If your toys were in ABC order, could you find one quicker?", r`Why can't sorting by comparisons beat $n\log n$?`, "If memory matters as well as time, how would you compare two methods?"),
  backpropagation: v("If it practises only on one cat, will it know other cats?", "Why does swapping sigmoid for ReLU help deep networks train?", "Could a network get all its training examples right and still be useless?"),
  pointers: v("If each note says where the next note is, can you make a treasure hunt?", "Why is inserting into a linked list cheap but finding the 500th item slow?", "How would you use these to chain items together without storing them side by side?"),
  "pid-control": v("If the drone's eyes are slow, does it still balance?", "What is integral windup, and when does it bite?", "What happens to the accumulated part if the motor is already at full power?"),
  "stress-and-strain": v("Why does a tiny cut make the wrapper so easy to rip?", "Why does a small crack make a part fail far below its strength?", "Why can a part fail after a million small loads, each well below its strength?"),
  "beam-bending": v("Why are your bones hollow in the middle?", "Why do bike frames use tubes and not solid rods?", "Why does concrete need steel bars, and where in the beam would you put them?"),
};
