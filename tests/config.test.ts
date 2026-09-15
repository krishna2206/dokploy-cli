import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	getConfigPath,
	getProfile,
	listProfiles,
	loadConfigFile,
	removeProfile,
	saveConfigFile,
	setCurrentProfile,
	setProfile,
} from "../src/config.js";

describe("Configuration manager (XDG config)", () => {
	const originalXdg = process.env.XDG_CONFIG_HOME;
	let tempDir: string;

	beforeEach(() => {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dokploy-test-config-"));
		process.env.XDG_CONFIG_HOME = tempDir;
	});

	afterEach(() => {
		process.env.XDG_CONFIG_HOME = originalXdg;
		try {
			fs.rmSync(tempDir, { recursive: true, force: true });
		} catch {
			// ignore cleanup error
		}
	});

	it("resolves config path inside XDG_CONFIG_HOME/dokploy", () => {
		expect(getConfigPath()).toBe(path.join(tempDir, "dokploy", "config.json"));
	});

	it("saves and loads configuration file", () => {
		const testConfig = {
			currentProfile: "default",
			profiles: {
				default: {
					url: "https://panel.example.com",
					token: "key-123",
					organizationId: "org-1",
					organizationName: "Main Org",
				},
			},
		};

		saveConfigFile(testConfig);
		const loaded = loadConfigFile();
		expect(loaded).toEqual(testConfig);

		const stat = fs.statSync(getConfigPath());
		// On POSIX, file mode should be 0600 (read/write only by owner)
		if (process.platform !== "win32") {
			expect(stat.mode & 0o777).toBe(0o600);
		}
	});

	it("manages multiple profiles and switching active profile", () => {
		setProfile("prod", {
			url: "https://prod.dokploy.com",
			token: "token-prod",
			organizationName: "Production",
		});

		setProfile("staging", {
			url: "https://staging.dokploy.com",
			token: "token-staging",
			organizationName: "Staging",
		});

		// First profile becomes current by default
		expect(getProfile().name).toBe("prod");
		expect(getProfile().profile.token).toBe("token-prod");

		// Switch profile
		setCurrentProfile("staging");
		expect(getProfile().name).toBe("staging");
		expect(getProfile().profile.token).toBe("token-staging");

		// Fetch explicit profile
		expect(getProfile("prod").name).toBe("prod");

		// List profiles
		const list = listProfiles();
		expect(list.length).toBe(2);
		expect(list.find((p) => p.name === "staging")?.isCurrent).toBe(true);
		expect(list.find((p) => p.name === "prod")?.isCurrent).toBe(false);

		// Remove profile
		removeProfile("staging");
		expect(listProfiles().length).toBe(1);
		expect(getProfile().name).toBe("prod");
	});

	it("throws helpful error when no profiles are configured", () => {
		expect(() => getProfile()).toThrow(/No profiles configured/);
	});

	it("throws helpful error when requested profile does not exist", () => {
		setProfile("prod", {
			url: "https://prod.dokploy.com",
			token: "token-prod",
		});

		expect(() => getProfile("non-existent")).toThrow(
			/Profile 'non-existent' not found/,
		);
	});
});
