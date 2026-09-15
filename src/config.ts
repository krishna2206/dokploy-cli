import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

export interface ProfileConfig {
	url: string;
	token: string;
	organizationId?: string;
	organizationName?: string;
	userEmail?: string;
	role?: string;
}

export interface DokployConfigFile {
	currentProfile?: string;
	profiles: Record<string, ProfileConfig>;
}

let activeProfileOverride: string | undefined;

export function setActiveProfile(profileName?: string): void {
	activeProfileOverride =
		profileName && profileName.trim().length > 0
			? profileName.trim()
			: undefined;
}

export function getActiveProfileOverride(): string | undefined {
	return activeProfileOverride;
}

export function getConfigDir(): string {
	const xdg = process.env.XDG_CONFIG_HOME;
	if (xdg && xdg.trim().length > 0) {
		return path.join(xdg, "dokploy");
	}
	return path.join(os.homedir(), ".config", "dokploy");
}

export function getConfigPath(): string {
	return path.join(getConfigDir(), "config.json");
}

export function loadConfigFile(): DokployConfigFile {
	const filePath = getConfigPath();
	if (!fs.existsSync(filePath)) {
		return { profiles: {} };
	}

	try {
		const raw = fs.readFileSync(filePath, "utf8");
		const parsed = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") {
			return { profiles: {} };
		}
		return {
			currentProfile:
				typeof parsed.currentProfile === "string"
					? parsed.currentProfile
					: undefined,
			profiles:
				parsed.profiles && typeof parsed.profiles === "object"
					? parsed.profiles
					: {},
		};
	} catch {
		return { profiles: {} };
	}
}

export function saveConfigFile(config: DokployConfigFile): void {
	const dir = getConfigDir();
	if (!fs.existsSync(dir)) {
		fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
	}

	const filePath = getConfigPath();
	fs.writeFileSync(filePath, JSON.stringify(config, null, 2), {
		encoding: "utf8",
		mode: 0o600,
	});
	try {
		fs.chmodSync(filePath, 0o600);
	} catch {
		// Ignore on platforms where chmod is unsupported
	}
}

export function getProfile(profileName?: string): {
	name: string;
	profile: ProfileConfig;
} {
	const config = loadConfigFile();
	const available = Object.keys(config.profiles);

	if (available.length === 0) {
		throw new Error(
			"No profiles configured. Run 'dokploy auth add <name> --url <url> --token <token>' first.",
		);
	}

	const targetName =
		profileName ||
		activeProfileOverride ||
		config.currentProfile ||
		(available.length === 1 ? available[0] : undefined);

	if (!targetName) {
		throw new Error(
			`No active profile selected. Available profiles: ${available.join(", ")}. Run 'dokploy profile use <name>' or specify --profile <name>.`,
		);
	}

	const target = config.profiles[targetName];
	if (!target) {
		throw new Error(
			`Profile '${targetName}' not found. Available profiles: ${available.join(", ")}.`,
		);
	}

	if (!target.url || !target.token) {
		throw new Error(
			`Profile '${targetName}' is incomplete (missing url or token). Run 'dokploy auth add ${targetName} --url <url> --token <token>' to fix it.`,
		);
	}

	return { name: targetName, profile: target };
}

export function listProfiles(): {
	name: string;
	isCurrent: boolean;
	profile: ProfileConfig;
}[] {
	const config = loadConfigFile();
	const current = config.currentProfile;
	return Object.entries(config.profiles).map(([name, profile]) => ({
		name,
		isCurrent: name === current,
		profile,
	}));
}

export function setProfile(
	name: string,
	profile: ProfileConfig,
	makeCurrent = false,
): void {
	const config = loadConfigFile();
	const isFirst = Object.keys(config.profiles).length === 0;

	config.profiles[name] = {
		...profile,
		url: profile.url.replace(/\/+$/, ""),
	};

	if (makeCurrent || isFirst || !config.currentProfile) {
		config.currentProfile = name;
	}

	saveConfigFile(config);
}

export function setCurrentProfile(name: string): void {
	const config = loadConfigFile();
	if (!config.profiles[name]) {
		const available = Object.keys(config.profiles);
		throw new Error(
			`Profile '${name}' not found. Available: ${available.join(", ")}`,
		);
	}
	config.currentProfile = name;
	saveConfigFile(config);
}

export function removeProfile(name: string): void {
	const config = loadConfigFile();
	if (!config.profiles[name]) {
		throw new Error(`Profile '${name}' does not exist.`);
	}

	delete config.profiles[name];

	if (config.currentProfile === name) {
		const remaining = Object.keys(config.profiles);
		config.currentProfile = remaining.length > 0 ? remaining[0] : undefined;
	}

	saveConfigFile(config);
}
