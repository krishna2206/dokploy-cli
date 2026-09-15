import axios from "axios";
import chalk from "chalk";
import type { Command } from "commander";
import { setProfile } from "../config.js";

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

	console.log(
		chalk.blue(`Validating credentials for profile '${profileName}'...`),
	);

	try {
		const userRes = await axios.get(`${url}/api/user.get`, {
			headers: {
				"x-api-key": token,
				"Content-Type": "application/json",
			},
			timeout: 10000,
		});

		const userData = userRes.data;
		const organizationId = userData?.organizationId;
		const userEmail = userData?.user?.email;
		const role = userData?.role;

		let organizationName: string | undefined;
		if (organizationId) {
			try {
				const orgRes = await axios.get(`${url}/api/organization.one`, {
					headers: {
						"x-api-key": token,
						"Content-Type": "application/json",
					},
					params: { organizationId },
					timeout: 10000,
				});
				organizationName = orgRes.data?.name;
			} catch {
				// Non-fatal if organization details cannot be fetched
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

		console.log(
			chalk.green(
				`Authenticated successfully for profile '${chalk.bold(profileName)}'.`,
			),
		);
		if (organizationName || organizationId) {
			console.log(
				`  Organization: ${chalk.cyan(organizationName || "-")} (ID: ${organizationId || "-"})`,
			);
		}
		if (userEmail) {
			console.log(`  User:         ${userEmail}`);
		}
		if (role) {
			console.log(`  Role:         ${role}`);
		}
	} catch (error: any) {
		const msg = error.response?.data?.message || error.message;
		console.error(chalk.red(`Authentication failed: ${msg}`));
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
				const profileName = name || "default";
				await handleAddProfile(profileName, {
					url: opts.url,
					token: opts.token,
					use: opts.use ?? true,
				});
			},
		);
}
