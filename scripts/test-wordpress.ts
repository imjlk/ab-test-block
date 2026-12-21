import assert from 'node:assert/strict';
import { assertResponseMatchesSchema } from '@wp-typia/block-runtime/schema-test';
import { runWp } from './playwright-site';
import assign from '../src/api-schemas/assign-response.schema.json';
import experiments from '../src/api-schemas/runs-response.schema.json';
import event from '../src/api-schemas/record-event-response.schema.json';
import stats from '../src/api-schemas/stats-response.schema.json';
import reevaluate from '../src/api-schemas/reevaluate-response.schema.json';
import openApi from '../src/api-schemas/routes.openapi.json';

const file =
	process.env.AB_TEST_BLOCK_WP_TEST_FILE ??
	'wp-content/plugins/wptypia-ab-test-block/tests/wordpress.php';
const result = runWp( [ 'eval-file', file, 'contracts' ] );
const match = result.match( /ABTB_RESPONSES (\[.*\])/ );
assert.ok( match, 'Missing PHP response fixtures. ' + result.slice( -400 ) );
const schemas = { event, stats, reevaluate, assign, experiments };
const components = openApi.components.schemas;
const responses = JSON.parse( match[ 1 ] ) as {
	endpoint: keyof typeof schemas;
	data: unknown;
}[];
const seen = new Set< string >();
for ( const { endpoint, data } of responses ) {
	const schema = schemas[ endpoint ];
	assert.ok( schema );
	assertResponseMatchesSchema( schema, data );
	const component = components[ schema.title as keyof typeof components ];
	assert.ok( component );
	assertResponseMatchesSchema( component, data );
	seen.add( endpoint );
}
assert.deepEqual( seen, new Set( Object.keys( schemas ) ) );
process.stdout.write(
	`WordPress integration and ${ responses.length } REST response checks passed.\n`
);
