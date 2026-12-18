import axios, { type AxiosInstance } from "axios";
import {
	getActiveProfileOverride,
	getConfigPath,
	getProfile,
	type ProfileConfig,
	setActiveProfile,
	setProfile,
} from "./config.js";
import { setCurrentEndpoint, spinnerLabel } from "./ui/presenters.js";
import { withSpinner } from "./ui/spinner.js";

export type AuthConfig = ProfileConfig;
export { getActiveProfileOverride, getConfigPath, setActiveProfile };

export function readAuthConfig(profileName?: string): ProfileConfig {
	return getProfile(profileName).profile;
}

export function peekServerUrl(): string | null {
	try {
		return getProfile().profile.url;
	} catch {
		return null;
	}
}

export function saveAuthConfig(
	url: string,
	token: string,
	profileName = "default",
): void {
	setProfile(
		profileName,
		{
			url: url.replace(/\/+$/, ""),
			token,
		},
		true,
	);
}

function activityLabel(endpoint: string): string {
	setCurrentEndpoint(endpoint);
	const custom = spinnerLabel(endpoint);
	if (custom) return custom;
	const kebab = (s: string) =>
		s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
	const [group = "", ...rest] = endpoint.split(".");
	return `${kebab(group)} ${kebab(rest.join("."))}`.trim();
}

export function createClient(profileName?: string): AxiosInstance {
	const auth = readAuthConfig(profileName);
	return axios.create({
		baseURL: `${auth.url}/api`,
		headers: {
			"x-api-key": auth.token,
			"Content-Type": "application/json",
		},
	});
}

export function getApiErrorMessage(error: unknown): string {
	if (axios.isAxiosError(error)) {
		// The REST routes return the error as the body itself; the tRPC envelope nests it.
		const data = error.response?.data;
		const body = data?.error?.json ?? data;
		const zodError = body?.data?.zodError;
		const validationMessages: string[] = zodError
			? [
					...(zodError.formErrors ?? []),
					...Object.values<string[]>(zodError.fieldErrors ?? {}).flat(),
				]
			: [];
		if (validationMessages.length > 0) {
			return validationMessages.join("\n");
		}
		if (typeof body?.message === "string" && body.message !== body.data?.code) {
			return body.message;
		}
	}
	return error instanceof Error ? error.message : String(error);
}

export async function apiPost(
	endpoint: string,
	data?: Record<string, unknown>,
	profileName?: string,
) {
	const client = createClient(profileName);
	const response = await withSpinner(activityLabel(endpoint), () =>
		client.post(`/${endpoint}`, data),
	);
	return response.data;
}

export async function apiGet(
	endpoint: string,
	params?: Record<string, unknown>,
	profileName?: string,
) {
	const client = createClient(profileName);
	const response = await withSpinner(activityLabel(endpoint), () =>
		client.get(`/${endpoint}`, { params }),
	);
	return response.data;
}
