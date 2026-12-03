import { z } from 'zod';

const text = (max) => z.string().trim().max(max);
const tags = z.array(text(50)).max(30);
const branchAnswer = z.enum(['yes', 'no']);

export const commandSchema = z.object({
  name: text(120).min(1),
  command: z.string().trim().min(1).max(4000),
  description: text(1000),
  platform: text(80),
  tags
}).strict();

export const sessionSchema = z.object({
  article_id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  client_ref: text(200),
  problem: text(4000).optional(),
  branch_answer: branchAnswer.optional()
}).strict();

export const sessionUpdateSchema = z.object({
  client_ref: text(200),
  notes: text(4000),
  issue_resolved: z.boolean(),
  problem: text(4000),
  resolution: text(4000),
  branch_answer: branchAnswer,
  completed_steps: z.array(z.number().int().min(0).max(49)).max(50),
  expected_revision: z.number().int().nonnegative()
}).partial().strict();

export const diagnosticSchema = z.object({
  result: text(4000).min(1),
  notes: text(4000),
  issue_resolved: z.boolean(),
  expected_revision: z.number().int().nonnegative().optional()
}).strict();

export const settingsSchema = z.object({
  workspace_name: text(120).min(1)
}).strict();
