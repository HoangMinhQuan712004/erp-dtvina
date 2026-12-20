/** The serial numbers of a line are kept as one text, one number to a line, as the server reads them (`parseSerials`). */
export const serialList = (text: string | undefined): string[] =>
  [
    ...new Set(
      (text ?? '')
        .split(/[\n,;]+/u)
        .map((part) => part.trim())
        .filter(Boolean),
    ),
  ];
