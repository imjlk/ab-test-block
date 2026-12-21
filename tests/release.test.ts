import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { sanitizeExperimentAttributes } from '../src/lib/experiment';
import { csvCell, reportCsv, reportRate } from '../src/lib/export';
import { dailySeries } from '../src/lib/trends';
import type { ExperimentRun } from '../src/api-types';

test( 'old blocks start immediately without conversions or shared cache delivery', () => {
	const original = sanitizeExperimentAttributes( {} );
	assert.equal( original.runState, 'running' );
	assert.equal( original.frontRenderMode, 'dom-prune' );
	assert.equal( original.goalKey, '' );
	assert.equal( original.deviceTarget, 'all' );
	assert.equal( original.loginTarget, 'all' );
	assert.equal( original.productId, 0 );
	assert.equal(
		sanitizeExperimentAttributes( { automaticMetric: 'conversion' } )
			.automaticMetric,
		'ctr'
	);
	const next = sanitizeExperimentAttributes( {
		runState: 'paused',
		frontRenderMode: 'cache',
		goalKey: 'Sign_UP-123!',
		automaticMetric: 'conversion',
		utmSource: ' News ',
		referrerHost: 'EXAMPLE.COM',
		productId: 31,
	} );
	assert.equal( next.runState, 'paused' );
	assert.equal( next.frontRenderMode, 'cache' );
	assert.equal( next.goalKey, 'sign_up-123' );
	assert.equal( next.automaticMetric, 'conversion' );
	assert.equal( next.utmSource, 'news' );
	assert.equal( next.referrerHost, 'example.com' );
	assert.equal( next.productId, 31 );
} );

test( 'filtered CSV quotes multiline labels, preserves Unicode, neutralizes spreadsheet formulae and omits unknown rates', () => {
	for ( const value of [ '=cmd', '  +1', '\u200B-2', '\t@x' ] ) {
		assert.ok( csvCell( value ).startsWith( '"' + "'" ) );
	}
	const data: ExperimentRun = {
		postId: 1,
		title: '구독 "A"\nB',
		editUrl: '',
		experimentId: 'a',
		experimentLabel: '@headline',
		blockInstanceId: 'testcase01',
		winner: '',
		archivedAt: 0,
		status: 'running',
		goalKey: 'lead',
		startUTC: '',
		endUTC: '',
		variants: [
			{ variant: 'a', impressions: 20, clicks: 5, conversions: 2 },
		],
	};
	const csv = reportCsv( [ data ] );
	assert.ok( csv.includes( '"구독 ""A""\nB"' ) );
	assert.ok( csv.includes( "'@headline" ) );
	assert.ok( csv.endsWith( '"20","5","0.25","2","0.1"\r\n' ) );
	assert.ok( ! csv.includes( 'paid_orders_' ) );
	const sales = reportCsv( [
		{
			...data,
			metric: 'conversion',
			deviceTarget: 'mobile',
			loginTarget: 'guest',
			utmSource: 'news',
			referrerHost: 'example.org',
			productId: 77,
			sales: [
				{ variant: 'a', currency: 'USD', orders: 1, revenue: 24.5 },
				{ variant: 'a', currency: 'EUR', orders: 2, revenue: 60 },
			],
		},
	] );
	assert.ok(
		sales.includes( '"winner_metric"' ) &&
			sales.includes(
				'"conversion","mobile","guest","news","example.org","lead"'
			)
	);
	assert.ok( sales.includes( '"net_sales_EUR","paid_orders_USD"' ) );
	assert.ok( sales.endsWith( '"77","2","0.1","60","1","0.05","24.5"\r\n' ) );
	assert.equal( reportRate( 0, 0 ), undefined );
	assert.equal( reportRate( 3, 2 ), undefined );
	assert.equal( reportRate( 0, 2 ), 0 );
} );

test( 'goal charts keep conversions separate from clicks', () => {
	const report = {
		through: '2026-12-21',
		intervals: [],
		reasonCode: 'insufficient-data' as const,
		minimumActiveDays: 3,
		goalKey: 'lead',
		daily: [
			{
				date: '2026-12-21',
				variantKey: 'b' as const,
				clicks: 3,
				conversions: 2,
				impressions: 10,
			},
		],
	};
	assert.deepEqual(
		dailySeries( report, [ 'b' ], 2, 'conversions' ).series[ 0 ].values,
		[ 0, 2 ]
	);
	assert.deepEqual(
		dailySeries( report, [ 'b' ], 2, 'conversionRate' ).series[ 0 ].values,
		[ null, 0.2 ]
	);
	report.daily[ 0 ].conversions = 11;
	assert.deepEqual(
		dailySeries( report, [ 'b' ], 2, 'conversionRate' ).series[ 0 ].values,
		[ null, null ]
	);
} );

test( 'the site has one insertable block and no settings, admin or dashboard menu', () => {
	const main = readFileSync( 'wptypia-ab-test-block.php', 'utf8' );
	assert.doesNotMatch(
		main,
		/admin_menu|admin_init|wp_dashboard_setup|wp_add_privacy_policy_content/
	);
	assert.doesNotMatch(
		readFileSync( 'includes/dashboard.php', 'utf8' ) +
			readFileSync( 'includes/store.php', 'utf8' ),
		/admin_post|_menu_page|_management_page/
	);
} );
