import axios from "axios";
import chalk from "chalk";
import type { Command } from "commander";
import { getConfigPath, setProfile } from "../config.js";
import { describeError, printFriendlyError } from "../ui/errors.js";
import { withSpinner } from "../ui/spinner.js";
import { canAnimate, color, symbols } from "../ui/style.js";

export interface AuthOptions {
	url: string;
	token: string;
	use?: boolean;
}

export async function handleAddProfile(
	profileName: string,
	opts: AuthOptions,
): Promise<void> {
	const url = opts.url.replace(/\/+$/, "");
	const token = opts.token.trim();
	const pretty = canAnimate();
	const headers = {
		"x-api-key": token,
		"Content-Type": "application/json",
	};

	if (!pretty) {
		console.log(
			chalk.blue(`Validating credentials for profile '${profileName}'...`),
		);
	}

	try {
		const userRes = await withSpinner(`Verifying credentials with ${url}`, () =>
			axios.get(`${url}/api/user.get`, { headers, timeout: 10000 }),
		);

		const userData = userRes.data;
		const organizationId = userData?.organizationId;
		const userEmail = userData?.user?.email;
		const role = userData?.role;

		let organizationName: string | undefined;
		if (organizationId) {
			try {
				const orgRes = await axios.get(`${url}/api/organization.one`, {
					headers,
					params: { organizationId },
					timeout: 10000,
				});
				organizationName = orgRes.data?.name;
			} catch {
				// The profile still works without the organization's display name.
			}
		}

		setProfile(
			profileName,
			{
				url,
				token,
				organizationId,
				organizationName,
				userEmail,
				role,
			},
			opts.use ?? true,
		);

		if (!pretty) {
			console.log(
				chalk.green(`Authenticated successfully for profile '${profileName}'.`),
			);
			if (organizationName || organizationId) {
				console.log(
					`  Organization: ${organizationName || "-"} (ID: ${organizationId || "-"})`,
				);
			}
			if (userEmail) console.log(`  User:         ${userEmail}`);
			if (role) console.log(`  Role:         ${role}`);
			return;
		}

		const who = userEmail ? ` as ${userEmail}${role ? ` (${role})` : ""}` : "";
		console.log(
			`${color.success(symbols.success)} ${color.strong("Authenticated")}${who}`,
		);
		console.log(color.muted(`  Profile      ${profileName}`));
		console.log(
			color.muted(
				`  Organization ${organizationName || "-"} (${organizationId || "-"})`,
			),
		);
		console.log(color.muted(`  Server       ${url}`));
		console.log(color.muted(`  Saved to     ${getConfigPath()}`));
	} catch (error: any) {
		if (!pretty) {
			const msg = error.response?.data?.message || error.message;
			console.error(chalk.red(`Authentication failed: ${msg}`));
			process.exit(1);
		}
		const friendly = describeError(error);
		printFriendlyError({
			...friendly,
			title: `Authentication failed: ${friendly.title}`,
			hints:
				friendly.status === 401
					? ["Check the API key. You can create one in the Dokploy dashboard."]
					: friendly.hints,
		});
		process.exit(1);
	}
}

export function registerAuthCommand(program: Command) {
	program
		.command("auth [name]")
		.description("Authenticate and configure a Dokploy profile")
		.option("-u, --url <url>", "Server URL (e.g., https://panel.dokploy.com)")
		.option("-t, --token <token>", "API key from your Dokploy dashboard")
		.option("--no-use", "Do not set as active profile")
		.action(
			async (
				name: string | undefined,
				opts: { url?: string; token?: string; use?: boolean },
			) => {
				if (!opts.url || !opts.token) {
					console.error(
						chalk.red(
							"Error: -u, --url and -t, --token are required.\nExample: dokploy auth default -u https://panel.dokploy.com -t <key>",
						),
					);
					process.exit(1);
				}
				await handleAddProfile(name || "default", {
					url: opts.url,
					token: opts.token,
					use: opts.use ?? true,
				});
			},
		);
}
