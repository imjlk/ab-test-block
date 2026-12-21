import assert from 'node:assert/strict';
import type { Browser } from 'playwright';
import { BASE_URL, runWp } from './playwright-site';

// More than two viewports tall. The old 50%-of-element observer could never fire.
export async function testMeasurement( browser: Browser ) {
	const content =
		'<!-- wp:abtest-block/test {"blockInstanceId":"longblock07","experimentId":"long_section","winnerMode":"manual","manualWinner":"a","weights":{"a":50,"b":50}} -->' +
		'<!-- wp:abtest-block/variant --><div class="wp-block-abtest-block-variant" data-abtest-variant="a" data-variant-label="Variant A">' +
		'<!-- wp:html --><div style="height:2200px"><button class="abtest-cta" type="button">Choose this offer</button></div><!-- /wp:html -->' +
		'</div><!-- /wp:abtest-block/variant --><!-- wp:abtest-block/variant {"variantKey":"b"} --><div data-abtest-variant="b">B</div><!-- /wp:abtest-block/variant --><!-- /wp:abtest-block/test -->';
	const id = Number(
		runWp( [
			'post',
			'create',
			'--post_title=Tall content',
			'--post_status=publish',
			'--post_content=' + content,
			'--porcelain',
		] )
			.split( /\s+/ )
			.pop()
	);
	assert.ok( id > 0 );
	try {
		for ( const early of [ true, false ] ) {
			const page = await browser.newPage( {
				viewport: { width: 390, height: 844 },
			} );
			const sent: string[] = [];
			page.on( 'request', ( request ) => {
				if (
					request.method() === 'POST' &&
					decodeURIComponent( request.url() ).includes(
						'/abtest-block/v1/event'
					)
				) {
					sent.push( request.postDataJSON().eventType );
				}
			} );
			await page.addInitScript( () => {
				for ( const name of [ 'click', 'impression' ] ) {
					window.addEventListener( 'abtest:' + name, () => {
						const node = document.documentElement;
						node.dataset[ name ] = String(
							Number( node.dataset[ name ] ?? 0 ) + 1
						);
					} );
				}
			} );
			await page.goto( BASE_URL + '/?p=' + id, {
				waitUntil: 'domcontentloaded',
			} );
			const active = page.locator(
				'[data-abtest-ready="true"] [data-abtest-variant="a"]'
			);
			await active.waitFor();
			assert.ok( ( await active.boundingBox() )!.height > 1688 );
			const first = page.waitForResponse(
				( response ) =>
					response.request().method() === 'POST' &&
					decodeURIComponent( response.url() ).includes(
						'/abtest-block/v1/event'
					)
			);
			if ( early ) {
				await active.locator( 'button' ).dblclick();
				assert.equal(
					( await ( await first ).json() ).impressionIncluded,
					true
				);
			} else {
				await active.evaluate( ( node ) =>
					node.scrollIntoView( { block: 'center' } )
				);
				assert.equal(
					( await ( await first ).json() ).eventType,
					'impression'
				);
				await active.locator( 'button' ).dblclick();
			}
			await page
				.locator( 'html[data-click="1"][data-impression="1"]' )
				.waitFor( { state: 'attached', timeout: 8000 } );
			await page.waitForTimeout( 1250 );
			assert.deepEqual(
				sent,
				early ? [ 'click' ] : [ 'impression', 'click' ]
			);
			assert.equal(
				await page
					.locator( 'html[data-click="1"][data-impression="1"]' )
					.count(),
				1
			);
			await page.close();
		}
	} finally {
		runWp( [
			'eval',
			`global $wpdb; $wpdb->delete( ab_test_block_get_stats_table_name(), array( 'post_id' => ${ id } ) ); wp_delete_post( ${ id }, true );`,
		] );
	}
}
