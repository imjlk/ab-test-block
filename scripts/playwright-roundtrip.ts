import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { testMeasurement } from './playwright-measurement';
import { BASE_URL, runWp, loginToWpAdmin, openEditor } from './playwright-site';

declare global {
	interface Window {
		wp: any;
	}
}

async function main() {
	const browser = await chromium.launch();
	const page = await browser.newPage( {
		viewport: { width: 1440, height: 1024 },
	} );
	const errors: string[] = [];
	page.on( 'pageerror', ( error ) => errors.push( error.message ) );
	page.on( 'console', ( message ) => {
		if (
			/Block validation failed|Non-equal value keys|Maximum update depth/i.test(
				message.text()
			)
		) {
			errors.push( message.text() );
		}
	} );
	const post = Number(
		runWp( [
			'post',
			'create',
			'--post_title=Round trip',
			'--post_status=publish',
			'--porcelain',
		] )
			.split( /\s+/ )
			.pop()
	);
	assert.ok( post > 0 );
	try {
		await loginToWpAdmin( page );
		await openEditor( page, post );
		await page.waitForFunction(
			() =>
				window.wp.blocks.getBlockType( 'abtest-block/test' ) !==
				undefined
		);
		await page.evaluate( () => {
			const { data, blocks } = window.wp;
			data.dispatch( 'core/block-editor' ).insertBlock(
				blocks.createBlock( 'abtest-block/test' )
			);
		} );
		const frame = page.frameLocator( 'iframe[name="editor-canvas"]' );
		const sidebar = page.locator(
			'.interface-interface-skeleton__sidebar'
		);
		const label = sidebar.getByLabel( 'Experiment label' );
		const mixedLabel = '가'.repeat( 119 ) + '🎉';
		await label.fill( mixedLabel + 'x' );
		await label.press( 'Tab' );
		await sidebar.getByLabel( 'Variant count' ).selectOption( '3' );
		await frame
			.getByText( 'Quick-start templates', { exact: true } )
			.click();
		await frame
			.getByRole( 'button', { name: 'Pricing / offer framing' } )
			.click();
		await frame
			.locator( '.wp-block-abtest-block-variant.is-active li' )
			.first()
			.waitFor();
		const checks = sidebar.getByRole( 'button', {
			name: /Experiment checks/,
		} );
		await checks.click();
		await sidebar
			.getByText( /Check empty or sample links/ )
			.first()
			.waitFor();
		await checks.click();
		const weight = sidebar.getByLabel( /Weight A/ );
		await weight.fill( '60' );
		await weight.press( 'Tab' );
		await frame.getByRole( 'button', { name: /A 60%/ } ).waitFor();
		await frame.getByRole( 'button', { name: /^C / } ).click();
		await frame
			.getByText( 'Twelve new field guides, one annual pass' )
			.waitFor();
		await sidebar.getByLabel( 'Variant count' ).selectOption( '2' );
		await page.getByRole( 'button', { name: 'Keep C' } ).click();
		await sidebar.getByLabel( 'Winner mode' ).selectOption( 'manual' );
		await sidebar.getByLabel( 'Manual winner' ).selectOption( 'a' );
		await page.evaluate( () => {
			const { data } = window.wp;
			data.dispatch( 'core/block-editor' ).duplicateBlocks(
				data
					.select( 'core/block-editor' )
					.getBlocksByName( 'abtest-block/test' )
			);
		} );
		await page.waitForFunction( () => {
			const store = window.wp.data.select( 'core/block-editor' );
			const ids = store.getBlocksByName( 'abtest-block/test' );
			return (
				ids.length === 2 &&
				store.getBlockAttributes( ids[ 0 ] ).blockInstanceId !==
					store.getBlockAttributes( ids[ 1 ] ).blockInstanceId
			);
		} );
		await page.evaluate( async () => {
			const { data } = window.wp;
			const id = data
				.select( 'core/block-editor' )
				.getBlocksByName( 'abtest-block/test' )[ 1 ];
			data.dispatch( 'core/block-editor' ).updateBlockAttributes( id, {
				winnerMode: 'manual',
				manualWinner: 'b',
			} );
			await data.dispatch( 'core/editor' ).savePost();
		} );
		await openEditor( page, post );
		await frame.locator( '.wp-block-abtest-block-test' ).nth( 1 ).waitFor();
		const saved = await page.evaluate( () => {
			const store = window.wp.data.select( 'core/block-editor' );
			return store
				.getBlocksByName( 'abtest-block/test' )
				.map( ( id: string ) => {
					const block = store.getBlock( id );
					const valid = [
						id,
						...store.getClientIdsOfDescendants( [ id ] ),
					].every( ( item ) => store.getBlock( item ).isValid );
					return {
						...block.attributes,
						valid,
						children: block.innerBlocks.length,
					};
				} );
		} );
		const [ first, second ] = saved;
		assert.ok( first.valid && second.valid );
		assert.equal( first.experimentLabel, mixedLabel );
		assert.equal( second.experimentLabel, mixedLabel );
		assert.equal( first.children, 3 );
		assert.equal( first.weights.a, 60 );
		assert.equal(
			first.weights.a + first.weights.b + first.weights.c,
			100
		);
		assert.notEqual( first.experimentId, second.experimentId );
		assert.notEqual( first.blockInstanceId, second.blockInstanceId );
		assert.notEqual( first.previewQueryKey, second.previewQueryKey );
		const visitor = await browser.newPage( {
			viewport: { width: 1280, height: 950 },
		} );
		visitor.on( 'pageerror', ( error ) => errors.push( error.message ) );
		const ready = visitor.locator( '[data-abtest-ready="true"]' ).nth( 1 );
		const events: any[] = [];
		await visitor.addInitScript( () => {
			window.addEventListener( 'abtest:click', () => {
				const { dataset } = document.documentElement;
				dataset.reportedClicks = String(
					Number( dataset.reportedClicks ?? 0 ) + 1
				);
			} );
		} );
		const waitForEvent = async ( id: string, type: string ) => {
			const until = Date.now() + 10000;
			while ( Date.now() < until ) {
				if (
					events.some(
						( event ) =>
							event.blockInstanceId === id &&
							event.eventType === type
					)
				) {
					return;
				}
				await visitor.waitForTimeout( 100 );
			}
			throw new Error(
				`No ${ type } response for ${ id }. ${ JSON.stringify( {
					events,
					errors,
				} ) }`
			);
		};
		visitor.on( 'response', async ( response ) => {
			if (
				decodeURIComponent( response.url() ).includes(
					'/abtest-block/v1/event'
				)
			) {
				events.push( await response.json() );
			}
		} );
		const url = `${ BASE_URL }/?p=${ post }`;
		await visitor.goto(
			url +
				'&' +
				first.previewQueryKey +
				'=c&' +
				second.previewQueryKey +
				'=a'
		);
		const variants = visitor.locator( '[data-abtest-variant]' );
		await ready.waitFor();
		assert.deepEqual(
			await variants.evaluateAll( ( items ) =>
				items.map( ( item ) =>
					item.getAttribute( 'data-abtest-variant' )
				)
			),
			[ 'c', 'a' ]
		);
		await variants.first().locator( 'a' ).click();
		await visitor.waitForTimeout( 1300 );
		assert.equal( events.length, 0 );
		assert.equal(
			( await visitor.context().cookies() ).filter( ( cookie ) =>
				cookie.name.startsWith( 'abtest_' )
			).length,
			0
		);
		await visitor.goto( url );
		await ready.waitFor();
		assert.deepEqual(
			await variants.evaluateAll( ( items ) =>
				items.map( ( item ) =>
					item.getAttribute( 'data-abtest-variant' )
				)
			),
			[ 'a', 'b' ]
		);
		for ( const [ index, item ] of ( await variants.all() ).entries() ) {
			const id = saved[ index ].blockInstanceId;
			await item.scrollIntoViewIfNeeded();
			await waitForEvent( id, 'impression' );
			await item.locator( 'a' ).dblclick();
			await waitForEvent( id, 'click' );
		}
		await visitor.waitForLoadState( 'networkidle' );
		for ( const block of saved ) {
			const counted = events.filter(
				( item ) =>
					item.counted &&
					item.blockInstanceId === block.blockInstanceId
			);
			assert.deepEqual(
				counted.map( ( item ) => item.eventType ).sort(),
				[ 'click', 'impression' ],
				JSON.stringify( events )
			);
			assert.ok(
				counted.every(
					( item ) =>
						item.variant === block.manualWinner && ! item.stats
				)
			);
		}
		assert.equal(
			await visitor
				.locator( 'html' )
				.getAttribute( 'data-reported-clicks' ),
			'2'
		);

		// A malformed acknowledgement or a valid one for another experiment
		// must not generate analytics. Keep these clicks out of real counters.
		events.length = 0;
		await visitor.route(
			( target ) =>
				decodeURIComponent( target.href ).includes(
					'/abtest-block/v1/event'
				),
			async ( route ) => {
				const {
					postId,
					experimentId,
					blockInstanceId,
					variant,
					eventType,
				} = route.request().postDataJSON();
				const malformed = blockInstanceId === first.blockInstanceId;
				await route.fulfill( {
					json: {
						accepted: true,
						postId,
						blockInstanceId,
						variant,
						eventType,
						counted: malformed ? 'yes' : true,
						experimentId: malformed
							? experimentId
							: 'other_experiment',
					},
				} );
			}
		);
		await visitor.reload();
		await ready.waitFor();
		for ( const [ index, item ] of ( await variants.all() ).entries() ) {
			await item.locator( 'a' ).click();
			await waitForEvent( saved[ index ].blockInstanceId, 'click' );
		}
		await visitor.waitForLoadState( 'networkidle' );
		assert.equal(
			await visitor
				.locator( 'html' )
				.getAttribute( 'data-reported-clicks' ),
			null
		);

		await frame
			.getByRole( 'button', { name: 'View results' } )
			.first()
			.click();
		const table = frame
			.locator( '.wp-block-abtest-block-test__results' )
			.first();
		await table.getByText( '100.0%', { exact: true } ).waitFor();
		const trend = table.locator( '.wp-block-abtest-block-test__trend' );
		await trend.getByRole( 'button', { name: 'Clicks' } ).click();
		const slider = trend.getByRole( 'slider' );
		await slider.press( 'Home' );
		assert.equal( await slider.inputValue(), '0' );
		await slider.press( 'End' );
		assert.equal( await slider.inputValue(), '13' );
		await trend.getByText( 'Daily data', { exact: true } ).click();
		assert.equal( await trend.locator( 'tbody tr' ).count(), 14 );
		assert.equal(
			await trend
				.locator( 'tbody tr' )
				.last()
				.locator( 'td' )
				.first()
				.textContent(),
			'1'
		);
		await trend.getByText( 'Daily data', { exact: true } ).click();
		await sidebar
			.getByRole( 'button', { name: 'Preview', exact: true } )
			.click();
		const previewHref = await sidebar
			.getByRole( 'link', { name: 'Preview C' } )
			.getAttribute( 'href' );
		assert.equal(
			new URL( previewHref! ).searchParams.get( 'abtest' ),
			first.experimentId + ':c'
		);
		await sidebar.getByLabel( 'Winner mode' ).selectOption( 'automatic' );
		const reevaluation = page.waitForResponse( ( result ) =>
			decodeURIComponent( result.url() ).includes(
				'/abtest-block/v1/reevaluate'
			)
		);
		await sidebar.getByRole( 'button', { name: 'Reevaluate now' } ).click();
		const result = await reevaluation;
		assert.equal( result.status(), 200, await result.text() );
		assert.equal(
			( await result.json() ).reasonCode,
			'thresholds-not-met'
		);
		await testMeasurement( browser );
		assert.deepEqual( errors, [] );
		process.stdout.write(
			'Insertion, nested lists, A/B/C controls, duplication, reload, uncounted previews, separate clicks and impressions, and editor reports passed.\n'
		);
	} finally {
		await browser.close();
		runWp( [ 'post', 'delete', String( post ), '--force' ] );
	}
}
main().catch( ( error ) => {
	process.stderr.write( String( error.stack ) + '\n' );
	process.exitCode = 1;
} );
