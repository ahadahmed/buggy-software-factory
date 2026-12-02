import { z } from "zod";

// new URL() alone also accepts "http:example.com", so require the slashes.
const isWebUrl = (value: string) =>
  /^https?:\/\//i.test(value) && URL.canParse(value);

// The user-editable fields of a card.
export const cardSchema = z.object({
  company: z.string().trim().min(1, "Company is required"),
  role: z.string().trim().min(1, "Role is required"),
  link: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || isWebUrl(value),
      "Enter a valid http or https URL",
    ),
  notes: z.string(),
  followUpDate: z
    .string()
    .refine(
      (value) => value === "" || z.iso.date().safeParse(value).success,
      "Enter a valid date",
    )
    .default(""),
});

export type CardFields = z.infer<typeof cardSchema>;
