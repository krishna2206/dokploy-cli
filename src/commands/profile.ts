import chalk from "chalk";
import type { Command } from "commander";
import { apiGet } from "../client.js";
import {
	getProfile,
	listProfiles,
	removeProfile,
	setCurrentProfile,
} from "../config.js";
import { handleAddProfile } from "./auth.js";

function maskToken(token: string): string {
	if (!token || token.length <= 10) return "********";
	return `${token.slice(0, 4)}...${token.slice(-4)}`;
}

export function registerProfileCommands(program: Command) {
	const profileCmd = program
		.command("profile")
		.description("Manage authentication profiles and organizations");

	profileCmd
		.command("add <name>")
		.description("Add and authenticate a new profile")
		.requiredOption(
			"-u, --url <url>",
			"Server URL (e.g., https://panel.dokploy.com)",
		)
		.requiredOption(
			"-t, --token <token>",
			"API key from your Dokploy dashboard",
		)
		.option("--no-use", "Do not set as active profile")
		.action(
			async (
				name: string,
				opts: { url: string; token: string; use?: boolean },
			) => {
				await handleAddProfile(name, {
					url: opts.url,
					token: opts.token,
					use: opts.use ?? true,
				});
			},
		);

	profileCmd
		.command("list")
		.alias("ls")
		.description("List configured profiles")
		.option("--json", "Output raw JSON")
		.action((opts: { json?: boolean }) => {
			const profiles = listProfiles();

			if (opts.json) {
				const sanitized = profiles.map(({ name, isCurrent, profile }) => ({
					name,
					isCurrent,
					url: profile.url,
					token: maskToken(profile.token),
					organizationId: profile.organizationId,
					organizationName: profile.organizationName,
					userEmail: profile.userEmail,
					role: profile.role,
				}));
				console.log(JSON.stringify(sanitized, null, 2));
				return;
			}

			if (profiles.length === 0) {
				console.log(
					chalk.yellow(
						"No profiles configured. Use 'dokploy auth add <name> --url <url> --token <token>' to add one.",
					),
				);
				return;
			}

			console.log(
				chalk.bold(
					`${"ACTIVE".padEnd(8)}${"NAME".padEnd(16)}${"ORGANIZATION".padEnd(20)}${"ROLE".padEnd(10)}${"USER".padEnd(30)}URL`,
				),
			);

			for (const { name, isCurrent, profile } of profiles) {
				const active = isCurrent ? chalk.green("*") : " ";
				const pName = isCurrent ? chalk.green.bold(name) : name;
				const org = profile.organizationName || profile.organizationId || "-";
				const role = profile.role || "-";
				const user = profile.userEmail || "-";
				console.log(
					`${active.padEnd(8)}${pName.padEnd(16)}${org.padEnd(20)}${role.padEnd(10)}${user.padEnd(30)}${profile.url}`,
				);
			}
		});

	profileCmd
		.command("use <name>")
		.description("Switch active profile")
		.action((name: string) => {
			try {
				setCurrentProfile(name);
				console.log(chalk.green(`Switched active profile to '${name}'.`));
			} catch (err: any) {
				console.error(chalk.red(err.message));
				process.exit(1);
			}
		});

	profileCmd
		.command("remove <name>")
		.alias("rm")
		.description("Remove a profile")
		.action((name: string) => {
			try {
				removeProfile(name);
				console.log(chalk.green(`Profile '${name}' removed.`));
			} catch (err: any) {
				console.error(chalk.red(err.message));
				process.exit(1);
			}
		});

	profileCmd
		.command("show [name]")
		.description("Show profile details")
		.option("--json", "Output raw JSON")
		.action((name: string | undefined, opts: { json?: boolean }) => {
			try {
				const { name: resolvedName, profile } = getProfile(name);
				if (opts.json) {
					console.log(
						JSON.stringify(
							{
								name: resolvedName,
								url: profile.url,
								token: maskToken(profile.token),
								organizationId: profile.organizationId,
								organizationName: profile.organizationName,
								userEmail: profile.userEmail,
								role: profile.role,
							},
							null,
							2,
						),
					);
					return;
				}

				console.log(chalk.bold(`Profile: ${resolvedName}`));
				console.log(`  URL:          ${profile.url}`);
				console.log(`  Token:        ${maskToken(profile.token)}`);
				console.log(
					`  Organization: ${profile.organizationName || "-"} (${profile.organizationId || "-"})`,
				);
				console.log(`  User:         ${profile.userEmail || "-"}`);
				console.log(`  Role:         ${profile.role || "-"}`);
			} catch (err: any) {
				console.error(chalk.red(err.message));
				process.exit(1);
			}
		});

	program
		.command("whoami")
		.description(
			"Display currently active user and organization from the server",
		)
		.option("--json", "Output raw JSON")
		.action(async (opts: { json?: boolean }) => {
			try {
				const { name: currentProfileName, profile } = getProfile();
				const memberData = (await apiGet("user.get")) as any;

				let orgName = profile.organizationName;
				if (memberData?.organizationId) {
					try {
						const orgData = (await apiGet("organization.one", {
							organizationId: memberData.organizationId,
						})) as any;
						if (orgData?.name) {
							orgName = orgData.name;
						}
					} catch {
						// Optional enrichment
					}
				}

				const result = {
					profile: currentProfileName,
					url: profile.url,
					user: {
						id: memberData?.userId || memberData?.user?.id,
						email: memberData?.user?.email,
						firstName: memberData?.user?.firstName,
						lastName: memberData?.user?.lastName,
					},
					organization: {
						id: memberData?.organizationId,
						name: orgName || memberData?.organizationId,
					},
					role: memberData?.role,
				};

				if (opts.json) {
					console.log(JSON.stringify(result, null, 2));
					return;
				}

				console.log(chalk.bold("Active Dokploy Session:"));
				console.log(`  Profile:      ${chalk.green(currentProfileName)}`);
				console.log(`  Server:       ${profile.url}`);
				console.log(
					`  Organization: ${chalk.cyan(result.organization.name || "-")} (ID: ${result.organization.id || "-"})`,
				);
				console.log(
					`  User:         ${result.user.email || "-"} (ID: ${result.user.id || "-"})`,
				);
				console.log(`  Role:         ${chalk.yellow(result.role || "-")}`);
			} catch (err: any) {
				console.error(chalk.red(`Failed to verify session: ${err.message}`));
				process.exit(1);
			}
		});
}
