import {
	defineEndpointManifest,
	syncRestOpenApi,
	syncTypeSchemas,
} from '@wp-typia/block-runtime/metadata-core';
import { readFileSync } from 'node:fs';
import { routes } from '../src/api-routes';

const { version } = JSON.parse( readFileSync( 'package.json', 'utf8' ) ) as {
	version: string;
};

const editorAuth = {
	auth: 'authenticated',
	wordpressAuth: { mechanism: 'rest-nonce' },
} as const;

const manifest = defineEndpointManifest( {
	info: { title: 'WPTypia A/B Test Block', version },
	contracts: {
		'runs-request': { sourceTypeName: 'AbTestRunsRequest' },
		'runs-response': { sourceTypeName: 'AbTestRunsResponse' },
		'assign-request': { sourceTypeName: 'AbTestAssignRequest' },
		'assign-response': { sourceTypeName: 'AbTestAssignResponse' },
		'record-event-request': {
			sourceTypeName: 'AbTestBlockRecordEventRequest',
		},
		'record-event-response': {
			sourceTypeName: 'AbTestBlockRecordEventResponse',
		},
		'stats-request': { sourceTypeName: 'AbTestBlockStatsRequest' },
		'stats-response': { sourceTypeName: 'AbTestBlockStatsResponse' },
		'reevaluate-request': {
			sourceTypeName: 'AbTestBlockReevaluateRequest',
		},
		'reevaluate-response': {
			sourceTypeName: 'AbTestBlockReevaluateResponse',
		},
	},
	endpoints: [
		{
			...routes.runs,
			...editorAuth,
			operationId: 'listExperiments',
			queryContract: 'runs-request',
			responseContract: 'runs-response',
			tags: [ 'Reports' ],
		},
		{
			...routes.assign,
			operationId: 'assignVariant',
			bodyContract: 'assign-request',
			responseContract: 'assign-response',
			auth: 'public',
			tags: [ 'Delivery' ],
		},
		{
			...routes.event,
			operationId: 'recordEvent',
			bodyContract: 'record-event-request',
			responseContract: 'record-event-response',
			auth: 'public-write-protected',
			wordpressAuth: {
				mechanism: 'public-signed-token',
				publicTokenField: 'publicWriteToken',
			},
			tags: [ 'Tracking' ],
		},
		{
			...routes.stats,
			...editorAuth,
			operationId: 'fetchStats',
			queryContract: 'stats-request',
			responseContract: 'stats-response',
			tags: [ 'Reports' ],
		},
		{
			...routes.reevaluate,
			...editorAuth,
			operationId: 'reevaluateExperiment',
			bodyContract: 'reevaluate-request',
			responseContract: 'reevaluate-response',
			tags: [ 'Reports' ],
		},
	],
} );

async function main() {
	const options = { check: process.argv.includes( '--check' ) };
	const typesFile = 'src/api-types.ts';
	for ( const [ name, { sourceTypeName } ] of Object.entries(
		manifest.contracts
	) ) {
		await syncTypeSchemas(
			{
				jsonSchemaFile: `src/api-schemas/${ name }.schema.json`,
				openApiFile: `src/api-schemas/${ name }.openapi.json`,
				openApiInfo: {
					title: sourceTypeName,
					version: manifest.info!.version,
				},
				sourceTypeName,
				typesFile,
			},
			options
		);
	}
	await syncRestOpenApi(
		{
			manifest,
			typesFile,
			openApiFile: 'src/api-schemas/routes.openapi.json',
		},
		options
	);
}

main().catch( ( error ) => {
	process.stderr.write( String( error ) + '\n' );
	process.exitCode = 1;
} );
