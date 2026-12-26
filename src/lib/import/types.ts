/** One line or paragraph of an imported file. */
export type Line = { text: string; heading: boolean };

/** A problem with a file, worded for the person who dropped it. */
export class ReadError extends Error {}
