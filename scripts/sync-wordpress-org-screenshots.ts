import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium, type Browser } from 'playwright';
import { buildCanonicalExperimentMarkup } from './canonical-demo';
import { BASE_URL, loginToWpAdmin, openEditor, runWp } from './playwright-site';
import { catalogPath, locales } from './locales';

async function capture(
	browser: Browser,
	locale: ( typeof locales )[ number ]
) {
	const { title, rtl, suffix, code } = locale;
	const catalog = suffix
		? JSON.parse( fs.readFileSync( catalogPath( code ), 'utf8' ) )
				.locale_data.messages
		: {};
	const t = ( id: string ): string => ( suffix ? catalog[ id ][ 0 ] : id );
	const output = process.env.AB_TEST_BLOCK_SCREENSHOT_DIR ?? '.wordpress-org';
	fs.mkdirSync( output, { recursive: true } );
	const file = ( step: number ) =>
		output + '/screenshot-' + step + suffix + '.png';
	runWp( [ 'option', 'update', 'WPLANG', suffix ? code : '' ] );
	const metadata = JSON.parse(
		runWp( [
			'eval',
			`
		$block = WP_Block_Type_Registry::get_instance()->get_registered( 'abtest-block/test' );
		echo wp_json_encode( [ get_locale(), $block->title, $block->example['attributes']['experimentLabel'], $block->example['innerBlocks'][0]['innerBlocks'][0]['attributes']['content'] ] );`,
		] )
			.split( '\n' )
			.pop()!
	);
	assert.equal( metadata[ 0 ], code );
	assert.equal( metadata[ 3 ], t( 'What’s for dinner this week?' ) );
	let markup = buildCanonicalExperimentMarkup( {
		blockInstanceId: 'letterdemo01',
		experimentId: 'newsletter_cta',
		experimentLabel: metadata[ 2 ],
		previewQueryKey: 'ab_newsletter',
		winnerMode: 'automatic',
		goalKey: 'newsletter',
	} );
	for ( const text of [
		'What’s for dinner this week?',
		'Every Sunday, get one seasonal recipe and a short shopping list in your inbox.',
		'Subscribe free',
		'Send me the recipes',
	] ) {
		markup = markup.replaceAll( text, () => t( text ) );
	}
	const id = Number(
		runWp( [
			'post',
			'create',
			'--post_title=' + title,
			'--post_type=page',
			'--post_status=publish',
			'--comment_status=closed',
			'--porcelain',
			'--post_content=' + markup,
		] )
			.split( /\s+/ )
			.pop()
	);
	assert.ok( id > 0 );
	const page = await browser.newPage( {
		viewport: { width: 1360, height: 900 },
		deviceScaleFactor: 1,
	} );
	const errors: string[] = [];
	page.setDefaultTimeout( 30000 );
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
	const front = await browser.newPage( {
		viewport: { width: 1080, height: 760 },
	} );
	try {
		// Sample events belong only to this disposable page. Delete them even on a failed assertion.
		runWp( [
			'eval',
			`
			global $wpdb;
			$sample = array(
				'a' => array( 0, 1, 1, 2, 1, 0, 1, 1, 2, 1, 1, 1, 1, 2 ),
				'b' => array( 1, 1, 2, 1, 2, 2, 1, 2, 1, 2, 2, 3, 2, 2 ),
			);
			$now = time();
			foreach ( $sample as $key => $values ) {
				foreach ( $values as $day => $clicks ) {
					$stamp = $now - ( 13 - $day ) * DAY_IN_SECONDS;
					foreach ( array( 'impression' => $day < 2 ? 17 : 18, 'click' => $clicks, 'conversion' => ( $clicks && $day % 2 ) ? 1 : 0 ) as $type => $count ) {
						$wpdb->insert( ab_test_block_get_stats_table_name(), array(
							'post_id' => ${ id }, 'block_instance_id' => 'letterdemo01', 'experiment_id' => 'newsletter_cta',
							'variant_key' => $key, 'event_type' => $type, 'event_count' => $count,
							'event_date' => gmdate( 'Y-m-d', $stamp ), 'created_at' => gmdate( 'Y-m-d H:i:s', $stamp ),
							'updated_at' => gmdate( 'Y-m-d H:i:s', $stamp ),
						) );
					}
				}
			}
			$config = ab_test_block_get_post_experiment_attributes( ${ id }, 'newsletter_cta', 'letterdemo01' );
			$config['postId'] = ${ id };
			ab_test_block_refresh_winner( $config );
		`,
		] );
		await loginToWpAdmin( page );
		await openEditor( page, id );
		const frame = page.frameLocator( 'iframe[name="editor-canvas"]' );
		const sidebar = page.locator(
			'.interface-interface-skeleton__sidebar'
		);
		await frame.getByText( t( 'Subscribe free' ) ).waitFor();
		if ( await page.getByRole( 'dialog' ).first().isVisible() ) {
			await page.keyboard.press( 'Escape' );
		}
		const client = await page.evaluate(
			( messages ) => {
				const { blocks, i18n, data } = window.wp;
				data.dispatch( 'core/preferences' ).set(
					'core/edit-post',
					'fullscreenMode',
					true
				);
				data.dispatch( 'core/preferences' ).set(
					'core',
					'fixedToolbar',
					true
				);
				const block = blocks.getBlockType( 'abtest-block/test' );
				const loaded = i18n.getLocaleData( 'wptypia-ab-test-block' );
				return {
					title: block.title,
					lang: document.documentElement.lang,
					rtl: document.documentElement.dir === 'rtl',
					missing: Object.entries( messages )
						.filter(
							( [ key, values ] ) =>
								key &&
								values.some(
									( value, index ) =>
										loaded[ key ]?.[ index ] !== value
								)
						)
						.map( ( [ key ] ) => key ),
				};
			},
			catalog as Record< string, string[] >
		);
		assert.equal( client.title, metadata[ 1 ] );
		assert.equal( client.rtl, rtl );
		assert.deepEqual( client.missing, [] );
		const selectParent = async () =>
			page.evaluate( () => {
				const { data } = window.wp;
				data.dispatch( 'core/block-editor' ).selectBlock(
					data
						.select( 'core/block-editor' )
						.getBlocksByName( 'abtest-block/test' )[ 0 ]
				);
			} );
		const captureStep = async ( step: number ) => {
			await page.mouse.move( 12, 115 );
			await page.evaluate( () => document.fonts.ready );
			await page.waitForTimeout( 460 );
			assert.equal( await page.getByRole( 'dialog' ).count(), 0 );
			assert.ok(
				await frame
					.locator( '.wp-block-abtest-block-test__header' )
					.evaluate( ( el ) => el.scrollWidth <= el.clientWidth + 1 )
			);
			const bar = await page.locator( '#wpadminbar' ).boundingBox();
			const top = Math.max(
				0,
				Math.ceil( ( bar?.y ?? 0 ) + ( bar?.height ?? 0 ) )
			);
			await page.screenshot( {
				path: file( step ),
				clip: { x: 0, y: top, width: 1360, height: 900 - top },
				animations: 'disabled',
			} );
		};
		await selectParent();
		await sidebar
			.getByLabel(
				t( 'Weight %s (%%)' ).replace( '%s', 'A' ).replace( '%%', '%' )
			)
			.first()
			.waitFor();
		const positions = await sidebar
			.locator( '.wp-block-abtest-block-test__weights input' )
			.evaluateAll( ( inputs ) =>
				inputs.map( ( input ) => input.getBoundingClientRect().y )
			);
		assert.ok(
			positions.length === 2 &&
				Math.abs( positions[ 0 ] - positions[ 1 ] ) < 2,
			'Unaligned weight fields: ' + positions
		);
		await captureStep( 1 );
		await frame
			.locator( '.wp-block-abtest-block-test__switcher button' )
			.nth( 1 )
			.click();
		await frame.getByText( t( 'Send me the recipes' ) ).click();
		await page
			.getByRole( 'button', { name: t( 'Remove primary CTA' ) } )
			.first()
			.waitFor();
		await captureStep( 2 );
		await selectParent();
		await frame
			.getByRole( 'button', { name: t( 'View results' ) } )
			.click();
		const results = frame.locator( '.wp-block-abtest-block-test__results' );
		const rate = await page.evaluate( () =>
			( 0.096 ).toLocaleString( document.documentElement.lang, {
				style: 'percent',
				minimumFractionDigits: 1,
				maximumFractionDigits: 1,
			} )
		);
		await results
			.locator( 'tbody' )
			.first()
			.getByText( rate, { exact: true } )
			.waitFor();
		await results
			.getByText( t( 'Daily results (UTC)' ), { exact: true } )
			.waitFor();
		assert.equal(
			await results.locator( '.abtb-timeline path' ).count(),
			2
		);
		assert.ok(
			await results.evaluate(
				( el ) => el.scrollWidth <= el.clientWidth + 1
			)
		);
		for ( const name of [ 'General', 'Traffic Allocation' ] ) {
			await sidebar
				.getByRole( 'button', { name: t( name ), exact: true } )
				.click();
		}
		const mode = sidebar.getByLabel( t( 'Winner mode' ), { exact: true } );
		assert.equal( await mode.inputValue(), 'automatic' );
		await results
			.getByText( t( 'CTR intervals overlap. Keep testing.' ), {
				exact: true,
			} )
			.first()
			.waitFor();
		await results.evaluate( ( el ) =>
			el.scrollIntoView( { block: 'center' } )
		);
		await captureStep( 3 );
		await front.goto( BASE_URL + '/?page_id=' + id + '&ab_newsletter=b' );
		const cta = front.getByText( t( 'Send me the recipes' ) );
		await cta.waitFor();
		await front.evaluate( () => document.fonts.ready );
		const y = Math.max(
			0,
			Math.floor(
				( await front.locator( 'main' ).first().boundingBox() )!.y
			)
		);
		const bottom = ( await cta.boundingBox() )!;
		await front.screenshot( {
			path: file( 4 ),
			clip: {
				x: 0,
				y,
				width: 1080,
				height: Math.ceil( bottom.y + bottom.height + 54 - y ),
			},
			animations: 'disabled',
		} );
		await sidebar
			.getByRole( 'button', { name: t( 'General' ), exact: true } )
			.click();
		await sidebar
			.getByRole( 'button', {
				name: t( 'A/B experiments' ),
				exact: true,
			} )
			.click();
		const board = page.locator( '.abtb-dashboard' );
		await board.getByRole( 'searchbox' ).fill( metadata[ 2 ] );
		await board.locator( '.abtb-run' ).first().waitFor();
		assert.equal( await board.locator( '.abtb-run' ).count(), 1 );
		await board
			.getByText( t( 'Conversion rate' ), { exact: true } )
			.waitFor();
		await board.getByRole( 'searchbox' ).blur();
		await page.mouse.move( 20, 100 );
		await page.evaluate( () => document.fonts.ready );
		await page.waitForTimeout( 350 );
		await board.screenshot( { path: file( 5 ), animations: 'disabled' } );
		await board.getByRole( 'searchbox' ).press( 'Escape' );
		await board.waitFor( { state: 'hidden' } );
		const planner = sidebar.getByRole( 'button', {
			name: t( 'Sample size planner' ),
			exact: true,
		} );
		await planner.click();
		await sidebar
			.getByLabel( t( 'Baseline (%)' ), { exact: true } )
			.fill( '6' );
		await sidebar
			.getByLabel( t( 'Target (%)' ), { exact: true } )
			.fill( '8' );
		await sidebar.getByLabel( t( 'Target (%)' ), { exact: true } ).blur();
		await sidebar.locator( '.abtb-plan-result time' ).waitFor();
		await planner.evaluate( ( el ) => {
			el.scrollIntoView( { block: 'start' } );
			let root = el.parentElement;
			while ( root && root.scrollTop === 0 ) {
				root = root.parentElement;
			}
			root?.scrollBy( 0, -52 );
		} );
		await captureStep( 7 );
		await planner.click();
		await frame
			.getByRole( 'button', { name: t( 'Hide results' ) } )
			.click();
		await selectParent();
		const audience = sidebar.getByRole( 'button', {
			name: t( 'Audience' ),
			exact: true,
		} );
		await audience.click();
		await sidebar
			.getByLabel( t( 'Device' ), { exact: true } )
			.selectOption( 'mobile' );
		await sidebar
			.getByLabel( t( 'Login status' ), { exact: true } )
			.selectOption( 'guest' );
		await sidebar.getByLabel( 'utm_source' ).fill( 'newsletter' );
		await sidebar.getByLabel( 'utm_source' ).press( 'Tab' );
		await sidebar.getByLabel( t( 'Referring domain' ) ).blur();
		await frame
			.locator( '.wp-block-abtest-block-test__header' )
			.evaluate( ( el ) => el.scrollIntoView( { block: 'center' } ) );
		await audience.evaluate( ( el ) => {
			el.scrollIntoView( { block: 'start' } );
			// Keep the heading clear of the editor's sticky tabs.
			let root = el.parentElement;
			while ( root && root.scrollTop === 0 ) {
				root = root.parentElement;
			}
			root?.scrollBy( 0, -52 );
		} );
		await captureStep( 6 );
		assert.deepEqual( errors, [] );
		process.stdout.write(
			code + ' ✓ ' + metadata[ 1 ] + ' · ' + rate + '\n'
		);
	} catch ( error ) {
		fs.mkdirSync( '.tmp-visual-artifacts', { recursive: true } );
		await page.screenshot( {
			path: '.tmp-visual-artifacts/error-' + code + '.png',
		} );
		throw error;
	} finally {
		await page.close();
		await front.close();
		runWp( [
			'eval',
			`global $wpdb; $wpdb->delete( ab_test_block_get_stats_table_name(), array( 'post_id' => ${ id } ) ); wp_delete_post( ${ id }, true );`,
		] );
	}
}

async function main() {
	const filter = process.env.AB_TEST_BLOCK_LOCALE?.split( ',' );
	const selected = locales.filter(
		( { code } ) => ! filter || filter.includes( code )
	);
	assert.ok( selected.length );
	const previous = runWp( [
		'eval',
		"echo wp_json_encode( get_option( 'WPLANG', null ) );",
	] );
	const browser = await chromium.launch();
	try {
		for ( const locale of selected ) {
			await capture( browser, locale );
		}
	} finally {
		await browser.close();
		const before = JSON.parse( previous );
		runWp(
			before === null
				? [ 'option', 'delete', 'WPLANG' ]
				: [ 'option', 'update', 'WPLANG', before ]
		);
	}
}
main().catch( ( error ) => {
	process.stderr.write( String( error.stack ) + '\n' );
	process.exitCode = 1;
} );
