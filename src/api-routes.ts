// Shared by the editor client and the build-time OpenAPI generator.
export const routes = {
	runs: { method: 'GET', path: '/abtest-block/v1/experiments' },
	assign: { method: 'POST', path: '/abtest-block/v1/assign' },
	event: { method: 'POST', path: '/abtest-block/v1/event' },
	stats: { method: 'GET', path: '/abtest-block/v1/stats' },
	reevaluate: { method: 'POST', path: '/abtest-block/v1/reevaluate' },
} as const;
