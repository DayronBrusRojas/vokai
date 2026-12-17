import { z } from "zod";

const uuid = z.string().uuid();
export const chapterQuerySchema = z.coerce.number().int().min(0).max(499);
export const annotationIdSchema = uuid;
export const annotationSchema = z
  .object({
    id: uuid,
    chapter: z.number().int().min(0).max(499),
    startParagraph: z.number().int().min(0),
    startOffset: z.number().int().min(0),
    endParagraph: z.number().int().min(0),
    endOffset: z.number().int().min(0),
    kind: z.enum(["highlight", "underline", "strike", "note"]),
    color: z.enum(["gold", "rose", "sage", "blue"]),
    note: z.string().max(2000),
    drawing: z
      .array(
        z
          .array(
            z.tuple([
              z.number().int().min(0).max(400),
              z.number().int().min(0).max(200),
            ]),
          )
          .min(1)
          .max(5000),
      )
      .max(100)
      .refine((lines) => lines.reduce((n, line) => n + line.length, 0) <= 5000)
      .optional(),
  })
  .strict()
  .refine(
    (a) => a.kind !== "note" || Boolean(a.note.trim() || a.drawing?.length),
  )
  .refine(
    (a) =>
      a.endParagraph >= a.startParagraph &&
      (a.endParagraph !== a.startParagraph || a.endOffset > a.startOffset),
    "El rango de la anotación no es válido",
  );
