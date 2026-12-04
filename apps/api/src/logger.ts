import { type DestinationStream, type LevelWithSilent, type Logger, pino } from "pino";

export type { Logger };

export type CreateLoggerOptions = {
  level: LevelWithSilent;
  /** Where JSON lines go. Defaults to stdout. Tests pass a collecting stream. */
  destination?: DestinationStream;
};

/** Structured JSON logger. One JSON object per line, ready for CloudWatch. */
export const createLogger = ({ level, destination }: CreateLoggerOptions): Logger =>
  pino(
    {
      level,
      // No pid/hostname on every line: the container and log group already say where.
      base: null,
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
    },
    destination,
  );
