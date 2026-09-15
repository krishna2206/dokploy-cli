import axios, { type AxiosInstance } from "axios";
import {
	getActiveProfileOverride,
	getProfile,
	type ProfileConfig,
	setActiveProfile,
	setProfile,
} from "./config.js";

export type AuthConfig = ProfileConfig;
export { getActiveProfileOverride, setActiveProfile };

export function readAuthConfig(profileName?: string): ProfileConfig {
	return getProfile(profileName).profile;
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

export async function apiPost(
	endpoint: string,
	data?: Record<string, unknown>,
	profileName?: string,
) {
	const client = createClient(profileName);
	const response = await client.post(`/${endpoint}`, data);
	return response.data;
}

export async function apiGet(
	endpoint: string,
	params?: Record<string, unknown>,
	profileName?: string,
) {
	const client = createClient(profileName);
	const response = await client.get(`/${endpoint}`, { params });
	return response.data;
}
