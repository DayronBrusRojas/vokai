import { z } from "zod";
import { AGENT_TASKS, REASONING_MODES } from "../policy.ts";

/** Profile references are opaque server identifiers, never URLs or paths. */
const ref = z
  .string()
  .regex(/^[a-z][a-z0-9-]{1,30}$/)
  .optional();
const target = { ref, provider: ref };

export const agentActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect"), ...target }),
  z.object({ action: z.literal("check"), ...target }),
  z.object({ action: z.literal("attach"), ...target }),
  z.object({ action: z.literal("primary"), ...target }),
  z.object({ action: z.literal("models"), ...target }),
  z.object({ action: z.literal("quota"), ...target }),
  z.object({
    action: z.literal("preference"),
    mode: z.enum(REASONING_MODES),
    ...target,
  }),
  z.object({
    action: z.literal("model"),
    model: z
      .string()
      .regex(/^[a-z0-9][a-z0-9.:-]{0,63}$/)
      .nullable(),
    ...target,
  }),
  z.object({
    action: z.literal("enabled"),
    enabled: z.boolean(),
    ...target,
  }),
  z.object({
    action: z.literal("rename"),
    name: z.string().trim().min(1).max(60),
    ...target,
  }),
  z.object({
    action: z.literal("order"),
    refs: z
      .array(z.string().regex(/^[a-z][a-z0-9-]{1,30}$/))
      .min(1)
      .max(20),
  }),
  z.object({
    action: z.literal("route"),
    task: z.enum(AGENT_TASKS),
    connection: z
      .string()
      .regex(/^[a-z][a-z0-9-]{1,30}$/)
      .nullable(),
    mode: z.enum(REASONING_MODES).nullable(),
  }),
  z.object({ action: z.literal("disconnect"), ...target }),
  z.object({ action: z.literal("cancel"), id: z.uuid(), ...target }),
  z.object({
    action: z.literal("confirm"),
    id: z.uuid(),
    code: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_/-]{8,512}$/),
    ...target,
  }),
]);
export type AgentAction = z.infer<typeof agentActionSchema>;
