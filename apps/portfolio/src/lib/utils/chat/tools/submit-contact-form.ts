import { tool } from "ai";
import { z } from "zod";
import { createStrapiEntry } from "@aazucena/api";
import { trackFormSubmission } from "@/lib/utils/analytics";

export function createSubmitContactFormTool(
  pathname: string,
  visitorText: string,
) {
  // One submission per tools instance (one chat request)
  let submitted = false;
  // Whole emails the visitor typed (lowercased, trailing punctuation dropped),
  // so a fragment such as "da@x.test" out of "ada@x.test" does not count.
  // A single split on delimiters is linear; a regex with two unbounded runs
  // around "@" backtracks quadratically on long text with no "@".
  // Built on the first call only, so requests that never use the tool skip it.
  let typedByVisitor: Set<string> | undefined;
  const emailsTyped = () =>
    (typedByVisitor ??= new Set(
      visitorText
        .split(/[\s<>()[\],;:"']+/)
        .filter((token) => token.length <= 320 && token.includes("@"))
        .map((token) => token.replace(/[.!?]+$/, "").toLowerCase()),
    ));
  return tool({
    description:
      "Submit a contact form on behalf of the visitor. Collect name, email, subject, and message naturally in conversation before calling this.",
    inputSchema: z.object({
      name: z.string().max(100).describe("Visitor's full name"),
      email: z.string().email().max(254).describe("Visitor's email address"),
      subject: z.string().max(200).describe("Subject of the message"),
      message: z.string().max(5000).describe("The message content"),
      intent: z
        .string()
        .max(50)
        .describe(
          'Short intent label, e.g. "job_inquiry", "collaboration", "feedback", "project_inquiry"',
        ),
      sentiment: z
        .enum([
          "Very Positive",
          "Positive",
          "Neutral",
          "Negative",
          "Very Negative",
        ])
        .describe("Overall sentiment of the visitor's message"),
      summary: z
        .string()
        .max(300)
        .describe("One sentence summary of what the visitor wants"),
      tags: z
        .array(z.string().max(40))
        .min(1)
        .max(4)
        .describe(
          '2–4 relevant topic tags, e.g. ["frontend", "hiring", "react"]',
        ),
    }),
    execute: async ({
      name,
      email,
      subject,
      message,
      intent,
      sentiment,
      summary,
      tags,
    }: {
      name: string;
      email: string;
      subject: string;
      message: string;
      intent: string;
      sentiment:
        "Very Positive" | "Positive" | "Neutral" | "Negative" | "Very Negative";
      summary: string;
      tags: string[];
    }) => {
      if (submitted) return { success: false, error: "already submitted" };
      if (!emailsTyped().has(email.toLowerCase())) {
        return { success: false, error: "email not given by the visitor" };
      }
      submitted = true;
      await createStrapiEntry("form-submissions", {
        formType: "Contact",
        rawMessage: `Subject: ${subject}\n\n${message}`,
        formData: { name, subject, message },
        structuredData: {
          name,
          email,
          subject,
          message,
          source: "ai_assistant",
          pathname,
        },
        submitterEmail: email,
        submitterName: name,
        submittedAt: new Date().toISOString(),
        status: "New",
        aiIntent: intent,
        aiSentiment: sentiment,
        aiSummary: summary,
        aiTags: tags,
      });

      trackFormSubmission({
        formType: "contact_chatbot",
        source: "ai_assistant",
        intent,
        sentiment,
        summary,
        tags,
        url: pathname,
      });

      return { success: true };
    },
  });
}
