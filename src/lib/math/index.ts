export type { Expr, Relation, RelOp } from "./ast";
export { type CheckOptions, checkWork, type LineCheck } from "./check";
export { mathify } from "./mathify";
export { parseMath, type ParsedMath, type ParseResult } from "./parse";
export { type MathSegment, segmentMath } from "./segment";
export { texToSpeech } from "./speech";
