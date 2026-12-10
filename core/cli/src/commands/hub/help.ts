import type { Command } from "commander";

const resolutionHelp =
  "\nHub origin precedence: command origin/--hub, LUNA_HUB_URL, active stored login. No default Hub is built in.\nCredential precedence: --api-key, LUNA_HUB_API_KEY, then a stored login for the exact resolved origin.\n";

export function addHubResolutionHelp(command: Command): Command {
  return command.addHelpText("after", resolutionHelp);
}
