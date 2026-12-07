import { defineRpc } from "@getluna/plugin";
import { z } from "zod";

export const museAccountStatusOutputSchema = z.object({
  cliInstalled: z.boolean(),
  state: z.enum(["connected", "loggedOut", "unavailable"]),
  hasApiKey: z.boolean(),
  diagnostic: z.string().optional(),
});

export type MuseAccountStatus = z.infer<typeof museAccountStatusOutputSchema>;

export const museLoginOutputSchema = z.object({
  ok: z.boolean(),
  state: z.enum(["connected", "loggedOut", "unavailable"]),
  authUrl: z.string().optional(),
  message: z.string().optional(),
});

export type MuseLoginResult = z.infer<typeof museLoginOutputSchema>;

export const museLogoutOutputSchema = z.object({
  ok: z.boolean(),
  message: z.string().optional(),
});

export type MuseLogoutResult = z.infer<typeof museLogoutOutputSchema>;

export const museAccountStatusRpc = defineRpc({
  name: "muse.account.status",
  input: z.object({}),
  output: museAccountStatusOutputSchema,
});

export const museLoginRpc = defineRpc({
  name: "muse.account.login",
  input: z.object({}),
  output: museLoginOutputSchema,
});

export const museLogoutRpc = defineRpc({
  name: "muse.account.logout",
  input: z.object({}),
  output: museLogoutOutputSchema,
});
