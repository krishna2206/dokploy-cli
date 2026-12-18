import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const axiosMocks = vi.hoisted(() => ({
	create: vi.fn(),
	get: vi.fn(),
	post: vi.fn(),
}));

vi.mock("axios", async (importOriginal) => {
	const actual = await importOriginal<typeof import("axios")>();
	return {
		...actual,
		default: Object.assign(actual.default, { create: axiosMocks.create }),
	};
});

describe("REST API client with profiles", () => {
	const originalXdg = process.env.XDG_CONFIG_HOME;
	let tempDir: string;

	beforeEach(async () => {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dokploy-client-test-"));
		process.env.XDG_CONFIG_HOME = tempDir;

		axiosMocks.create.mockReturnValue({
			get: axiosMocks.get,
			post: axiosMocks.post,
		});

		const { setProfile } = await import("../src/config.js");
		setProfile("default", {
			url: "https://test.dokploy.com",
			token: "test-key",
			organizationName: "Test Org",
		});
		setProfile("tisndai", {
			url: "https://tisndai.dokploy.com",
			token: "tisndai-key",
			organizationName: "Tisndai Org",
		});
	});

	afterEach(async () => {
		const { setActiveProfile } = await import("../src/client.js");
		setActiveProfile(undefined);
		process.env.XDG_CONFIG_HOME = originalXdg;
		try {
			fs.rmSync(tempDir, { recursive: true, force: true });
		} catch {
			// ignore cleanup
		}
		vi.clearAllMocks();
	});

	it("creates client with active profile credentials", async () => {
		const { createClient } = await import("../src/client.js");
		createClient();

		expect(axiosMocks.create).toHaveBeenCalledWith({
			baseURL: "https://test.dokploy.com/api",
			headers: {
				"x-api-key": "test-key",
				"Content-Type": "application/json",
			},
		});
	});

	it("supports switching profile via setActiveProfile", async () => {
		const { createClient, setActiveProfile } = await import("../src/client.js");
		setActiveProfile("tisndai");
		createClient();

		expect(axiosMocks.create).toHaveBeenCalledWith({
			baseURL: "https://tisndai.dokploy.com/api",
			headers: {
				"x-api-key": "tisndai-key",
				"Content-Type": "application/json",
			},
		});
	});

	it("sends GET parameters to the REST endpoint", async () => {
		const responseData = { projectId: "project-1" };
		axiosMocks.get.mockResolvedValue({ data: responseData });

		const { apiGet } = await import("../src/client.js");
		const result = await apiGet("project.one", {
			projectId: "project with spaces",
		});

		expect(axiosMocks.get).toHaveBeenCalledWith("/project.one", {
			params: { projectId: "project with spaces" },
		});
		expect(result).toEqual(responseData);
	});

	it("sends POST data directly to the REST endpoint", async () => {
		const requestData = { name: "My Project" };
		const responseData = { projectId: "project-1", ...requestData };
		axiosMocks.post.mockResolvedValue({ data: responseData });

		const { apiPost } = await import("../src/client.js");
		const result = await apiPost("project.create", requestData);

		expect(axiosMocks.post).toHaveBeenCalledWith(
			"/project.create",
			requestData,
		);
		expect(result).toEqual(responseData);
	});
});

describe("getApiErrorMessage", () => {
	const makeAxiosError = async (data: unknown) => {
		const { AxiosError } = await import("axios");
		return new AxiosError(
			"Request failed with status code 400",
			"ERR_BAD_REQUEST",
			undefined,
			undefined,
			{
				data,
				status: 400,
				statusText: "Bad Request",
				headers: {},
				config: {} as never,
			},
		);
	};

	it("should show the server's validation message", async () => {
		const { getApiErrorMessage } = await import("../src/client.js");
		const error = await makeAxiosError({
			error: {
				json: {
					message: "[]",
					data: {
						zodError: {
							formErrors: [],
							fieldErrors: {
								password: [
									"Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number and a special character",
								],
							},
						},
					},
				},
			},
		});

		expect(getApiErrorMessage(error)).toBe(
			"Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number and a special character",
		);
	});

	it("should show the server's error message", async () => {
		const { getApiErrorMessage } = await import("../src/client.js");
		const error = await makeAxiosError({
			error: {
				json: {
					message: "Current password is incorrect",
					data: { zodError: null },
				},
			},
		});

		expect(getApiErrorMessage(error)).toBe("Current password is incorrect");
	});

	it("should not show a bare error code as the message", async () => {
		const { getApiErrorMessage } = await import("../src/client.js");
		const error = await makeAxiosError({
			error: {
				json: {
					message: "UNAUTHORIZED",
					data: { code: "UNAUTHORIZED", zodError: null },
				},
			},
		});

		expect(getApiErrorMessage(error)).toBe(
			"Request failed with status code 400",
		);
	});

	it("should read validation errors from a REST error body", async () => {
		const { getApiErrorMessage } = await import("../src/client.js");
		const error = await makeAxiosError({
			message: "Input validation failed",
			code: "BAD_REQUEST",
			data: {
				code: "BAD_REQUEST",
				httpStatus: 400,
				path: "project.one",
				zodError: {
					formErrors: [],
					fieldErrors: {
						projectId: ["Invalid input: expected string, received undefined"],
					},
				},
			},
		});

		expect(getApiErrorMessage(error)).toBe(
			"Invalid input: expected string, received undefined",
		);
	});

	it("should read the message from a REST error body", async () => {
		const { getApiErrorMessage } = await import("../src/client.js");
		const error = await makeAxiosError({
			message: "Project not found",
			code: "NOT_FOUND",
			data: { code: "NOT_FOUND", httpStatus: 404, zodError: null },
		});

		expect(getApiErrorMessage(error)).toBe("Project not found");
	});

	it("should fall back to the original message", async () => {
		const { getApiErrorMessage } = await import("../src/client.js");

		expect(getApiErrorMessage(await makeAxiosError("<html>"))).toBe(
			"Request failed with status code 400",
		);
		expect(getApiErrorMessage(new Error("Network Error"))).toBe(
			"Network Error",
		);
	});
});
